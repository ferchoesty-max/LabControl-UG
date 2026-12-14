import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';
import { auth, encolar, llamadas, reiniciar } from './helpers/supabaseFake.js';

beforeEach(reiniciar);
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const Bearer = 'Bearer token';
const comoRol = (rol, id = 'u1') => {
  auth.getUser = async () => ({ data: { user: { id } }, error: null });
  encolar('perfiles_admin', { data: { id, rol }, error: null });
};
const URL_PDF = '/api/sesiones/bitacora.pdf';
const rango = '?desde=2026-08-01&hasta=2026-12-31';
// Binario por supertest: se acumula como Buffer
const pdf = (url) => request(app).get(url).set('Authorization', Bearer)
  .buffer(true).parse((res, cb) => {
    const partes = [];
    res.on('data', (c) => partes.push(c));
    res.on('end', () => cb(null, Buffer.concat(partes)));
  });

const sesion = (i) => ({
  id: `s${i}`, mesa_id: 'MESA-01', nombre_alumno: `Alumno ${i} Ñandú`, materia: 'Electrónica',
  estado_sesion: 'cerrada', hora_entrada: '2026-09-01T15:00:00Z', hora_salida: '2026-09-01T17:00:00Z',
  created_at: '2026-09-01T14:50:00Z'
});

describe('GET /api/sesiones/bitacora.pdf', () => {
  it('401 sin token', async () => {
    expect((await request(app).get(URL_PDF + rango)).status).toBe(401);
  });

  it('403 con JWT válido sin perfil de admin', async () => {
    auth.getUser = async () => ({ data: { user: { id: 'x' } }, error: null });
    encolar('perfiles_admin', { data: null, error: { message: 'no rows' } });
    expect((await request(app).get(URL_PDF + rango).set('Authorization', Bearer)).status).toBe(403);
  });

  it.each([
    ['sin fechas', ''],
    ['fecha con formato inválido', '?desde=01-08-2026&hasta=2026-12-31'],
    ['fecha inexistente', '?desde=2026-02-31&hasta=2026-12-31'],
    ['desde posterior a hasta', '?desde=2026-12-31&hasta=2026-08-01']
  ])('400 %s', async (_, qs) => {
    comoRol('admin');
    const r = await request(app).get(URL_PDF + qs).set('Authorization', Bearer);
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
  });

  it.each(['admin', 'super_admin'])('200 application/pdf con bytes PDF (rol %s)', async (rol) => {
    comoRol(rol);
    encolar('sesiones_laboratorio', { data: [sesion(1)], error: null });
    encolar('perfiles_admin', { data: { nombre_completo: 'Admin', firma_url: null }, error: null });
    const r = await pdf(URL_PDF + rango);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/pdf/);
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="bitacora_2026-08-01_2026-12-31\.pdf"/);
    expect(r.body.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('filtra por rango, mesa y estado en la consulta', async () => {
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: [], error: null });
    encolar('perfiles_admin', { data: null, error: null });
    await pdf(`${URL_PDF}${rango}&mesa_id=MESA-02&estado=cerrada`);
    const ops = llamadas.find((l) => l.tabla === 'sesiones_laboratorio').ops;
    expect(ops).toContainEqual(['gte', 'created_at', '2026-08-01T00:00:00.000Z']);
    expect(ops).toContainEqual(['lte', 'created_at', '2026-12-31T23:59:59.999Z']);
    expect(ops).toContainEqual(['eq', 'mesa_id', 'MESA-02']);
    expect(ops).toContainEqual(['eq', 'estado_sesion', 'cerrada']);
  });

  it('genera un PDF con 120 registros (varias páginas) sin fallar', async () => {
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: Array.from({ length: 120 }, (_, i) => sesion(i + 1)), error: null });
    encolar('perfiles_admin', { data: { nombre_completo: 'Admin', firma_url: null }, error: null });
    const r = await pdf(URL_PDF + rango);
    expect(r.status).toBe(200);
    const paginas = (r.body.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
    expect(paginas).toBe(5); // 120 filas, ~21 por página: sin páginas fantasma del pie
  });

  it('incrusta la firma solo si proviene del origen de Supabase', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://x.supabase.co');
    const fetchFalso = vi.fn(async () => { throw new Error('no debe llamarse'); });
    vi.stubGlobal('fetch', fetchFalso);
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: [sesion(1)], error: null });
    encolar('perfiles_admin', { data: { nombre_completo: 'Admin', firma_url: 'http://169.254.169.254/firma.png' }, error: null });
    const r = await pdf(URL_PDF + rango);
    expect(r.status).toBe(200);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('descarga y usa la firma del origen de Supabase; si falla, igual responde 200', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://x.supabase.co');
    const fetchFalso = vi.fn(async () => { throw new Error('red caída'); });
    vi.stubGlobal('fetch', fetchFalso);
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: [sesion(1)], error: null });
    encolar('perfiles_admin', { data: { nombre_completo: 'Admin', firma_url: 'https://x.supabase.co/storage/v1/object/public/firmas_admin/f.png' }, error: null });
    const r = await pdf(URL_PDF + rango);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(r.status).toBe(200);
  });

  it('500 genérico si falla la base de datos', async () => {
    comoRol('admin');
    encolar('sesiones_laboratorio', { data: null, error: { message: 'boom interno', code: 'XX000' } });
    const r = await request(app).get(URL_PDF + rango).set('Authorization', Bearer);
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toMatch(/boom/);
  });
});
