import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';
import { hashNip } from '../src/services/nipService.js';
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
    const r = await request(app).post('/api/mesas').set('Authorization', Bearer).send({ id: 'MESA-01', numero_mesa: 1 });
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
    const body = { email: 'a@b.co', password: 'Abcdef123', nombre_completo: 'Ana' };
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
    expect(r.body).toEqual([{ id: 's1', tiene_nip: false }]);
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

  it('PUT /:id/entrada guarda solo el hash, deja la sesión activa y no devuelve el NIP', async () => {
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'activa', nip_hash: null }, error: null });
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'activa', nip_hash: 'aa:bb' }, error: null });
    const r = await request(app).put('/api/sesiones/s1/entrada').send({ nombre_profesor: 'P', materia: 'M', nip: '1234' });
    expect(r.status).toBe(200);
    const upd = llamadas[1].ops.find(([o]) => o === 'update')[1];
    expect(upd).toMatchObject({ estado_sesion: 'activa', nombre_profesor: 'P' });
    expect(upd).not.toHaveProperty('nip');
    expect(upd.nip_hash).toBeTypeOf('string');
    expect(JSON.stringify(r.body)).not.toMatch(/nip_hash|"nip"|aa:bb/);
    expect(r.body.data[0].tiene_nip).toBe(true);
  });

  it('PUT /:id/entrada repetido -> 409', async () => {
    encolar('sesiones_laboratorio', { data: { estado_sesion: 'activa', nip_hash: 'aa:bb' }, error: null });
    const r = await request(app).put('/api/sesiones/s1/entrada').send({ nip: '1234' });
    expect(r.status).toBe(409);
  });

  it('GET /activa/:mesa_id devuelve la sesión activa o null', async () => {
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'activa' }, error: null });
    const r = await request(app).get('/api/sesiones/activa/MESA-01');
    expect(r.status).toBe(200);
    expect(r.body.id).toBe('s1');
  });

  it('ninguna respuesta pública expone el NIP ni su hash', async () => {
    const fila = { id: 's1', estado_sesion: 'activa', mesa_id: 'M1', nip: '1234', nip_hash: 'aa:bb' };
    for (const ruta of ['/api/sesiones/activa/M1', '/api/sesiones/s1']) {
      encolar('sesiones_laboratorio', { data: { ...fila }, error: null });
      const r = await request(app).get(ruta);
      expect(r.status).toBe(200);
      expect(JSON.stringify(r.body)).not.toMatch(/nip_hash|"nip"|1234|aa:bb/);
      expect(r.body.tiene_nip).toBe(true);
    }
  });

  it('GET /api/sesiones (admin) tampoco incluye el hash', async () => {
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: [], error: null });
    encolar('sesiones_laboratorio', { data: [{ id: 's1', nip_hash: 'aa:bb' }], error: null, count: 1 });
    const r = await request(app).get('/api/sesiones').set('Authorization', Bearer);
    expect(JSON.stringify(r.body)).not.toMatch(/nip_hash|aa:bb/);
  });

  it('GET /:id inexistente (error de Supabase) -> 404', async () => {
    encolar('sesiones_laboratorio', { data: null, error: new Error('no rows') });
    expect((await request(app).get('/api/sesiones/zzz')).status).toBe(404);
  });
});

describe('POST /api/sesiones/:id/verificar-nip', () => {
  const sesion = async (id) => ({
    id, estado_sesion: 'activa', nip_hash: await hashNip('4321')
  });

  it('NIP correcto -> 200 { valido: true }', async () => {
    encolar('sesiones_laboratorio', { data: await sesion('v1'), error: null });
    const r = await request(app).post('/api/sesiones/v1/verificar-nip').send({ nip: '4321' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ valido: true });
  });

  it('NIP incorrecto -> 401 con intentos restantes y sin filtrar el hash', async () => {
    encolar('sesiones_laboratorio', { data: await sesion('v2'), error: null });
    const r = await request(app).post('/api/sesiones/v2/verificar-nip').send({ nip: '0000' });
    expect(r.status).toBe(401);
    expect(r.body.intentos_restantes).toBe(4);
    expect(JSON.stringify(r.body)).not.toMatch(/nip_hash|[0-9a-f]{32}/);
  });

  it('5 fallos bloquean temporalmente (429 + Retry-After)', async () => {
    for (let i = 0; i < 5; i++) {
      encolar('sesiones_laboratorio', { data: await sesion('v3'), error: null });
      await request(app).post('/api/sesiones/v3/verificar-nip').send({ nip: '0000' });
    }
    encolar('sesiones_laboratorio', { data: await sesion('v3'), error: null });
    const r = await request(app).post('/api/sesiones/v3/verificar-nip').send({ nip: '4321' });
    expect(r.status).toBe(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('cuerpo sin NIP o con formato inválido -> 400', async () => {
    expect((await request(app).post('/api/sesiones/v4/verificar-nip').send({})).status).toBe(400);
    expect((await request(app).post('/api/sesiones/v4/verificar-nip').send({ nip: 'abcd' })).status).toBe(400);
  });

  it('sesión inexistente -> 404', async () => {
    encolar('sesiones_laboratorio', { data: null, error: new Error('no rows') });
    expect((await request(app).post('/api/sesiones/v5/verificar-nip').send({ nip: '1234' })).status).toBe(404);
  });
});
