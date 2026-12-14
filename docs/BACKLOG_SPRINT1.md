# Backlog Sprint 1 - LabControl UG

Auditoría realizada el 2026-12-14. Sin cambios de código de la app; solo `.gitignore` y este documento.

## 1. Resumen del estado actual

**Stack:** React 19 + Vite 8 + CSS Modules (Frontend); Express 5 con patrón Controlador-Servicio-Repositorio (Backend); Supabase (Postgres, Auth, Storage, Realtime). Despliegue unificado: Express sirve `Frontend/dist` (`render.yaml`, health en `/api/health`).

| Área | Estado |
|---|---|
| Frontend `npm ci` | FALLA: `package-lock.json` desincronizado (falta `@emnapi/core`, `@emnapi/runtime`). `npm install` funciona y actualizó el lockfile (cambio local sin commitear). |
| Backend `npm ci` | OK (107 paquetes). |
| Frontend build | OK (Vite, ~0.8 s). Aviso: chunk de 543 kB (>500 kB). |
| Frontend lint | FALLA: 47 problemas (45 errores, 2 avisos): `no-unused-vars`, `no-empty`, `react-hooks/set-state-in-effect`, etc. |
| Backend build/lint/tests | No existen (sin script `test`, sin linter, sin framework de pruebas). |
| `npm audit` | Backend 7 vulnerabilidades (1 crítica, 3 altas); Frontend 16 (1 crítica, 10 altas). |
| Git | La carpeta NO es repo git (sin `.git`). Remotos conocidos solo por memoria (ver sección 4). |
| CI / README | Sin CI. README con instalación incompleta (termina en el `git clone`), sin capturas ni arquitectura detallada; describe "polling" aunque el dashboard ya usa Realtime parcialmente. |

**Variables de entorno requeridas** (no hay `.env.example`; los nombres salen de `render.yaml` y `Backend/src/config/supabase.js`):
- Backend: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `PORT` (opcional), `TZ=America/Mexico_City`, `NODE_ENV`.
- Frontend (build time): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, opcional `VITE_API_URL`.
- Base de datos: proyecto Supabase con tablas `mesas`, `sesiones_laboratorio`, `perfiles_admin`, modelos de equipo y `kit_accesorios`, Auth habilitado y Realtime en `sesiones_laboratorio`. No hay migraciones/esquema SQL versionado.

## 2. Hallazgos priorizados

### Críticos / altos
1. **NIP validado en el cliente y en texto plano.** `VistaAlumno.jsx` compara `nipIntento === sesionActual.nip`; el NIP viaja en el JSON de `GET /api/sesiones/activa/:mesa_id` (público) y se guarda sin hash. Cualquiera con la URL de la mesa puede leerlo.
2. **Endpoints de sesión sin autenticación ni validación de propiedad:** `POST /solicitar`, `PUT /:id/entrada`, `PUT /:id/liberar`, `GET /:id`, `GET /activa/:mesa_id` son públicos. `registrarEntrada` escribe `req.body` sin validar y sin comprobar estado de la sesión (se puede reescribir el NIP de una sesión ajena sabiendo el id).
3. **`GET /api/admins` es público** y expone perfiles (nombres, roles, `firma_url`). Debe requerir `verificarAdmin`.
4. **Asignación masiva (mass assignment):** `PUT /api/mesas/:id` y `PUT /api/admins/:id` pasan `req.body` completo a la BD; `POST/PUT mesas` solo exigen admin (no super admin). `finalizar` confía en `admin_id` del body en lugar de `req.admin`.
5. **Operaciones con cliente anon:** todos los repositorios usan la clave anon; la seguridad real depende de RLS de Supabase, que no está versionada ni documentada. Verificar políticas.
6. **Dependencias con vulnerabilidades críticas/altas** (backend y frontend, incluye react-router DoS).

### Medios
7. `cors()` abierto a cualquier origen; sin `helmet`, sin rate limiting (login, solicitar mesa, NIP).
8. Sin validación de esquema de entrada (zod/joi); errores internos de Supabase se devuelven al cliente (`error.message`); `console.log(req.body)` en actualizar mesa.
9. Token de admin en `localStorage` (riesgo XSS); contraseñas de nuevos admins se capturan como texto visible (`type="text"` en `GestionAdmins.jsx`) y sin política de complejidad.
10. Condiciones de carrera: `solicitarMesa` lee estado y luego actualiza (no atómico); `limpiarExpiradas` se ejecuta en cada GET de sesiones además del cron.
11. Lógica duplicada/inconsistente: controladores con acceso directo a Supabase (`sesionController`, `mesaController`) saltándose servicios/repositorios; `registrarEntradaAlumno` y `cerrarSesion` en el servicio no se usan; `verificarSuperAdmin` importado sin usar en `mesaRoutes`; IDs `MESA_01` vs `MESA-01` inconsistentes.
12. Polling en `ResumenMesas` (5 s), `MesasActivas` (10 s), `SolicitudesPendientes` (10 s) y `VistaAlumno`; Realtime solo en `AdminDashboard`. Carga innecesaria a Supabase.

### Bajos
13. Lint rojo en frontend (47 problemas), bundle >500 kB (sin code-splitting).
14. Sin tests, sin CI, sin `.env.example`, sin esquema SQL/seed, lockfile frontend desincronizado.
15. `Frontend/dist` estaba presente en el árbol; ahora ignorado por `.gitignore`.
16. Sin hallazgos de secretos hardcodeados en `src/` de ambos paquetes y no hay archivos `.env*`, `*.mp4`, `*.zip` ni llaves `adminsdk` en el árbol (revisión por búsqueda de patrones; confirmar en el historial de GitHub de los remotos antes de publicar, ya que el repo público podría contener commits anteriores con claves).
17. Ruta `/` devuelve 404 (sin landing); dos remotos (uno privado, uno público) para el mismo código.

## 3. Historias de usuario

### HU-01 Higiene del repositorio y CI base
Como **desarrollador** quiero un repo limpio con `.env.example`, lockfiles sincronizados y lint en verde para que cualquiera pueda clonar y correr el proyecto.
- Criterios: `npm ci` pasa en Frontend y Backend; `npm run lint` sin errores en ambos; `.env.example` en Backend y Frontend sin valores reales; `npm audit --omit=dev` sin vulnerabilidades críticas.
- Puntos: **3** | Label: `chore`

### HU-02 Tests automatizados del backend
Como **desarrollador** quiero pruebas del backend (Vitest/Jest + supertest, Supabase mockeado) para detectar regresiones en sesiones, mesas y auth.
- Criterios: script `npm test`; cobertura de `cronService` (cortes de bloque 15/10 min en `America/Mexico_City`), `sesionService` (transiciones de estado), middlewares de auth/rol y rutas principales; mínimo 60 % de líneas en services y middlewares; app exportable sin `listen` para pruebas.
- Puntos: **5** | Label: `user-story`

### HU-03 Auth JWT y roles revisados
Como **super administrador** quiero que cada endpoint valide token y rol (alumno público acotado, admin, super_admin) para que nadie pueda ver o modificar datos que no le corresponden.
- Criterios: `GET /api/admins` requiere admin; mesas POST/PUT/DELETE definidos por rol; `finalizar` usa `req.admin.id`; listas blancas de campos en PUT mesas/admins; matriz de permisos documentada; tests por rol (401/403/200); expiración/refresh de token manejado en el frontend.
- Puntos: **5** | Label: `bug`

### HU-04 NIP seguro de sesión
Como **alumno** quiero que el NIP de mi mesa se verifique en el servidor y se guarde cifrado para que otro equipo no pueda tomar mi sesión.
- Criterios: NIP guardado con hash (bcrypt/argon2); nuevo endpoint `POST /api/sesiones/:id/verificar-nip`; ninguna respuesta pública incluye NIP; límite de intentos (rate limit) con bloqueo temporal; `registrarEntrada` solo permitido una vez y en estado válido; pruebas incluidas.
- Puntos: **5** | Label: `bug`

### HU-05 Validación de entradas y endurecimiento HTTP
Como **administrador del laboratorio** quiero que la API valide y limite las peticiones para evitar datos corruptos y abuso.
- Criterios: esquemas (zod/joi) en todas las rutas con body/params/query; `helmet`; CORS restringido por variable `CORS_ORIGINS`; rate limit en login y rutas públicas; manejador de errores central que no filtra mensajes internos; eliminar `console.log(req.body)`.
- Puntos: **3** | Label: `bug`

### HU-06 Dashboard en tiempo real con SSE
Como **administrador** quiero ver mesas y solicitudes actualizarse al instante sin recargar para reaccionar rápido a las peticiones.
- Criterios: endpoint `GET /api/eventos` (SSE) autenticado que emite cambios de mesas/sesiones; frontend reemplaza los `setInterval` de `ResumenMesas`, `MesasActivas` y `SolicitudesPendientes`; reconexión automática con `EventSource`; keep-alive compatible con Render; fallback a una carga puntual si cae la conexión; sin llamadas periódicas en la pestaña de red.
- Puntos: **8** | Label: `user-story`

### HU-07 Exportar bitácoras a PDF
Como **encargado del laboratorio** quiero exportar la bitácora por mesa, semestre o fecha a PDF con folio y firma del admin para entregarla como evidencia.
- Criterios: botón "Exportar PDF" en `HistorialSesiones` respetando filtros; encabezado institucional (UG DICIS), folios cada 10 registros, firma digital (`firma_url`) del admin; paginación correcta del PDF; descarga funcional en escritorio y móvil; prueba con 100+ registros.
- Puntos: **5** | Label: `user-story`

### HU-08 Datos demo y esquema de base de datos
Como **reclutador o colaborador** quiero levantar el proyecto con datos de ejemplo para ver el sistema funcionando sin acceso a la base de producción.
- Criterios: carpeta `supabase/` con `schema.sql` (tablas, constraints, RLS) y `seed.sql` (mesas, modelos, sesiones y admins ficticios, sin datos reales); script `npm run seed`; credenciales demo documentadas solo para el entorno de demo; instrucciones de proyecto Supabase nuevo en el README.
- Puntos: **5** | Label: `user-story`

### HU-09 README profesional con arquitectura y capturas
Como **reclutador** quiero un README claro con arquitectura, capturas y pasos de instalación para evaluar el proyecto en minutos.
- Criterios: diagrama de arquitectura (cliente, API Express, Supabase, Render); capturas de login, dashboard, vista alumno y bitácora PDF; tabla de variables de entorno; instalación completa y comandos; corregir descripción de "polling" a SSE/Realtime; roles y flujo de una sesión; enlace a demo y licencia.
- Puntos: **2** | Label: `docs`

### HU-10 Integración continua en GitHub Actions
Como **desarrollador** quiero que cada push y pull request ejecute lint, tests y build para no integrar código roto.
- Criterios: `.github/workflows/ci.yml` con Node LTS, caché npm, jobs backend (lint+test) y frontend (lint+build); `npm ci` en ambos; `npm audit --audit-level=high` informativo; insignia de estado en el README; protección de rama `main` recomendada.
- Puntos: **3** | Label: `chore`

### HU-11 Despliegue estable en Render
Como **usuario del laboratorio** quiero acceder al sistema en una URL pública estable para usarlo en las mesas reales con QR.
- Criterios: `render.yaml` actualizado (`npm ci`, `--include=dev` solo en build, `autoDeploy` desde `main`, variables `CORS_ORIGINS`/`VITE_API_URL`); health check verde; prueba con QR `/mesa/MESA-01` desde teléfono; manejo del arranque en frío (plan free) documentado; deploy automático tras CI en verde.
- Puntos: **3** | Label: `chore`

### HU-12 Optimización del frontend y manejo de sesión
Como **alumno o administrador** quiero una app rápida y con mensajes de error claros para no perder tiempo en el laboratorio.
- Criterios: code-splitting por ruta (`React.lazy`) con chunk principal <500 kB; reemplazar `alert()` por toasts; campo de contraseña de nuevo admin como `password`; corrección de hooks (`set-state-in-effect`); estado de carga y error en cada vista.
- Puntos: **3** | Label: `design`

**Total: 46 puntos.** Orden sugerido: HU-01, HU-03, HU-04, HU-05, HU-02, HU-10, HU-08, HU-06, HU-07, HU-11, HU-12, HU-09.

## 4. Repositorio remoto

No hay `.git` local. Según `_agents/memoria_contexto.md`, la carpeta estuvo conectada a dos remotos de GitHub que apuntaban al commit `c2f456d`:
- `origin`: `Eladio1234/LabControl-UG` (público).
- `sistema`: `Eladio1234/Sistema_Lab-mediciones` (privado).

Los cambios locales (timer 15/10 min, preparación para Render, fix de `MESA_`) figuran como pendientes de commit/push. Al recuperar el historial, clonar y copiar los cambios o hacer `git init` y `git remote add`, según decida el equipo.
