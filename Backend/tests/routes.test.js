import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';
import { auth, encolar, llamadas, reiniciar } from './helpers/supabaseFake.js';

beforeEach(reiniciar);

const comoRol = (rol) => {
  auth.getUser = async () => ({ data: { user: { id: 'u1' } }, error: null });
  encolar('perfiles_admin', { data: { rol }, error: null });
};
const Bearer = 'Bearer token';

describe('app', () => {
  it('GET /api/health responde ok sin levantar servidor', async () => {
    const r = await request(app).get('/api/health');
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('ok');
  });
});

describe('mesas', () => {
  it('GET /api/mesas es público', async () => {
    encolar('mesas', { data: [{ id: 'MESA-01' }], error: null });
    const r = await request(app).get('/api/mesas');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ id: 'MESA-01' }]);
  });

  it('GET /api/mesas/:id inexistente devuelve 404', async () => {
    encolar('mesas', { data: null, error: null });
    const r = await request(app).get('/api/mesas/NOPE');
    expect(r.status).toBe(404);
  });

  it('POST /api/mesas sin token -> 401', async () => {
    const r = await request(app).post('/api/mesas').send({ id: 'M1', numero_mesa: 1 });
    expect(r.status).toBe(401);
  });

  it('POST /api/mesas con admin crea la mesa (201)', async () => {
    comoRol('admin');
    encolar('mesas', { data: { id: 'M1', numero_mesa: 1 }, error: null });
    const r = await request(app).post('/api/mesas').set('Authorization', Bearer).send({ id: 'M1', numero_mesa: 1 });
    expect(r.status).toBe(201);
    expect(r.body.data.id).toBe('M1');
  });

  it('POST /api/mesas sin campos obligatorios -> 400', async () => {
    comoRol('admin');
    const r = await request(app).post('/api/mesas').set('Authorization', Bearer).send({});
    expect(r.status).toBe(400);
  });

  it('PUT /api/mesas/:id sin token -> 401, con admin -> 200', async () => {
    expect((await request(app).put('/api/mesas/M1').send({})).status).toBe(401);
    comoRol('admin');
    encolar('mesas', { data: [{ id: 'M1' }], error: null });
    const r = await request(app).put('/api/mesas/M1').set('Authorization', Bearer).send({ estado_actual: 'mantenimiento' });
    expect(r.status).toBe(200);
  });
});

describe('admins', () => {
  it('POST /api/admins: sin token 401, admin 403, super_admin 201', async () => {
    const body = { email: 'a@b.c', password: 'x', nombre_completo: 'Ana' };
    expect((await request(app).post('/api/admins').send(body)).status).toBe(401);

    comoRol('admin');
    expect((await request(app).post('/api/admins').set('Authorization', Bearer).send(body)).status).toBe(403);

    comoRol('super_admin');
    encolar('perfiles_admin', { data: { id: 'u-nuevo' }, error: null });
    const r = await request(app).post('/api/admins').set('Authorization', Bearer).send(body);
    expect(r.status).toBe(201);
  });

  it('DELETE /api/admins/:id requiere super_admin', async () => {
    comoRol('admin');
    expect((await request(app).delete('/api/admins/u9').set('Authorization', Bearer)).status).toBe(403);
    comoRol('super_admin');
    expect((await request(app).delete('/api/admins/u9').set('Authorization', Bearer)).status).toBe(200);
  });

  it('PUT /api/admins/:id requiere super_admin', async () => {
    comoRol('admin');
    expect((await request(app).put('/api/admins/u9').set('Authorization', Bearer).send({})).status).toBe(403);
  });
});

describe('sesiones', () => {
  it('POST /api/sesiones/solicitar crea la petición (201)', async () => {
    encolar('mesas', { data: { estado_actual: 'disponible' }, error: null }); // obtenerPorId
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'solicitada' }, error: null });
    const r = await request(app).post('/api/sesiones/solicitar').send({ mesa_id: 'MESA-01', nombre_alumno: 'Ana' });
    expect(r.status).toBe(201);
    expect(r.body.data.estado_sesion).toBe('solicitada');
  });

  it('POST /api/sesiones/solicitar con mesa ocupada -> 400', async () => {
    encolar('mesas', { data: { estado_actual: 'ocupada' }, error: null });
    const r = await request(app).post('/api/sesiones/solicitar').send({ mesa_id: 'MESA-01' });
    expect(r.status).toBe(400);
  });

  it('GET /api/sesiones requiere admin', async () => {
    expect((await request(app).get('/api/sesiones')).status).toBe(401);
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: [], error: null }); // limpiarExpiradas
    encolar('sesiones_laboratorio', { data: [{ id: 's1' }], error: null, count: 1 });
    const r = await request(app).get('/api/sesiones').set('Authorization', Bearer);
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ id: 's1' }]);
  });

  it('PUT /:id/aprobar requiere admin y activa la sesión', async () => {
    expect((await request(app).put('/api/sesiones/s1/aprobar')).status).toBe(401);
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: { id: 's1', mesa_id: 'M1' }, error: null });
    encolar('mesas', { data: null, error: null });
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'activa' }, error: null });
    const r = await request(app).put('/api/sesiones/s1/aprobar').set('Authorization', Bearer);
    expect(r.status).toBe(200);
    expect(r.body.data.estado_sesion).toBe('activa');
  });

  it('PUT /:id/liberar de una sesión no activa -> 400', async () => {
    encolar('sesiones_laboratorio', { data: { estado_sesion: 'solicitada' }, error: null });
    const r = await request(app).put('/api/sesiones/s1/liberar').send({});
    expect(r.status).toBe(400);
  });

  it('PUT /:id/finalizar requiere admin; cierra y libera la mesa', async () => {
    expect((await request(app).put('/api/sesiones/s1/finalizar')).status).toBe(401);
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: [{ id: 's1', mesa_id: 'M1' }], error: null });
    const r = await request(app).put('/api/sesiones/s1/finalizar').set('Authorization', Bearer).send({ nota_admin: 'ok' });
    expect(r.status).toBe(200);
    const mesa = llamadas.find((l) => l.tabla === 'mesas');
    expect(mesa.ops).toContainEqual(['update', { estado_actual: 'disponible' }]);
  });

  it('PUT /:id/entrada registra la entrada y deja la sesión activa', async () => {
    encolar('sesiones_laboratorio', { data: [{ id: 's1' }], error: null });
    const r = await request(app).put('/api/sesiones/s1/entrada').send({ nombre_profesor: 'P', materia: 'M' });
    expect(r.status).toBe(200);
    const upd = llamadas[0].ops.find(([o]) => o === 'update')[1];
    expect(upd).toMatchObject({ estado_sesion: 'activa', nombre_profesor: 'P' });
  });

  it('GET /activa/:mesa_id devuelve la sesión activa o null', async () => {
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'activa' }, error: null });
    const r = await request(app).get('/api/sesiones/activa/MESA-01');
    expect(r.status).toBe(200);
    expect(r.body.id).toBe('s1');
  });

  it('GET /:id inexistente (error de Supabase) -> 404', async () => {
    encolar('sesiones_laboratorio', { data: null, error: new Error('no rows') });
    expect((await request(app).get('/api/sesiones/zzz')).status).toBe(404);
  });
});
