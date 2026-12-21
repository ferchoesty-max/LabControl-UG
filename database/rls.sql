-- =====================================================================
-- LabControl UG - Row Level Security (Supabase)
-- Aplicar despues de schema.sql. Requiere auth.uid() de Supabase.
--
-- Modelo de acceso (estricto, "por defecto"):
--   * El Backend usa SIEMPRE la clave service_role (SUPABASE_SERVICE_KEY),
--     que omite RLS, para todo (lectura y escritura).
--   * El Frontend usa la clave anon + sesion del admin (rol authenticated)
--     solo para: leer su perfil (Login/MiPerfil), suscribirse a Realtime
--     de sesiones_laboratorio y subir su firma a Storage.
--   * Lectura de mesas y modelos es publica (la vista del alumno por QR).
--
-- =====================================================================

-- Funciones auxiliares. SECURITY DEFINER para consultar perfiles_admin
-- sin recursion de politicas; search_path fijo por seguridad.
CREATE OR REPLACE FUNCTION public.es_demo()
RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT COALESCE((auth.jwt()->'app_metadata'->>'demo') = 'true', false);
$$;

CREATE OR REPLACE FUNCTION public.es_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM perfiles_admin
    WHERE id = auth.uid() AND rol IN ('admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.es_super_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM perfiles_admin
    WHERE id = auth.uid() AND rol = 'super_admin'
  );
$$;

REVOKE ALL ON FUNCTION public.es_demo(), public.es_admin(), public.es_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_demo(), public.es_admin(), public.es_super_admin() TO anon, authenticated;

ALTER TABLE perfiles_admin        ENABLE ROW LEVEL SECURITY;
ALTER TABLE modelos_equipo        ENABLE ROW LEVEL SECURITY;
ALTER TABLE mesas                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE sesiones_laboratorio  ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------
-- perfiles_admin
-- ---------------------------------------------------------------------
-- Un admin ve su propio perfil (Login, MiPerfil); los admins ven a todos
-- (GestionAdmins).
DROP POLICY IF EXISTS perfiles_select ON perfiles_admin;
CREATE POLICY perfiles_select ON perfiles_admin
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.es_admin()));

-- Solo super_admin crea/edita/borra perfiles (coincide con las rutas
-- /api/admins protegidas por verificarSuperAdmin).
DROP POLICY IF EXISTS perfiles_insert ON perfiles_admin;
CREATE POLICY perfiles_insert ON perfiles_admin
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()));

DROP POLICY IF EXISTS perfiles_update ON perfiles_admin;
CREATE POLICY perfiles_update ON perfiles_admin
  FOR UPDATE TO authenticated
  USING ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()))
  WITH CHECK ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()));

DROP POLICY IF EXISTS perfiles_delete ON perfiles_admin;
CREATE POLICY perfiles_delete ON perfiles_admin
  FOR DELETE TO authenticated
  USING ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()));
-- TODO(verificar): MiPerfil permite que un admin comun actualice su propia
-- firma_url; hoy pasa por PUT /api/admins/:id (solo super_admin). Con
-- service_role no hay conflicto; si se quiere update directo, restringir
-- por columna (GRANT UPDATE (firma_url)) y no por fila.

-- ---------------------------------------------------------------------
-- modelos_equipo: catalogo publico de lectura; escritura super_admin
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS modelos_select ON modelos_equipo;
CREATE POLICY modelos_select ON modelos_equipo
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS modelos_insert ON modelos_equipo;
CREATE POLICY modelos_insert ON modelos_equipo
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()));

DROP POLICY IF EXISTS modelos_update ON modelos_equipo;
CREATE POLICY modelos_update ON modelos_equipo
  FOR UPDATE TO authenticated
  USING ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()))
  WITH CHECK ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()));

DROP POLICY IF EXISTS modelos_delete ON modelos_equipo;
CREATE POLICY modelos_delete ON modelos_equipo
  FOR DELETE TO authenticated
  USING ((SELECT public.es_super_admin()) AND NOT (SELECT public.es_demo()));

-- ---------------------------------------------------------------------
-- mesas: lectura publica (QR del alumno); escritura admin
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS mesas_select ON mesas;
CREATE POLICY mesas_select ON mesas
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS mesas_insert ON mesas;
CREATE POLICY mesas_insert ON mesas
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_admin()) AND NOT (SELECT public.es_demo()));

DROP POLICY IF EXISTS mesas_update ON mesas;
CREATE POLICY mesas_update ON mesas
  FOR UPDATE TO authenticated
  USING ((SELECT public.es_admin()) AND NOT (SELECT public.es_demo()))
  WITH CHECK ((SELECT public.es_admin()) AND NOT (SELECT public.es_demo()));
-- Sin politica DELETE: el codigo no borra mesas.

-- ---------------------------------------------------------------------
-- sesiones_laboratorio
-- Solo lectura para admins (Realtime del dashboard necesita SELECT).
-- TODAS las escrituras y el flujo del alumno pasan por el Backend
-- (service_role, que omite RLS). Los clientes (anon/authenticated) no
-- insertan ni actualizan sesiones.
--
-- nip_hash NUNCA debe llegar a un cliente (un NIP de 4 digitos se rompe
-- por fuerza bruta offline en milisegundos). Tres capas:
--   1. anon no tiene ningun privilegio sobre la tabla.
--   2. authenticated solo tiene SELECT por columna, sin nip_hash (por eso
--      un `select *` desde el cliente falla: hay que listar columnas).
--   3. La publicacion Realtime excluye nip_hash (ver schema.sql).
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS sesiones_select ON sesiones_laboratorio;
CREATE POLICY sesiones_select ON sesiones_laboratorio
  FOR SELECT TO authenticated
  USING ((SELECT public.es_admin()));

-- Politicas de escritura de versiones anteriores (ya no se usan).
DROP POLICY IF EXISTS sesiones_insert ON sesiones_laboratorio;
DROP POLICY IF EXISTS sesiones_update ON sesiones_laboratorio;
-- Sin DELETE: la bitacora es de auditoria y no se borra.

REVOKE ALL ON sesiones_laboratorio FROM anon, authenticated;
GRANT SELECT (
  id, mesa_id, nombre_alumno, nombre_profesor, materia, estado_sesion,
  expira_en, hora_entrada, hora_salida,
  osc1_entrada, osc2_entrada, mult1_entrada, mult2_entrada,
  osc1_salida, osc2_salida, mult1_salida, mult2_salida,
  nota_alumno, nota_admin, admin_id, created_at
) ON sesiones_laboratorio TO authenticated;

-- anon no necesita nada de perfiles_admin (RLS ya lo bloquea; se refuerza).
REVOKE ALL ON perfiles_admin FROM anon;
