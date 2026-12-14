# Base de datos de LabControl UG

Esquema PostgreSQL para Supabase, deducido de las consultas del Backend y del
Frontend (no existía esquema versionado). Todo es idempotente.

## Archivos

| Archivo | Contenido | Dónde se ejecuta |
|---|---|---|
| `schema.sql` | Tablas, CHECK, FKs, índices y alta en la publicación Realtime | Cualquier Postgres con `auth.users` (Supabase) |
| `rls.sql` | Funciones `es_admin()`/`es_super_admin()` y políticas RLS estrictas | Supabase |
| `rls_compat_backend_anon.sql` | Políticas **transitorias** para que el Backend actual (clave anon) funcione | Supabase |
| `storage.sql` | Bucket público `firmas_admin` y políticas de subida de firma | Supabase |
| `seed.sql` | Datos demo ficticios: 2 admins, 6 modelos, 6 mesas, 6 sesiones | Supabase |

## Tablas

- `perfiles_admin` (1:1 con `auth.users`): `nombre_completo`, `rol` (`admin` | `super_admin`), `firma_url`.
- `modelos_equipo`: `marca`, `nombre_modelo`, `tipo_equipo` (`osciloscopio`, `fuente`, `generador`, `multimetro`), `imagen_url`.
- `mesas`: PK de texto `MESA-NN`, `estado_actual` (`disponible`, `en_peticion`, `ocupada`), `kit_accesorios` (jsonb, incluye `_usar_timer` y `_minutos_antes`), 5 FKs a `modelos_equipo`.
- `sesiones_laboratorio`: bitácora con ciclo `solicitada -> activa -> finalizada_alumno -> cerrada` (o `expirada`/`cancelada`), checklist de entrada/salida (booleanos) y `admin_id` (de ahí sale la firma del historial).

## Aplicarlo en un proyecto Supabase nuevo

### Opción A: SQL Editor

1. Crea el proyecto en <https://supabase.com>.
2. En **SQL Editor**, ejecuta en este orden, cada archivo completo:
   1. `schema.sql`
   2. `rls.sql`
   3. `rls_compat_backend_anon.sql` (mientras el Backend use la clave anon; ver abajo)
   4. `storage.sql`
   5. `seed.sql` (opcional, solo desarrollo/demo)
3. En **Authentication > Users** define una contraseña para los admins demo
   (`super.demo@example.com`, `admin.demo@example.com`) o crea tus propios admins.
4. Copia `Project URL`, `anon key` y `service_role key` a los `.env` del Backend y Frontend.

### Opción B: psql

```bash
# Con psql y la cadena de conexión de Settings > Database
export DB_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres'
for f in schema rls rls_compat_backend_anon storage seed; do
  psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/$f.sql
done
```

> TODO(verificar): estos archivos no están en formato de migraciones de la CLI
> (`supabase/migrations/`); si se adopta `supabase db push`, habrá que copiarlos
> como migraciones con marca de tiempo.

## Seguridad (leer antes de producción)

El Backend usa la clave **anon** en todos sus repositories. Por eso existe
`rls_compat_backend_anon.sql`, que da a `anon` acceso total a las 4 tablas
(incluidos NIPs y perfiles). Es lo mínimo para que la app funcione tal como está
y **no es seguro**. El camino correcto: cambiar los repositories a
`supabaseAdmin` (service_role) y borrar esas políticas (el comando está al final
del archivo). Ver hallazgos 1, 2 y 5 de `docs/BACKLOG_SPRINT1.md`.

## Validación realizada

Se cargaron `schema.sql`, `rls.sql`, `rls_compat_backend_anon.sql` y `seed.sql`
(dos veces, para comprobar idempotencia) en un `postgres:17-alpine` desechable,
con un stub mínimo de `auth.users`, `auth.uid()` y los roles `anon` y
`authenticated`. Se comprobó que RLS estricto deja a `anon` sin acceso a
sesiones, que un admin las ve y que el índice único impide dos sesiones abiertas
en la misma mesa. **No** se probaron `storage.sql` (requiere el esquema `storage`
de Supabase) ni el `seed.sql` contra el `auth.users` real de Supabase.

## Dudas abiertas

Buscar `TODO(verificar)` en esta carpeta: tipo de las PK `uuid` de modelos y
sesiones, columna `email` en `perfiles_admin`, posibles estados extra de mesa,
configuración real del bucket y compatibilidad del insert en `auth.users`.
