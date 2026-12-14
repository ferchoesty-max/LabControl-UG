-- =====================================================================
-- LabControl UG - Esquema de base de datos (PostgreSQL / Supabase)
-- Deducido de las consultas del Backend (repositories, controllers,
-- cronService, authMiddleware) y del Frontend (Login, MiPerfil,
-- AdminDashboard). Aplicar primero este archivo, luego rls.sql y,
-- opcionalmente, seed.sql.
-- Idempotente: se puede ejecutar varias veces.
-- =====================================================================

-- ---------------------------------------------------------------------
-- perfiles_admin: perfil de cada administrador (1 a 1 con auth.users)
-- Usado por: authMiddleware (rol), Login, MiPerfil (firma_url),
-- adminRepository (CRUD) y join desde sesiones_laboratorio (firma_url).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS perfiles_admin (
  id              uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  nombre_completo text NOT NULL,
  rol             text NOT NULL DEFAULT 'admin'
                  CONSTRAINT perfiles_admin_rol_chk CHECK (rol IN ('admin', 'super_admin')),
  -- TODO(verificar): GestionAdmins.jsx lee y envia `email`, pero adminService
  -- no lo guarda al crear el perfil (solo id, nombre_completo, rol). No se sabe
  -- si existe la columna en produccion; se deja nullable.
  email           text,
  -- URL publica de la firma digital (bucket de Storage `firmas_admin`)
  firma_url       text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- modelos_equipo: catalogo de equipos (marca/modelo/tipo)
-- Usado por: modeloRepository, GestionModelos.jsx, join desde mesas.
-- Tipos validos segun modeloService.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS modelos_equipo (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- TODO(verificar): tipo de la PK (uuid vs bigint) no es observable en el codigo.
  nombre_modelo text NOT NULL,
  marca         text,
  tipo_equipo   text NOT NULL
                CONSTRAINT modelos_equipo_tipo_chk
                CHECK (tipo_equipo IN ('osciloscopio', 'fuente', 'generador', 'multimetro')),
  imagen_url    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- mesas: mesas de trabajo del laboratorio
-- La PK es texto con formato 'MESA-01' (ModalMesa.jsx la genera asi y
-- sesiones_laboratorio.mesa_id la referencia).
-- Los 5 FKs a modelos_equipo se usan como embeds PostgREST
-- (`osciloscopio:modelos_equipo!osciloscopio_id`, etc.).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mesas (
  id                  text PRIMARY KEY
                      CONSTRAINT mesas_id_formato_chk CHECK (id ~ '^MESA-[0-9]{2,}$'),
  numero_mesa         integer NOT NULL UNIQUE,
  -- Estados observados en el codigo: disponible, en_peticion, ocupada.
  -- TODO(verificar): ¿existe algun otro estado (p. ej. mantenimiento)?
  estado_actual       text NOT NULL DEFAULT 'disponible'
                      CONSTRAINT mesas_estado_chk
                      CHECK (estado_actual IN ('disponible', 'en_peticion', 'ocupada')),
  -- Kit de accesorios + config del temporizador de corte de clase:
  --   { "_usar_timer": bool, "_minutos_antes": 10|15,
  --     "<id_item>": { "nombre": text, "cantidad_ideal": int, ... } }
  kit_accesorios      jsonb NOT NULL DEFAULT '{}'::jsonb,
  notas_mantenimiento text,
  osciloscopio_id     uuid REFERENCES modelos_equipo (id) ON DELETE SET NULL,
  generador_id        uuid REFERENCES modelos_equipo (id) ON DELETE SET NULL,
  fuente_id           uuid REFERENCES modelos_equipo (id) ON DELETE SET NULL,
  multimetro1_id      uuid REFERENCES modelos_equipo (id) ON DELETE SET NULL,
  multimetro2_id      uuid REFERENCES modelos_equipo (id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- sesiones_laboratorio: bitacora de uso de las mesas
-- Flujo de estados (sesionService, cronService, sesionController):
--   solicitada -> activa -> finalizada_alumno -> cerrada
--   solicitada -> expirada / cancelada (vence expira_en)
-- VistaAlumno/sesionController tambien consultan 'esperando_admin' y
-- 'en_uso'; se incluyen por compatibilidad.
-- Las columnas *_entrada / *_salida son booleanos de checklist (OK/Fallo).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesiones_laboratorio (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- TODO(verificar): tipo de la PK (uuid vs bigint) no es observable en el codigo.
  mesa_id         text NOT NULL REFERENCES mesas (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  nombre_alumno   text NOT NULL,
  nombre_profesor text,
  materia         text,
  -- Hash del NIP (formato salt:hash, ver Backend/src/services/nipService.js).
  -- El NIP en claro NUNCA se guarda; el formato de 4 digitos se valida en el
  -- Backend antes de hashear, por eso no hay CHECK sobre esta columna.
  nip_hash        text,
  estado_sesion   text NOT NULL DEFAULT 'solicitada'
                  CONSTRAINT sesiones_estado_chk
                  CHECK (estado_sesion IN (
                    'solicitada', 'esperando_admin', 'activa', 'en_uso',
                    'finalizada_alumno', 'cerrada', 'cancelada', 'expirada'
                  )),
  expira_en       timestamptz,
  hora_entrada    timestamptz,
  hora_salida     timestamptz,
  osc1_entrada    boolean,
  osc2_entrada    boolean,
  mult1_entrada   boolean,
  mult2_entrada   boolean,
  osc1_salida     boolean,
  osc2_salida     boolean,
  mult1_salida    boolean,
  mult2_salida    boolean,
  nota_alumno     text,
  nota_admin      text,
  -- Admin que cierra la sesion; el join `perfiles_admin ( firma_url )` del
  -- historial depende de esta FK.
  admin_id        uuid REFERENCES perfiles_admin (id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Migracion para bases existentes (idempotente): nip (texto plano, 4 digitos)
-- -> nip_hash. Los NIP en claro se descartan: no se pueden convertir a hash
-- (el Backend hashea al registrar la entrada). Las sesiones abiertas con NIP
-- antiguo quedan sin NIP verificable.
ALTER TABLE sesiones_laboratorio ADD COLUMN IF NOT EXISTS nip_hash text;
ALTER TABLE sesiones_laboratorio DROP CONSTRAINT IF EXISTS sesiones_nip_chk;
ALTER TABLE sesiones_laboratorio DROP COLUMN IF EXISTS nip;

-- ---------------------------------------------------------------------
-- Indices (segun los filtros de las consultas)
-- ---------------------------------------------------------------------
-- Historial: order by created_at desc + filtros por estado/fecha/semestre
CREATE INDEX IF NOT EXISTS idx_sesiones_created_at ON sesiones_laboratorio (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sesiones_estado ON sesiones_laboratorio (estado_sesion);
-- Historial filtrado por mesa
CREATE INDEX IF NOT EXISTS idx_sesiones_mesa_id ON sesiones_laboratorio (mesa_id);
-- cron/limpieza: estado = 'solicitada' AND expira_en < now()
CREATE INDEX IF NOT EXISTS idx_sesiones_solicitadas_expira
  ON sesiones_laboratorio (expira_en) WHERE estado_sesion = 'solicitada';
-- Sesion en curso por mesa (obtenerActivaPorMesa usa maybeSingle)
-- Garantiza como maximo una sesion abierta por mesa.
CREATE UNIQUE INDEX IF NOT EXISTS uq_sesion_abierta_por_mesa
  ON sesiones_laboratorio (mesa_id)
  WHERE estado_sesion IN ('solicitada', 'esperando_admin', 'activa', 'en_uso', 'finalizada_alumno');
CREATE INDEX IF NOT EXISTS idx_sesiones_admin_id ON sesiones_laboratorio (admin_id);
-- FKs de mesas hacia modelos (borrado de modelos y embeds)
CREATE INDEX IF NOT EXISTS idx_mesas_osciloscopio ON mesas (osciloscopio_id);
CREATE INDEX IF NOT EXISTS idx_mesas_generador    ON mesas (generador_id);
CREATE INDEX IF NOT EXISTS idx_mesas_fuente       ON mesas (fuente_id);
CREATE INDEX IF NOT EXISTS idx_mesas_multimetro1  ON mesas (multimetro1_id);
CREATE INDEX IF NOT EXISTS idx_mesas_multimetro2  ON mesas (multimetro2_id);

-- ---------------------------------------------------------------------
-- Realtime: el panel ya no lo usa (HU-06 usa SSE desde el backend); la publicacion se conserva.
-- Solo aplica si existe la publicacion de Supabase.
-- SEGURIDAD: se publica con LISTA DE COLUMNAS que excluye nip_hash, para que
-- Realtime nunca emita el hash a los clientes (requiere PostgreSQL 15+).
-- Si agregas columnas a la tabla, agregalas tambien aqui (o no llegaran por
-- Realtime). Nunca agregues nip_hash.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RETURN;
  END IF;

  IF current_setting('server_version_num')::int < 150000 THEN
    RAISE EXCEPTION 'Se requiere PostgreSQL 15+ para publicar sesiones_laboratorio sin nip_hash en Realtime';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'sesiones_laboratorio'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.sesiones_laboratorio;
  END IF;

  ALTER PUBLICATION supabase_realtime ADD TABLE public.sesiones_laboratorio (
    id, mesa_id, nombre_alumno, nombre_profesor, materia, estado_sesion,
    expira_en, hora_entrada, hora_salida,
    osc1_entrada, osc2_entrada, mult1_entrada, mult2_entrada,
    osc1_salida, osc2_salida, mult1_salida, mult2_salida,
    nota_alumno, nota_admin, admin_id, created_at
  );
END $$;
