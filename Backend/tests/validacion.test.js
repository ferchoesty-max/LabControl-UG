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
const payloadDe = (tabla, op = 'update') =>
  llamadas.filter((l) => l.tabla === tabla).flatMap((l) => l.ops).find(([o]) => o === op)?.[1];
const huboConsultaA = (tabla) => llamadas.some((l) => l.tabla === tabla);

describe('400 por entrada inválida (no toca la base de datos)', () => {
  // [método, ruta, rol requerido, body inválido]
  const casos = [
    ['post', '/api/sesiones/solicitar', null, {}],
    ['post', '/api/sesiones/solicitar', null, { mesa_id: 'MESA-01', nombre_alumno: '' }],
    ['post', '/api/sesiones/solicitar', null, { mesa_id: 'MESA-01', nombre_alumno: 'x'.repeat(500) }],
    ['post', '/api/sesiones/solicitar', null, { mesa_id: { $ne: 1 }, nombre_alumno: 'Ana' }],
    ['put', '/api/sesiones/s1/entrada', null, { nip: '12' }],
    ['put', '/api/sesiones/s1/entrada', null, { nip: '1234', osc1: 'si' }],
    ['post', '/api/sesiones/s1/verificar-nip', null, { nip: 1234 }],
    ['put', '/api/sesiones/s1/liberar', null, { nota_alumno: 'x'.repeat(5000) }],
    ['put', '/api/sesiones/s1/finalizar', 'admin', { nota_admin: 5 }],
    ['put', '/api/sesiones/s1/finalizar', 'admin', { osc1: 'maybe' }],
    ['post', '/api/mesas', 'admin', { id: 'M1', numero_mesa: 1 }],
    ['post', '/api/mesas', 'admin', { id: 'MESA-01', numero_mesa: 'uno' }],
    ['post', '/api/mesas', 'admin', { id: 'MESA-01', numero_mesa: 1, osciloscopio_id: 'no-uuid' }],
    ['put', '/api/mesas/MESA-01', 'admin', { numero_mesa: -3 }],
    ['put', '/api/mesas/MESA-01', 'admin', { kit_accesorios: 'texto' }],
    ['post', '/api/modelos', 'super_admin', { nombre_modelo: 'M', tipo_equipo: 'laser' }],
    ['post', '/api/modelos', 'super_admin', { tipo_equipo: 'fuente' }],
    ['put', '/api/modelos/m1', 'super_admin', { tipo_equipo: 'laser' }],
    ['post', '/api/admins', 'super_admin', { email: 'no-es-correo', password: 'Abcdef123', nombre_completo: 'Ana' }],
    ['post', '/api/admins', 'super_admin', { email: 'a@b.co', password: 'corta', nombre_completo: 'Ana' }],
    ['post', '/api/admins', 'super_admin', { email: 'a@b.co', password: 'Abcdef123', nombre_completo: 'Ana', rol: 'root' }],
    ['put', '/api/admins/u1', 'super_admin', { rol: 'root' }]
  ];
  it.each(casos)('%s %s (%s) %j -> 400', async (metodo, ruta, rol, body) => {
    if (rol) comoRol(rol);
    const r = await request(app)[metodo](ruta).set('Authorization', rol ? Bearer : '').send(body);
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTypeOf('string');
    expect(huboConsultaA('mesas')).toBe(false);
    expect(huboConsultaA('modelos_equipo')).toBe(false);
    expect(huboConsultaA('sesiones_laboratorio')).toBe(false);
  });

  it.each([
    '/api/sesiones/bad id!', '/api/sesiones/' + 'a'.repeat(200), '/api/sesiones/activa/..%2Fx'
  ])('GET %s con parámetro inválido -> 400', async (ruta) => {
    expect((await request(app).get(ruta)).status).toBe(400);
  });

  it('GET /api/sesiones con query inválida -> 400', async () => {
    for (const q of ['estado=hackeado', 'page=0', 'page=abc', 'limit=100000', 'fecha=ayer']) {
      comoRol('admin');
      const r = await request(app).get(`/api/sesiones?${q}`).set('Authorization', Bearer);
      expect(r.status, q).toBe(400);
    }
  });

  it('DELETE /api/modelos/:id con id inválido -> 400', async () => {
    comoRol('super_admin');
    expect((await request(app).delete('/api/modelos/a b').set('Authorization', Bearer)).status).toBe(400);
  });
});

describe('campos extra ignorados (sin asignación masiva)', () => {
  it('solicitar solo pasa mesa_id y nombre_alumno', async () => {
    encolar('mesas', { data: { estado_actual: 'disponible' }, error: null });
    encolar('sesiones_laboratorio', { data: { id: 's1' }, error: null });
    const r = await request(app).post('/api/sesiones/solicitar')
      .send({ mesa_id: 'MESA-01', nombre_alumno: 'Ana', estado_sesion: 'cerrada', admin_id: 'x', nip_hash: 'aa:bb' });
    expect(r.status).toBe(201);
    const ins = payloadDe('sesiones_laboratorio', 'insert')[0];
    expect(Object.keys(ins).sort()).toEqual(['estado_sesion', 'expira_en', 'mesa_id', 'nombre_alumno']);
    expect(ins.estado_sesion).toBe('solicitada');
  });

  it('entrada ignora campos como estado_sesion, nip_hash y admin_id', async () => {
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'activa', nip_hash: null }, error: null });
    encolar('sesiones_laboratorio', { data: { id: 's1', estado_sesion: 'activa' }, error: null });
    const r = await request(app).put('/api/sesiones/s1/entrada')
      .send({ nip: '1234', estado_sesion: 'cerrada', nip_hash: 'mio', admin_id: 'x', hora_salida: 'x' });
    expect(r.status).toBe(200);
    const upd = payloadDe('sesiones_laboratorio');
    expect(upd.nip_hash).not.toBe('mio');
    expect(upd.estado_sesion).toBe('activa');
    expect(upd).not.toHaveProperty('admin_id');
    expect(upd).not.toHaveProperty('hora_salida');
  });

  it('finalizar ignora estado_sesion, hora_salida y mesa_id del body', async () => {
    comoRol('admin', 'adm1');
    encolar('sesiones_laboratorio', { data: [{ id: 's1', mesa_id: 'M1' }], error: null });
    const r = await request(app).put('/api/sesiones/s1/finalizar').set('Authorization', Bearer)
      .send({ osc1: false, nota_admin: 'n', estado_sesion: 'activa', hora_salida: 'x', mesa_id: 'M9', nip_hash: 'x' });
    expect(r.status).toBe(200);
    const upd = payloadDe('sesiones_laboratorio');
    expect(upd).toMatchObject({ estado_sesion: 'cerrada', osc1_salida: false, nota_admin: 'n', admin_id: 'adm1' });
    expect(upd.hora_salida).not.toBe('x');
    expect(upd).not.toHaveProperty('mesa_id');
    expect(upd).not.toHaveProperty('nip_hash');
  });

  it('modelos: POST y PUT solo pasan columnas permitidas', async () => {
    comoRol('super_admin');
    encolar('modelos_equipo', { data: { id: 'm1' }, error: null });
    await request(app).post('/api/modelos').set('Authorization', Bearer)
      .send({ nombre_modelo: 'M', tipo_equipo: 'fuente', id: 'forzado', created_at: 'x' });
    expect(payloadDe('modelos_equipo', 'insert')[0]).toEqual({ nombre_modelo: 'M', tipo_equipo: 'fuente' });

    reiniciar();
    comoRol('super_admin');
    encolar('modelos_equipo', { data: { id: 'm1' }, error: null });
    await request(app).put('/api/modelos/m1').set('Authorization', Bearer).send({ marca: 'X', id: 'otro' });
    expect(payloadDe('modelos_equipo')).toEqual({ marca: 'X' });
  });

  it('crear admin: el perfil solo recibe id, nombre_completo y rol', async () => {
    comoRol('super_admin');
    encolar('perfiles_admin', { data: { id: 'u-nuevo' }, error: null });
    const r = await request(app).post('/api/admins').set('Authorization', Bearer)
      .send({ email: 'a@b.co', password: 'Abcdef123', nombre_completo: 'Ana', firma_url: 'x', created_at: 'x' });
    expect(r.status).toBe(201);
    expect(payloadDe('perfiles_admin', 'insert')[0]).toEqual({ id: 'u-nuevo', nombre_completo: 'Ana', rol: 'admin' });
  });

  it('el listado ignora query desconocida y acota page/limit', async () => {
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: [], error: null });
    encolar('sesiones_laboratorio', { data: [], error: null, count: 0 });
    const r = await request(app).get('/api/sesiones?page=1&limit=10&foo=bar').set('Authorization', Bearer);
    expect(r.status).toBe(200);
  });
});
