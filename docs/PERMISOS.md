# Matriz de permisos de la API

Autenticación: `Authorization: Bearer <JWT de Supabase>`. El middleware
`verificarAdmin` valida el JWT con Supabase Auth y lee el rol en
`perfiles_admin`; fija `req.admin = { id, rol }`. Sin token o token inválido: 401.
Con JWT válido pero sin perfil o rol insuficiente: 403.

El Backend usa la clave `service_role` (omite RLS); por eso esta matriz es la
barrera real. Ver `database/README.md` para RLS.

| Endpoint | Público | admin | super_admin | Notas |
|---|:-:|:-:|:-:|---|
| `GET /api/health` | sí | sí | sí | |
| `GET /api/mesas`, `GET /api/mesas/:id` | sí | sí | sí | Vista del alumno por QR |
| `POST /api/mesas`, `PUT /api/mesas/:id` | no | sí | sí | Lista blanca de campos; no se edita `estado_actual` ni `id` |
| `DELETE /api/mesas/:id` | no existe | | | Las mesas no se borran |
| `GET /api/modelos` | sí | sí | sí | Catálogo no sensible (lectura pública también en RLS) |
| `POST/PUT/DELETE /api/modelos` | no | no | sí | |
| `GET /api/admins` | no | sí | sí | |
| `POST /api/admins`, `DELETE /api/admins/:id` | no | no | sí | |
| `PUT /api/admins/:id` | no | solo su propio perfil, solo `firma_url` | cualquiera: `nombre_completo`, `rol`, `firma_url` | Anti escalada de privilegios |
| `POST /api/sesiones/solicitar` | sí | sí | sí | Flujo del alumno |
| `GET /api/sesiones/activa/:mesa_id` | sí | sí | sí | Flujo del alumno; nunca devuelve NIP ni hash |
| `GET /api/sesiones/:id` | sí | sí | sí | El alumno sondea el estado de su sesión; sin NIP ni hash |
| `PUT /api/sesiones/:id/entrada` | sí | sí | sí | Una sola vez, sesión `activa` sin NIP |
| `POST /api/sesiones/:id/verificar-nip` | sí | sí | sí | Con límite de intentos |
| `PUT /api/sesiones/:id/liberar` | sí | sí | sí | Solo sesiones `activa` |
| `GET /api/eventos` | no | sí | sí | SSE de cambios de mesas y sesiones. EventSource no envía cabeceras: acepta el JWT en `?token=` (o `Authorization`). Solo emite `{tipo, mesa_id, estado}`, sin NIP ni datos personales |
| `GET /api/eventos/mesa/:mesa_id` | sí | sí | sí | SSE del alumno, solo eventos de su mesa; es una señal para volver a pedir los datos |
| `GET /api/sesiones` | no | sí | sí | Historial |
| `GET /api/sesiones/bitacora.pdf` | no | sí | sí | PDF de bitácora; query `desde`, `hasta` (YYYY-MM-DD, obligatorias), `mesa_id`, `estado`; firma con el perfil de quien exporta |
| `PUT /api/sesiones/:id/aprobar` | no | sí | sí | |
| `PUT /api/sesiones/:id/finalizar` | no | sí | sí | Firma con `req.admin.id`; el `admin_id` del body se ignora |

Los endpoints de sesión públicos son el mínimo del flujo del alumno (escanea el
QR, solicita, registra entrada, verifica NIP, libera). El `id` de sesión es un
UUID no adivinable; el NIP se guarda solo como hash.

## Endurecimiento HTTP

- Todas las rutas con `params`, `query` o `body` validan con zod
  (`Backend/src/validation/schemas.js`); entrada inválida responde 400 con
  `{ error, detalles }`. Los campos no declarados se descartan (sin asignación masiva).
- `helmet` (CSP ajustada a Supabase y Google Fonts), CORS por `CORS_ORIGIN`,
  límite de body de 100 kB (413), rate limit general por IP y límite propio por
  cada escritura pública del alumno (429).
- Los errores internos (Supabase, excepciones) nunca llegan al cliente: se
  registran en el servidor y se responde un mensaje genérico, sin stack.
- El login lo resuelve Supabase Auth directamente desde el frontend, por lo que
  su rate limit lo aplica Supabase, no este backend.
