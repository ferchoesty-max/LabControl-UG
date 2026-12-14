import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.hoisted(() => {
  process.env.CORS_ORIGIN = 'https://front.example, https://otro.example';
});
vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';
import { encolar, reiniciar } from './helpers/supabaseFake.js';

beforeEach(reiniciar);

describe('helmet', () => {
  it('agrega cabeceras de seguridad y oculta X-Powered-By', async () => {
    const r = await request(app).get('/api/health');
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['strict-transport-security']).toBeDefined();
    expect(r.headers['content-security-policy']).toContain("default-src 'self'");
  });
});

describe('CORS restringido por CORS_ORIGIN', () => {
  it.each(['https://front.example', 'https://otro.example'])('permite %s', async (origen) => {
    const r = await request(app).get('/api/health').set('Origin', origen);
    expect(r.headers['access-control-allow-origin']).toBe(origen);
  });

  it('no concede CORS a un origen no listado', async () => {
    const r = await request(app).get('/api/health').set('Origin', 'https://malo.example');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('el preflight de un origen no listado no recibe cabeceras CORS', async () => {
    const r = await request(app).options('/api/mesas').set('Origin', 'https://malo.example')
      .set('Access-Control-Request-Method', 'PUT');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('límite de tamaño del body', () => {
  it('413 si el JSON supera el límite', async () => {
    const r = await request(app).post('/api/sesiones/solicitar')
      .send({ mesa_id: 'MESA-01', nombre_alumno: 'x'.repeat(200 * 1024) });
    expect(r.status).toBe(413);
    expect(r.body.error).toBeTypeOf('string');
  });

  it('JSON mal formado -> 400 sin stack', async () => {
    const r = await request(app).post('/api/sesiones/solicitar')
      .set('Content-Type', 'application/json').send('{"mesa_id": ');
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).not.toMatch(/at .*\.js|node_modules|SyntaxError/);
  });
});

describe('errores sin filtrar detalles internos', () => {
  const errorPostgrest = Object.assign(new Error('duplicate key value violates unique constraint "mesas_pkey"'), {
    code: '23505', details: 'Key (id)=(MESA-01) already exists.', hint: null
  });

  it('un error de Supabase no llega al cliente (500 genérico)', async () => {
    encolar('mesas', { data: null, error: errorPostgrest });
    const r = await request(app).get('/api/mesas');
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toMatch(/duplicate|mesas_pkey|23505|Key \(id\)/);
  });

  it('un error de Supabase en un 400 tampoco se filtra', async () => {
    encolar('mesas', { data: null, error: errorPostgrest });
    const r = await request(app).get('/api/mesas/MESA-01');
    expect(JSON.stringify(r.body)).not.toMatch(/duplicate|mesas_pkey|23505/);
  });

  it('ruta /api desconocida -> 404 JSON', async () => {
    const r = await request(app).get('/api/no-existe');
    expect(r.status).toBe(404);
    expect(r.body.error).toBeTypeOf('string');
  });

  it('una excepción no controlada responde 500 genérico sin stack', async () => {
    const { default: express } = await import('express');
    const { manejadorErrores } = await import('../src/middlewares/errorHandler.js');
    const mini = express();
    mini.get('/boom', () => { throw new Error('secreto interno /srv/app.js'); });
    mini.use(manejadorErrores);
    const r = await request(mini).get('/boom');
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toMatch(/secreto|\/srv|stack/);
  });
});
