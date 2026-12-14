-- =====================================================================
-- LabControl UG - Row Level Security (Supabase)
-- Aplicar despues de schema.sql. Requiere auth.uid() de Supabase.
--
-- Modelo de acceso (estricto, "por defecto"):
--   * El Backend deberia usar la clave service_role (SUPABASE_SERVICE_KEY),
--     que omite RLS, para todo lo que escribe.
--   * El Frontend usa la clave anon + sesion del admin (rol authenticated)
--     solo para: leer su perfil (Login/MiPerfil), suscribirse a Realtime
--     de sesiones_laboratorio y subir su firma a Storage.
--   * Lectura de mesas y modelos es publica (la vista del alumno por QR).
--
-- IMPORTANTE: hoy los repositories del Backend usan la clave ANON
-- (supabase, no supabaseAdmin). Con solo este archivo, esas operaciones
-- seran rechazadas. Mientras el Backend no migre a service_role, aplica
-- tambien database/rls_compat_backend_anon.sql (menos seguro, transitorio).
-- =====================================================================

-- Funciones auxiliares. SECURITY DEFINER para consultar perfiles_admin
-- sin recursion de politicas; search_path fijo por seguridad.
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

REVOKE ALL ON FUNCTION public.es_admin(), public.es_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_admin(), public.es_super_admin() TO anon, authenticated;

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
  WITH CHECK ((SELECT public.es_super_admin()));

DROP POLICY IF EXISTS perfiles_update ON perfiles_admin;
CREATE POLICY perfiles_update ON perfiles_admin
  FOR UPDATE TO authenticated
  USING ((SELECT public.es_super_admin()))
  WITH CHECK ((SELECT public.es_super_admin()));

DROP POLICY IF EXISTS perfiles_delete ON perfiles_admin;
CREATE POLICY perfiles_delete ON perfiles_admin
  FOR DELETE TO authenticated
  USING ((SELECT public.es_super_admin()));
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
  WITH CHECK ((SELECT public.es_super_admin()));

DROP POLICY IF EXISTS modelos_update ON modelos_equipo;
CREATE POLICY modelos_update ON modelos_equipo
  FOR UPDATE TO authenticated
  USING ((SELECT public.es_super_admin()))
  WITH CHECK ((SELECT public.es_super_admin()));

DROP POLICY IF EXISTS modelos_delete ON modelos_equipo;
CREATE POLICY modelos_delete ON modelos_equipo
  FOR DELETE TO authenticated
  USING ((SELECT public.es_super_admin()));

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
  WITH CHECK ((SELECT public.es_admin()));

DROP POLICY IF EXISTS mesas_update ON mesas;
CREATE POLICY mesas_update ON mesas
  FOR UPDATE TO authenticated
  USING ((SELECT public.es_admin()))
  WITH CHECK ((SELECT public.es_admin()));
-- Sin politica DELETE: el codigo no borra mesas.

-- ---------------------------------------------------------------------
-- sesiones_laboratorio
-- Los admins leen/actualizan (Realtime del dashboard necesita SELECT).
-- Los alumnos NO acceden directo: lo hacen via Backend (service_role),
-- porque la fila incluye el NIP.
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS sesiones_select ON sesiones_laboratorio;
CREATE POLICY sesiones_select ON sesiones_laboratorio
  FOR SELECT TO authenticated
  USING ((SELECT public.es_admin()));

DROP POLICY IF EXISTS sesiones_insert ON sesiones_laboratorio;
CREATE POLICY sesiones_insert ON sesiones_laboratorio
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_admin()));

DROP POLICY IF EXISTS sesiones_update ON sesiones_laboratorio;
CREATE POLICY sesiones_update ON sesiones_laboratorio
  FOR UPDATE TO authenticated
  USING ((SELECT public.es_admin()))
  WITH CHECK ((SELECT public.es_admin()));
-- Sin DELETE: la bitacora es de auditoria y no se borra.
