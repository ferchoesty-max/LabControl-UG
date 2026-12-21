# LabControl UG

[![CI](https://github.com/ferchoesty-max/LabControl-UG/actions/workflows/ci.yml/badge.svg)](https://github.com/ferchoesty-max/LabControl-UG/actions/workflows/ci.yml)

**Demo en vivo (entorno demo del fork):** [Panel de administración (`/auth-lab-dicis-0`)](https://labcontrol-ug-demo.onrender.com/auth-lab-dicis-0)
- Vista de alumno (QR mesa 1): [`/mesa/MESA-01`](https://labcontrol-ug-demo.onrender.com/mesa/MESA-01)
- Health check: [`/api/health`](https://labcontrol-ug-demo.onrender.com/api/health) (en plan gratuito de Render puede tardar 30-50 s en despertar tras inactividad)
- Keepalive Supabase: `.github/workflows/keepalive.yml` llama lunes y jueves a [`/api/health/db`](https://labcontrol-ug-demo.onrender.com/api/health/db) (consulta real a `mesas`) para evitar que Supabase pause el proyecto gratuito tras 7 días sin actividad.
- La raíz `/` devuelve `404` a propósito porque la aplicación solo expone las rutas anteriores por seguridad.

Sistema web para controlar el uso de las mesas de trabajo de los laboratorios de la División de Ingenierías del Campus Irapuato-Salamanca (DICIS) de la Universidad de Guanajuato. Nació como proyecto de servicio social.

## El problema

En el laboratorio de mediciones, el préstamo de mesas y equipo (osciloscopios, multímetros, generadores, fuentes) se llevaba en papel: quién usó qué mesa, a qué hora, con qué equipo en qué estado y quién lo recibió. Eso dificulta saber en tiempo real qué mesas están libres, detectar equipo dañado y reconstruir quién lo usó cuando algo falla.

LabControl UG sustituye la bitácora en papel por un flujo digital: el alumno escanea el código QR de su mesa, el administrador aprueba la solicitud y, al terminar, ambos dejan registrado el estado del equipo.

## Funcionalidades

- **Solicitud por QR:** cada mesa tiene un código QR que abre la vista del alumno (`/mesa/:id`).
- **Aprobación del administrador:** las peticiones esperan 5 minutos; si nadie las aprueba, expiran y la mesa se libera sola.
- **Checklist de equipo:** el alumno registra el estado del osciloscopio y multímetros al entrar, y el administrador al cerrar la sesión.
- **NIP de sesión** de 4 dígitos almacenado con hash (`nip_hash`) y límite de intentos en el servidor para bloquear la pantalla de la mesa.
- **Corte automático de clase:** un proceso del backend pasa la sesión a revisión 15 o 10 minutos antes de que termine cada bloque de 2 horas (08:00 a 18:00, zona `America/Mexico_City`), configurable por mesa.
- **Panel de administración:** resumen de mesas, solicitudes pendientes, mesas activas, inventario, catálogo de modelos de equipo e historial paginado con filtros por mesa, fecha y semestre, además de exportación de bitácora a PDF firmada.
- **Tiempo real** de mesas y solicitudes mediante SSE (`GET /api/eventos` y `GET /api/eventos/mesa/:mesa_id`), con reconexión automática e indicador "en vivo".
- **Firma digital** del administrador, guardada en Supabase Storage, para los reportes.
- **Roles:** `admin` y `super_admin` (gestión de administradores y del catálogo de modelos).

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | React 19, Vite, React Router, CSS Modules, `qrcode.react`, `react-hot-toast` |
| Backend | Node.js (ES modules), Express 5, `@supabase/supabase-js` |
| Datos | Supabase: PostgreSQL, Auth, Storage y Realtime |
| CI | GitHub Actions |
| Despliegue | Render (servicio web único) |

## Arquitectura

```mermaid
flowchart LR
    Alumno["Alumno (móvil, QR)"] -->|HTTPS| Web
    Admin["Administrador (escritorio)"] -->|HTTPS| Web

    subgraph Render["Render: servicio web único"]
        Web["Express: API REST /api/* y archivos estáticos de Frontend/dist"]
        Cron["Limpieza automática cada 15 s: peticiones vencidas y corte de clase"]
    end

    Web --> Cron
    Web -->|supabase-js| DB[("Supabase PostgreSQL")]
    Cron -->|supabase-js| DB
    Web -->|createUser / deleteUser| Auth["Supabase Auth"]
    Admin -.->|login, Realtime y Storage| Auth
    Admin -.->|Realtime: sesiones_laboratorio| DB
    Admin -.->|firma digital| Storage["Supabase Storage: firmas_admin"]
```

El backend sigue el patrón Controlador, Servicio y Repositorio. En producción Express sirve también el build del frontend, por lo que se despliega como un solo servicio.

## Estructura del repositorio

```
.
├── Backend/            API Express
│   └── src/
│       ├── config/         Cliente de Supabase
│       ├── controllers/    Entrada/salida HTTP
│       ├── middlewares/    verificarAdmin, verificarSuperAdmin
│       ├── repositories/   Acceso a Supabase
│       ├── routes/         /api/mesas, /api/modelos, /api/sesiones, /api/admins
│       └── services/       Lógica de negocio y cron de limpieza
├── Frontend/           SPA React + Vite
│   └── src/
│       ├── components/     Inventario, historial, modales, gestión
│       ├── config/         URL de la API y de Supabase
│       └── views/          Login, AdminDashboard, VistaAlumno
├── database/           Esquema SQL, RLS y datos demo (ver database/README.md)
├── docs/               Backlog del Sprint 1 y capturas
├── .github/workflows/  CI
└── render.yaml         Blueprint de despliegue en Render
```

## Puesta en marcha local

Requisitos: Node.js 22 (el que usa el CI) y un proyecto de Supabase.

### 1. Base de datos

Crea un proyecto en Supabase y aplica los scripts de `database/` en el orden indicado en [`database/README.md`](database/README.md) (`schema.sql`, `rls.sql`, `storage.sql` y, opcionalmente, `seed.sql` con datos demo).

### 2. Backend

```bash
cd Backend
cp .env.example .env
npm install
npm run dev
```

Variables de `Backend/.env`:

| Variable | Descripción |
|---|---|
| `SUPABASE_URL` | URL del proyecto Supabase |
| `SUPABASE_SERVICE_KEY` | Clave `service_role` (solo backend, nunca en el frontend) |
| `PORT` | Puerto de la API (por defecto 3000) |
| `LAB_TIMEZONE` | Zona horaria para el corte de clase (por defecto `America/Mexico_City`) |
| `TZ` | Zona horaria del proceso |
| `NODE_ENV` | `development` o `production` (en producción se confía en el primer proxy para la IP del rate limit) |
| `CORS_ORIGIN` | Orígenes CORS permitidos, separados por comas. Vacío: ninguno en producción (mismo origen) o `http://localhost:5173` en desarrollo |
| `RATE_LIMIT_MAX` | Peticiones por IP y minuto a `/api` (por defecto 600) |
| `RATE_LIMIT_ESCRITURA_MAX` | Peticiones por IP y minuto a cada escritura pública del alumno (por defecto 60) |
| `DEMO_LOGIN_ENABLED` | Opcional: con `true` habilita `POST /api/auth/demo` y el botón de acceso demo de solo lectura en `/auth-lab-dicis-0` (apagado por defecto) |
| `DEMO_RATE_LIMIT_MAX` | Peticiones por IP y minuto al acceso demo (por defecto 10) |

### 3. Frontend

```bash
cd Frontend
cp .env.example .env
npm install
npm run dev
```

Variables de `Frontend/.env`:

| Variable | Descripción |
|---|---|
| `VITE_SUPABASE_URL` | URL del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Clave anon |
| `VITE_API_URL` | URL del backend (por defecto `http://localhost:3000` en desarrollo) |
| `VITE_ALUMNO_APP_URL` | URL base que se codifica en los QR (por defecto, el origen actual) |

El login de administración está en `/auth-lab-dicis-0`. Cuando el entorno define `DEMO_LOGIN_ENABLED=true`, aparece el botón **Entrar como admin demo** (sin contraseñas fijas ni en el repositorio), que abre el panel en modo de solo lectura bloqueando escrituras en backend (`403`) y en RLS de Supabase. No subas nunca archivos `.env`: están ignorados por `.gitignore`.

## Scripts

| Paquete | Comando | Acción |
|---|---|---|
| Backend | `npm run dev` | Servidor con recarga (nodemon) |
| Backend | `npm start` | Servidor en producción |
| Frontend | `npm run dev` | Servidor de desarrollo de Vite |
| Frontend | `npm run build` | Build de producción en `Frontend/dist` |
| Frontend | `npm run lint` | ESLint |
| Frontend | `npm run preview` | Vista previa del build |

## Integración continua

El workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) corre en cada push a `main` y en cada pull request, con Node 22:

- **Frontend:** `npm ci`, `npm run lint`, `npm run build` y `npm audit --omit=dev --audit-level=high`.
- **Backend:** `npm ci`, `npm run lint`, `npm test` (Vitest + cobertura) y `npm audit --omit=dev --audit-level=high`.

## Despliegue en Render y Supabase

[`render.yaml`](render.yaml) define un servicio web único `labcontrol-ug` (plan gratuito) que compila el frontend y lo sirve desde Express:

1. **Base de datos en Supabase:** ejecuta en orden [`database/schema.sql`](database/schema.sql), [`database/rls.sql`](database/rls.sql) y [`database/storage.sql`](database/storage.sql) en el SQL Editor (si actualizas desde una versión previa con `nip` en texto plano, `schema.sql` migra la columna a `nip_hash`).
2. **Servicio en Render:** conecta `ferchoesty-max/LabControl-UG` en la rama `main` (o crea un Blueprint con `render.yaml`) con `autoDeploy: true`.
3. **Variables de entorno:** configura `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `CORS_ORIGIN` (vacío si frontend y backend comparten dominio) y `VITE_ALUMNO_APP_URL` (URL pública de Render para los QR). `VITE_API_URL` queda vacío en producción para usar rutas relativas (`/api/...`).
4. **Verificación y arranque en frío (plan free):** Render suspende la instancia tras ~15 minutos sin tráfico; la primera petición después del reposo puede tardar entre 30 y 50 segundos en despertar el contenedor. Puedes verificar o precalentar el servicio consultando `GET /api/health`.

## Capturas

Las imágenes se guardan en `docs/capturas/`. Pendientes de agregar:

| Pantalla | Archivo |
|---|---|
| Login de administración | `docs/capturas/login.png` |
| Resumen de mesas | `docs/capturas/resumen-mesas.png` |
| Solicitudes pendientes y mesas activas | `docs/capturas/mesas-activas.png` |
| Vista del alumno (QR) | `docs/capturas/vista-alumno.png` |
| Inventario y alta de mesa con QR | `docs/capturas/inventario.png` |
| Historial de sesiones | `docs/capturas/historial.png` |

<!-- Cuando existan, reemplaza la tabla por: ![Resumen de mesas](docs/capturas/resumen-mesas.png) -->

## Equipo

Proyecto de servicio social en DICIS, Universidad de Guanajuato. Colaboradores que aparecen en el historial de git:

- **Luis Eladio Zarate Gomez** (`Eladio1234`): autor del repositorio original, [Eladio1234/LabControl-UG](https://github.com/Eladio1234/LabControl-UG).
- **ferchoesty-max**: mantiene este fork, [ferchoesty-max/LabControl-UG](https://github.com/ferchoesty-max/LabControl-UG).

## Licencia

El repositorio no incluye un archivo de licencia. Hasta que el equipo defina una, todos los derechos quedan reservados. (Los `package.json` declaran `ISC` en el Backend, sin archivo `LICENSE`.)
