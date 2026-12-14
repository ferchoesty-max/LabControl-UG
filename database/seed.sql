-- =====================================================================
-- LabControl UG - Datos de demostracion (100 % ficticios)
-- Aplicar despues de schema.sql y rls.sql. NO usar en produccion.
-- Idempotente: usa IDs fijos y ON CONFLICT DO NOTHING.
--
-- Admins: se crean usuarios en auth.users SIN contrasena (no pueden
-- iniciar sesion). Para probar el login, define una contrasena desde
-- Supabase Dashboard > Authentication > Users > (usuario) > Reset password,
-- o crea tus propios admins desde la app como super_admin.
-- TODO(verificar): el insert minimo en auth.users funciona en proyectos
-- Supabase recientes, pero el esquema de auth cambia entre versiones.
-- Si falla, crea los 2 usuarios desde el Dashboard y ajusta los UUID.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- Administradores de ejemplo
-- ---------------------------------------------------------------------
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated',
   'super.demo@example.com', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated',
   'admin.demo@example.com', now(), now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO perfiles_admin (id, nombre_completo, rol, email, firma_url)
VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'Super Admin Demo', 'super_admin', 'super.demo@example.com', NULL),
  ('00000000-0000-4000-8000-0000000000a2', 'Admin Demo (Servicio Social)', 'admin', 'admin.demo@example.com', NULL)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- Modelos de equipo (marcas y modelos ficticios)
-- ---------------------------------------------------------------------
INSERT INTO modelos_equipo (id, nombre_modelo, marca, tipo_equipo, imagen_url) VALUES
  ('10000000-0000-4000-8000-000000000001', 'OSC-100', 'DemoLab', 'osciloscopio', NULL),
  ('10000000-0000-4000-8000-000000000002', 'OSC-200', 'DemoLab', 'osciloscopio', NULL),
  ('10000000-0000-4000-8000-000000000003', 'GEN-10',  'Ejemplo Instruments', 'generador', NULL),
  ('10000000-0000-4000-8000-000000000004', 'FTE-30',  'Ejemplo Instruments', 'fuente', NULL),
  ('10000000-0000-4000-8000-000000000005', 'MUL-5',   'DemoLab', 'multimetro', NULL),
  ('10000000-0000-4000-8000-000000000006', 'MUL-7',   'Ejemplo Instruments', 'multimetro', NULL)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- Mesas (6). Estado coherente con las sesiones de abajo:
--   MESA-02 ocupada (sesion activa), MESA-03 en_peticion (solicitada),
--   MESA-04 ocupada (esperando revision del admin), el resto disponible.
-- ---------------------------------------------------------------------
INSERT INTO mesas (
  id, numero_mesa, estado_actual, kit_accesorios, notas_mantenimiento,
  osciloscopio_id, generador_id, fuente_id, multimetro1_id, multimetro2_id
)
SELECT
  'MESA-' || lpad(n::text, 2, '0'),
  n,
  CASE n WHEN 2 THEN 'ocupada' WHEN 3 THEN 'en_peticion' WHEN 4 THEN 'ocupada' ELSE 'disponible' END,
  jsonb_build_object(
    '_usar_timer', true,
    '_minutos_antes', CASE WHEN n = 6 THEN 10 ELSE 15 END,
    'desarmadores_(cruz_y_plano)', jsonb_build_object('nombre', 'DESARMADORES (CRUZ Y PLANO)', 'cantidad_ideal', 2),
    'pinzas_(corte_y_punta)',      jsonb_build_object('nombre', 'PINZAS (CORTE Y PUNTA)', 'cantidad_ideal', 2),
    'plantilla',                   jsonb_build_object('nombre', 'PLANTILLA', 'cantidad_ideal', 1),
    'caimanes',                    jsonb_build_object('nombre', 'CAIMANES', 'cantidad_ideal', 4),
    'puntas_de_osciloscopio',      jsonb_build_object('nombre', 'PUNTAS DE OSCILOSCOPIO', 'cantidad_ideal', 2)
  ),
  CASE n WHEN 5 THEN 'Perilla de tiempo/div floja (dato de ejemplo).' ELSE NULL END,
  CASE WHEN n % 2 = 0 THEN '10000000-0000-4000-8000-000000000002' ELSE '10000000-0000-4000-8000-000000000001' END::uuid,
  '10000000-0000-4000-8000-000000000003'::uuid,
  '10000000-0000-4000-8000-000000000004'::uuid,
  '10000000-0000-4000-8000-000000000005'::uuid,
  '10000000-0000-4000-8000-000000000006'::uuid
FROM generate_series(1, 6) AS n
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- Sesiones de muestra (alumnos y profesores ficticios; sin NIP: nip_hash queda NULL)
-- ---------------------------------------------------------------------
INSERT INTO sesiones_laboratorio (
  id, mesa_id, nombre_alumno, nombre_profesor, materia, nip_hash, estado_sesion,
  expira_en, hora_entrada, hora_salida,
  osc1_entrada, osc2_entrada, mult1_entrada, mult2_entrada,
  osc1_salida, osc2_salida, mult1_salida, mult2_salida,
  nota_alumno, nota_admin, admin_id, created_at
) VALUES
  -- Historial cerrado
  ('20000000-0000-4000-8000-000000000001', 'MESA-01', 'Alumno Ejemplo Uno', 'Profesor Demo A', 'Mediciones Electricas', NULL, 'cerrada',
   NULL, now() - interval '3 days 2 hours', now() - interval '3 days',
   true, true, true, true, true, true, true, true,
   NULL, 'Todo en orden.', '00000000-0000-4000-8000-0000000000a2', now() - interval '3 days 2 hours 10 minutes'),
  ('20000000-0000-4000-8000-000000000002', 'MESA-05', 'Alumna Ejemplo Dos', 'Profesor Demo B', 'Electronica Analogica', NULL, 'cerrada',
   NULL, now() - interval '2 days 4 hours', now() - interval '2 days 2 hours',
   true, true, true, false, true, true, true, false,
   'El multimetro 2 no enciende.', 'Se reporta multimetro 2 con falla.', '00000000-0000-4000-8000-0000000000a1', now() - interval '2 days 4 hours 5 minutes'),
  -- Peticion vencida
  ('20000000-0000-4000-8000-000000000003', 'MESA-06', 'Alumno Ejemplo Tres', NULL, NULL, NULL, 'expirada',
   now() - interval '1 day', NULL, NULL,
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   NULL, NULL, NULL, now() - interval '1 day 5 minutes'),
  -- En curso
  ('20000000-0000-4000-8000-000000000004', 'MESA-02', 'Alumna Ejemplo Cuatro', 'Profesor Demo A', 'Mediciones Electricas', NULL, 'activa',
   NULL, now() - interval '30 minutes', NULL,
   true, true, true, true, NULL, NULL, NULL, NULL,
   NULL, NULL, NULL, now() - interval '35 minutes'),
  -- Esperando aprobacion del admin
  ('20000000-0000-4000-8000-000000000005', 'MESA-03', 'Alumno Ejemplo Cinco', NULL, NULL, NULL, 'solicitada',
   now() + interval '5 minutes', NULL, NULL,
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   NULL, NULL, NULL, now()),
  -- El alumno ya libero; falta la revision del admin
  ('20000000-0000-4000-8000-000000000006', 'MESA-04', 'Alumna Ejemplo Seis', 'Profesor Demo B', 'Electronica Analogica', '6666', 'finalizada_alumno',
   NULL, now() - interval '2 hours', NULL,
   true, true, true, true, NULL, NULL, NULL, NULL,
   'Practica terminada, equipo sin novedad.', NULL, NULL, now() - interval '2 hours 5 minutes')
ON CONFLICT (id) DO NOTHING;

COMMIT;
