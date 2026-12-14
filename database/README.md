# Base de datos de LabControl UG

Esquema PostgreSQL para Supabase, deducido de las consultas del Backend y del
Frontend (no existía esquema versionado). Todo es idempotente.

## Archivos

| Archivo | Contenido | Dónde se ejecuta |
|---|---|---|
| `schema.sql` | Tablas, CHECK, FKs, índices y alta en la publicación Realtime | Cualquier Postgres con `auth.users` (Supabase) |
| `rls.sql` | Funciones `es_admin()`/`es_super_admin()` y políticas RLS estrictas | Supabase |
| `storage.sql` | Bucket público `firmas_admin` y políticas de subida de firma | Supabase |
| `seed.sql` | Datos demo ficticios: 2 admins, 6 modelos, 6 mesas, 6 sesiones | Supabase |

## Tablas

- `perfiles_admin` (1:1 con `auth.users`): `nombre_completo`, `rol` (`admin` | `super_admin`), `firma_url`.
- `modelos_equipo`: `marca`, `nombre_modelo`, `tipo_equipo` (`osciloscopio`, `fuente`, `generador`, `multimetro`), `imagen_url`.
- `mesas`: PK de texto `MESA-NN`, `estado_actual` (`disponible`, `en_peticion`, `ocupada`), `kit_accesorios` (jsonb, incluye `_usar_timer` y `_minutos_antes`), 5 FKs a `modelos_equipo`.
- `sesiones_laboratorio`: bitácora (el NIP se guarda solo como `nip_hash`, nunca en claro) con ciclo `solicitada -> activa -> finalizada_alumno -> cerrada` (o `expirada`/`cancelada`), checklist de entrada/salida (booleanos) y `admin_id` (de ahí sale la firma del historial).

## Aplicarlo en un proyecto Supabase nuevo

### Opción A: SQL Editor

1. Crea el proyecto en <https://supabase.com>.
2. En **SQL Editor**, ejecuta en este orden, cada archivo completo:
   1. `schema.sql`
   2. `rls.sql`
   3. `storage.sql`
   4. `seed.sql` (opcional, solo desarrollo/demo)
3. En **Authentication > Users** define una contraseña para los admins demo
   (`super.demo@example.com`, `admin.demo@example.com`) o crea tus propios admins.
4. Copia `Project URL` y `service_role key` al `.env` del Backend, y `Project URL` y `anon key` al `.env` del Frontend. La `service_role` nunca va en el Frontend.

### Opción B: psql

```bash
# Con psql y la cadena de conexión de Settings > Database
export DB_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres'
for f in schema rls storage seed; do
  psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/$f.sql
done
```

> TODO(verificar): estos archivos no están en formato de migraciones de la CLI
> (`supabase/migrations/`); si se adopta `supabase db push`, habrá que copiarlos
> como migraciones con marca de tiempo.

## Seguridad (leer antes de producción)

El Backend usa **siempre** la clave `service_role` (`SUPABASE_SERVICE_KEY`), que
omite RLS; la autorización la hacen sus middlewares (JWT + rol, ver
`docs/PERMISOS.md`). Por eso ya no existe `rls_compat_backend_anon.sql`: con
RLS estricto, la clave anon (pública en el bundle del Frontend) no puede
leer ni escribir sesiones ni perfiles. Si aplicaste ese archivo antes, elimina
sus políticas:

```sql
DROP POLICY IF EXISTS compat_backend_anon_all ON perfiles_admin;
DROP POLICY IF EXISTS compat_backend_anon_all ON modelos_equipo;
DROP POLICY IF EXISTS compat_backend_anon_all ON mesas;
DROP POLICY IF EXISTS compat_backend_anon_all ON sesiones_laboratorio;
```

Protección de `nip_hash` (un NIP de 4 dígitos se rompe offline en milisegundos,
así que el hash no debe llegar a ningún cliente):

1. `anon` no tiene privilegios sobre `sesiones_laboratorio` ni `perfiles_admin`.
2. `authenticated` (admins) solo tiene `SELECT` por columna, **sin** `nip_hash`
   (un `select *` desde el cliente falla; hay que listar columnas). Las
   escrituras de sesiones solo las hace el Backend.
3. La publicación `supabase_realtime` se crea con lista de columnas que excluye
   `nip_hash` (requiere PostgreSQL 15+, `schema.sql`). Si agregas columnas a
   `sesiones_laboratorio`, agrégalas a esa lista y al `GRANT SELECT` de `rls.sql`.

### Migrar una base existente

`schema.sql` es idempotente y migra `nip` (texto plano, 4 dígitos) a `nip_hash`:
quita el CHECK `sesiones_nip_chk` y **elimina la columna `nip`** (los NIP en claro
no se pueden convertir a hash; las sesiones abiertas con NIP antiguo quedan sin
NIP verificable y deben liberarse). Respalda antes si necesitas conservarlos.
Luego vuelve a ejecutar `rls.sql`.

## Validación realizada

Se cargaron `schema.sql`, `rls.sql` y `seed.sql`
(dos veces, para comprobar idempotencia) en un `postgres:17-alpine` desechable,
con un stub mínimo de `auth.users`, `auth.uid()` y los roles `anon` y
`authenticated`. Se comprobó que RLS estricto deja a `anon` sin acceso a
sesiones, que un admin las ve sin poder leer `nip_hash` (ni con `select *`, ni por UPDATE directo), que la publicación Realtime excluye `nip_hash` y que el índice único impide dos sesiones abiertas
en la misma mesa. **No** se probaron `storage.sql` (requiere el esquema `storage`
de Supabase) ni el `seed.sql` contra el `auth.users` real de Supabase.

## Dudas abiertas

Buscar `TODO(verificar)` en esta carpeta: tipo de las PK `uuid` de modelos y
sesiones, columna `email` en `perfiles_admin`, posibles estados extra de mesa,
configuración real del bucket y compatibilidad del insert en `auth.users`.
