import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';
import { auth, encolar, llamadas, reiniciar } from './helpers/supabaseFake.js';

beforeEach(reiniciar);

const Bearer = 'Bearer token';
const comoRol = (rol, id = 'u1') => {
  auth.getUser = async () => ({ data: { user: { id } }, error: null });
  encolar('perfiles_admin', { data: { id, rol }, error: null });
};
// Usuario con JWT válido pero sin perfil de admin
const sinPerfil = () => {
  auth.getUser = async () => ({ data: { user: { id: 'x' } }, error: null });
  encolar('perfiles_admin', { data: null, error: { message: 'no rows' } });
};
const payloadDe = (tabla, op = 'update') =>
  llamadas.filter((l) => l.tabla === tabla).flatMap((l) => l.ops).find(([o]) => o === op)?.[1];

describe('GET /api/admins', () => {
  it('401 sin token', async () => {
    expect((await request(app).get('/api/admins')).status).toBe(401);
  });
  it('403 con JWT válido sin perfil de admin', async () => {
    sinPerfil();
    expect((await request(app).get('/api/admins').set('Authorization', Bearer)).status).toBe(403);
  });
  it.each(['admin', 'super_admin'])('200 con rol %s', async (rol) => {
    comoRol(rol);
    encolar('perfiles_admin', { data: [{ id: 'u1' }], error: null });
    const r = await request(app).get('/api/admins').set('Authorization', Bearer);
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ id: 'u1' }]);
  });
});

describe('POST /api/mesas', () => {
  const body = { id: 'MESA-09', numero_mesa: 9 };
  it('401 sin token', async () => {
    expect((await request(app).post('/api/mesas').send(body)).status).toBe(401);
  });
  it('403 sin perfil de admin', async () => {
    sinPerfil();
    expect((await request(app).post('/api/mesas').set('Authorization', Bearer).send(body)).status).toBe(403);
  });
  it.each(['admin', 'super_admin'])('201 con rol %s y descarta campos fuera de la lista blanca', async (rol) => {
    comoRol(rol);
    encolar('mesas', { data: { id: 'MESA-09' }, error: null });
    const r = await request(app).post('/api/mesas').set('Authorization', Bearer)
      .send({ ...body, estado_actual: 'ocupada', created_at: '2000-01-01', hack: 1 });
    expect(r.status).toBe(201);
    const ins = payloadDe('mesas', 'insert')[0];
    expect(ins).toMatchObject(body);
    expect(ins).not.toHaveProperty('estado_actual');
    expect(ins).not.toHaveProperty('created_at');
    expect(ins).not.toHaveProperty('hack');
  });
});

describe('PUT /api/mesas/:id', () => {
  it('401 sin token', async () => {
    expect((await request(app).put('/api/mesas/MESA-01').send({})).status).toBe(401);
  });
  it('403 sin perfil de admin', async () => {
    sinPerfil();
    expect((await request(app).put('/api/mesas/MESA-01').set('Authorization', Bearer).send({})).status).toBe(403);
  });
  it.each(['admin', 'super_admin'])('200 con rol %s y solo actualiza campos permitidos', async (rol) => {
    comoRol(rol);
    encolar('mesas', { data: { id: 'MESA-01' }, error: null }); // obtenerPorId
    encolar('mesas', { data: { id: 'MESA-01' }, error: null }); // actualizar
    const r = await request(app).put('/api/mesas/MESA-01').set('Authorization', Bearer)
      .send({ notas_mantenimiento: 'ok', id: 'MESA-99', estado_actual: 'ocupada', created_at: 'x' });
    expect(r.status).toBe(200);
    expect(payloadDe('mesas')).toEqual({ notas_mantenimiento: 'ok' });
  });
});

describe('PUT /api/admins/:id', () => {
  it('401 sin token', async () => {
    expect((await request(app).put('/api/admins/u2').send({ nombre_completo: 'X' })).status).toBe(401);
  });
  it('403 sin perfil de admin', async () => {
    sinPerfil();
    expect((await request(app).put('/api/admins/u2').set('Authorization', Bearer).send({ nombre_completo: 'X' })).status).toBe(403);
  });
  it('403 si un admin edita el perfil de otro', async () => {
    comoRol('admin', 'u1');
    const r = await request(app).put('/api/admins/u2').set('Authorization', Bearer).send({ firma_url: 'https://x/f.png' });
    expect(r.status).toBe(403);
  });
  it('200 si un admin actualiza su propia firma, ignorando rol y nombre (sin escalada)', async () => {
    comoRol('admin', 'u1');
    encolar('perfiles_admin', { data: { id: 'u1' }, error: null });
    const r = await request(app).put('/api/admins/u1').set('Authorization', Bearer)
      .send({ firma_url: 'https://x/f.png', rol: 'super_admin', nombre_completo: 'Otro', id: 'u9' });
    expect(r.status).toBe(200);
    expect(payloadDe('perfiles_admin')).toEqual({ firma_url: 'https://x/f.png' });
  });
  it('200 super_admin edita a otro con lista blanca', async () => {
    comoRol('super_admin', 'u1');
    encolar('perfiles_admin', { data: { id: 'u2' }, error: null });
    const r = await request(app).put('/api/admins/u2').set('Authorization', Bearer)
      .send({ nombre_completo: 'Nuevo', rol: 'admin', id: 'u9', created_at: 'x' });
    expect(r.status).toBe(200);
    expect(payloadDe('perfiles_admin')).toEqual({ nombre_completo: 'Nuevo', rol: 'admin' });
  });
});

describe('modelos (POST/PUT/DELETE solo super_admin)', () => {
  const casos = [
    ['post', '/api/modelos', { nombre_modelo: 'M', tipo_equipo: 'fuente' }],
    ['put', '/api/modelos/m1', { nombre_modelo: 'M2' }],
    ['delete', '/api/modelos/m1', undefined]
  ];
  it.each(casos)('%s %s: 401 / 403 admin / 403 sin perfil / éxito super_admin', async (metodo, ruta, body) => {
    const llamar = () => request(app)[metodo](ruta).set('Authorization', Bearer).send(body);
    expect((await request(app)[metodo](ruta).send(body)).status).toBe(401);
    sinPerfil();
    expect((await llamar()).status).toBe(403);
    comoRol('admin');
    expect((await llamar()).status).toBe(403);
    comoRol('super_admin');
    encolar('modelos_equipo', { data: { id: 'm1' }, error: null });
    expect((await llamar()).status).toBeLessThan(300);
  });
});

describe('sesiones: rutas de administrador', () => {
  const rutas = [
    ['get', '/api/sesiones'],
    ['put', '/api/sesiones/s1/aprobar'],
    ['put', '/api/sesiones/s1/finalizar']
  ];
  it.each(rutas)('%s %s: 401 sin token y 403 sin perfil', async (metodo, ruta) => {
    expect((await request(app)[metodo](ruta)).status).toBe(401);
    sinPerfil();
    expect((await request(app)[metodo](ruta).set('Authorization', Bearer)).status).toBe(403);
  });

  it.each(['admin', 'super_admin'])('finalizar con rol %s firma con req.admin.id, no con admin_id del body', async (rol) => {
    comoRol(rol, 'admin-real');
    encolar('sesiones_laboratorio', { data: [{ id: 's1', mesa_id: 'M1' }], error: null });
    const r = await request(app).put('/api/sesiones/s1/finalizar').set('Authorization', Bearer)
      .send({ admin_id: 'suplantado', estado_sesion: 'activa', nota_admin: 'ok' });
    expect(r.status).toBe(200);
    const upd = payloadDe('sesiones_laboratorio');
    expect(upd.admin_id).toBe('admin-real');
    expect(upd.estado_sesion).toBe('cerrada');
  });
});

describe('rutas públicas del flujo del alumno (sin token)', () => {
  it('mesas y modelos de lectura, activa, GET :id, solicitar, entrada, verificar-nip y liberar no piden token', async () => {
    const publicas = [
      ['get', '/api/mesas'], ['get', '/api/mesas/MESA-01'], ['get', '/api/modelos'],
      ['get', '/api/sesiones/activa/MESA-01'], ['get', '/api/sesiones/s1'],
      ['post', '/api/sesiones/solicitar'], ['put', '/api/sesiones/s1/entrada'],
      ['post', '/api/sesiones/s1/verificar-nip'], ['put', '/api/sesiones/s1/liberar']
    ];
    for (const [m, ruta] of publicas) {
      const r = await request(app)[m](ruta).send({});
      expect([401, 403], `${m} ${ruta}`).not.toContain(r.status);
    }
  });
});
