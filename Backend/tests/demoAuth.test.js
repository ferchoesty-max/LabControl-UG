import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

const demoAuthState = vi.hoisted(() => ({
  users: [],
  lastCreateArgs: null,
  lastUpdateArgs: null,
  passwordsVistos: [],
  signInFn: async () => ({
    data: { session: { access_token: 'tok-demo-access', refresh_token: 'tok-demo-refresh' } },
    error: null
  })
}));

vi.mock('../src/config/supabase.js', async () => {
  const { client, admin } = await import('./helpers/supabaseFake.js');
  return {
    supabase: client,
    supabaseAdmin: {
      ...admin,
      auth: {
        ...admin.auth,
        admin: {
          ...admin.auth.admin,
          listUsers: async () => ({ data: { users: demoAuthState.users }, error: null }),
          createUser: async (args) => {
            demoAuthState.lastCreateArgs = args;
            demoAuthState.passwordsVistos.push(args.password);
            const u = { id: 'u-demo-1', email: args.email, app_metadata: args.app_metadata };
            demoAuthState.users.push(u);
            return { data: { user: u }, error: null };
          },
          updateUserById: async (id, args) => {
            demoAuthState.lastUpdateArgs = { id, args };
            demoAuthState.passwordsVistos.push(args.password);
            const idx = demoAuthState.users.findIndex((u) => u.id === id);
            if (idx >= 0) {
              demoAuthState.users[idx] = { ...demoAuthState.users[idx], app_metadata: args.app_metadata };
              return { data: { user: demoAuthState.users[idx] }, error: null };
            }
            return { data: { user: null }, error: { message: 'not found' } };
          }
        }
      }
    },
    crearClienteAuthDemo: () => ({
      auth: { signInWithPassword: demoAuthState.signInFn }
    })
  };
});

import app from '../src/app.js';
import { auth, encolar, reiniciar } from './helpers/supabaseFake.js';
import { bloquearEscrituraDemo } from '../src/middlewares/authMiddleware.js';

const envOriginal = process.env.DEMO_LOGIN_ENABLED;
const rateOriginal = process.env.DEMO_RATE_LIMIT_MAX;

beforeEach(() => {
  reiniciar();
  demoAuthState.users = [];
  demoAuthState.lastCreateArgs = null;
  demoAuthState.lastUpdateArgs = null;
  demoAuthState.passwordsVistos = [];
  demoAuthState.signInFn = async () => ({
    data: { session: { access_token: 'tok-demo-access', refresh_token: 'tok-demo-refresh' } },
    error: null
  });
  delete process.env.DEMO_LOGIN_ENABLED;
  delete process.env.DEMO_RATE_LIMIT_MAX;
});

afterEach(() => {
  if (envOriginal === undefined) delete process.env.DEMO_LOGIN_ENABLED;
  else process.env.DEMO_LOGIN_ENABLED = envOriginal;
  if (rateOriginal === undefined) delete process.env.DEMO_RATE_LIMIT_MAX;
  else process.env.DEMO_RATE_LIMIT_MAX = rateOriginal;
});

describe('acceso demo de un clic (/api/auth/demo)', () => {
  it('reporta status disabled y responde 404 por defecto', async () => {
    const status = await request(app).get('/api/auth/demo/status');
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ enabled: false });

    const login = await request(app).post('/api/auth/demo');
    expect(login.status).toBe(404);
    expect(login.body.error).toBeTypeOf('string');
  });

  it('cuando DEMO_LOGIN_ENABLED=true devuelve solo access_token y refresh_token con clave aleatoria distinta', async () => {
    process.env.DEMO_LOGIN_ENABLED = 'true';

    const status = await request(app).get('/api/auth/demo/status');
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ enabled: true });

    encolar('perfiles_admin', { data: null, error: null });
    const r1 = await request(app).post('/api/auth/demo').set('X-Forwarded-For', '203.0.113.10');
    expect(r1.status).toBe(200);
    expect(Object.keys(r1.body).sort()).toEqual(['access_token', 'refresh_token']);
    expect(r1.body.access_token).toBe('tok-demo-access');
    expect(r1.body.refresh_token).toBe('tok-demo-refresh');
    expect(demoAuthState.lastCreateArgs?.app_metadata).toMatchObject({ demo: true, role: 'admin' });
    expect(demoAuthState.passwordsVistos[0].length).toBeGreaterThanOrEqual(32);

    // Segunda llamada reutiliza el usuario existente y rota la contraseña aleatoria
    encolar('perfiles_admin', { data: null, error: null });
    const r2 = await request(app).post('/api/auth/demo').set('X-Forwarded-For', '203.0.113.10');
    expect(r2.status).toBe(200);
    expect(demoAuthState.lastUpdateArgs?.id).toBe('u-demo-1');
    expect(demoAuthState.lastUpdateArgs?.args?.app_metadata).toMatchObject({ demo: true, role: 'admin' });
    expect(demoAuthState.passwordsVistos[1]).not.toBe(demoAuthState.passwordsVistos[0]);
  });

  it('aplica rate limit estricto por IP en POST /api/auth/demo', async () => {
    process.env.DEMO_LOGIN_ENABLED = 'true';
    const ip = '198.51.100.77';
    let ultimo;
    for (let i = 0; i < 12; i++) {
      encolar('perfiles_admin', { data: null, error: null });
      ultimo = await request(app).post('/api/auth/demo').set('X-Forwarded-For', ip);
    }
    expect(ultimo.status).toBe(429);
    expect(ultimo.body.error).toBeTypeOf('string');
  });
});

describe('protección de solo lectura para usuario demo', () => {
  const comoDemo = (rol = 'admin') => {
    auth.getUser = async () => ({
      data: { user: { id: 'u-demo-1', app_metadata: { demo: true } } },
      error: null
    });
    encolar('perfiles_admin', { data: { id: 'u-demo-1', rol }, error: null });
  };

  it('middleware bloquearEscrituraDemo bloquea escrituras y deja pasar lecturas', () => {
    const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
    const next = vi.fn();

    bloquearEscrituraDemo({ admin: { id: 'd1', rol: 'admin', esDemo: true }, method: 'POST', baseUrl: '/api/admins', path: '/' }, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();

    bloquearEscrituraDemo({ admin: { id: 'd1', rol: 'admin', esDemo: true }, method: 'GET', baseUrl: '/api/mesas', path: '/' }, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    bloquearEscrituraDemo({ admin: { id: 'a1', rol: 'admin', esDemo: false }, method: 'POST', baseUrl: '/api/mesas', path: '/' }, res, next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('demo recibe 403 en escrituras administrativas incluso con rol super_admin', async () => {
    const casos = [
      ['post', '/api/admins', { email: 'x@ugto.mx', password: 'Password123!', nombre_completo: 'Nuevo', rol: 'admin' }],
      ['delete', '/api/admins/11111111-1111-4111-8111-111111111111', undefined],
      ['put', '/api/admins/u-demo-1', { firma_url: 'https://ejemplo.com/f.png' }],
      ['post', '/api/mesas', { id: 'MESA-99', numero_mesa: 99 }],
      ['put', '/api/mesas/MESA-01', { estado_actual: 'disponible' }],
      ['put', '/api/sesiones/11111111-1111-4111-8111-111111111111/aprobar', undefined],
      ['put', '/api/sesiones/11111111-1111-4111-8111-111111111111/finalizar', { nota_admin: 'cerrado' }],
      ['post', '/api/modelos', { nombre_modelo: 'X', tipo_equipo: 'osciloscopio' }],
      ['delete', '/api/modelos/11111111-1111-4111-8111-111111111111', undefined]
    ];

    for (const [metodo, ruta, body] of casos) {
      comoDemo('super_admin');
      const req = request(app)[metodo](ruta).set('Authorization', 'Bearer demo-tok');
      const r = body ? await req.send(body) : await req;
      expect(r.status, `${metodo.toUpperCase()} ${ruta}`).toBe(403);
      expect(r.body.error).toMatch(/solo lectura/i);
    }
  });

  it('demo recibe 200 en lecturas administrativas', async () => {
    comoDemo('admin');
    encolar('sesiones_laboratorio', { data: [], error: null, count: 0 });
    const rSesiones = await request(app).get('/api/sesiones').set('Authorization', 'Bearer demo-tok');
    expect(rSesiones.status).toBe(200);

    comoDemo('admin');
    encolar('perfiles_admin', { data: [{ id: 'u-demo-1', nombre_completo: 'Demo', rol: 'admin' }], error: null });
    const rAdmins = await request(app).get('/api/admins').set('Authorization', 'Bearer demo-tok');
    expect(rAdmins.status).toBe(200);
  });

  it('admin normal no es bloqueado por el guard de demo', async () => {
    auth.getUser = async () => ({
      data: { user: { id: 'u-real-1', app_metadata: {} } },
      error: null
    });
    encolar('perfiles_admin', { data: { id: 'u-real-1', rol: 'admin' }, error: null });
    encolar('mesas', { data: { id: 'MESA-01', estado_actual: 'disponible' }, error: null });

    const r = await request(app)
      .put('/api/mesas/MESA-01')
      .set('Authorization', 'Bearer real-tok')
      .send({ estado_actual: 'disponible' });
    expect(r.status).toBe(200);
  });
});
