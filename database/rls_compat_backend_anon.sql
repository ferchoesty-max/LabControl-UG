-- =====================================================================
-- LabControl UG - Compatibilidad TRANSITORIA con el Backend actual
--
-- ADVERTENCIA DE SEGURIDAD: el Backend actual usa la clave anon para
-- todas sus consultas (Backend/src/config/supabase.js -> `supabase`), asi
-- que Postgres lo ve como rol `anon`. Para que la app funcione tal cual
-- esta hoy, este archivo concede a `anon` los permisos que el Backend
-- necesita. Equivale a que cualquiera con la clave anon (publica en el
-- bundle del Frontend) pueda leer y escribir esas tablas, incluida la
-- lectura de NIPs y la edicion de perfiles_admin. La proteccion real
-- sigue siendo solo la de los middlewares del Backend.
--
-- Cuando los repositories usen supabaseAdmin (service_role), ELIMINAR
-- estas politicas ejecutando el bloque DROP del final.
-- Aplicar despues de rls.sql.
-- =====================================================================

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['perfiles_admin', 'modelos_equipo', 'mesas', 'sesiones_laboratorio']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS compat_backend_anon_all ON %I', t);
    EXECUTE format(
      'CREATE POLICY compat_backend_anon_all ON %I FOR ALL TO anon USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

-- Para revertir (cuando el Backend use service_role):
--   DROP POLICY compat_backend_anon_all ON perfiles_admin;
--   DROP POLICY compat_backend_anon_all ON modelos_equipo;
--   DROP POLICY compat_backend_anon_all ON mesas;
--   DROP POLICY compat_backend_anon_all ON sesiones_laboratorio;
