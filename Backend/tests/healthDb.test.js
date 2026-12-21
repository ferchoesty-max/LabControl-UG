import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';
import { encolar, llamadas, reiniciar, client } from './helpers/supabaseFake.js';

beforeEach(reiniciar);

describe('GET /api/health/db', () => {
  it('responde 200 con {"status":"ok","db":"ok"} cuando Supabase responde y queda fuera del rate limit general', async () => {
    encolar('mesas', { count: 6, data: null, error: null });
    const r = await request(app).get('/api/health/db');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: 'ok', db: 'ok' });
    expect(r.headers['ratelimit']).toBeUndefined();
    expect(llamadas.some((l) => l.tabla === 'mesas')).toBe(true);
  });

  it('responde 503 generico si Supabase devuelve error sin filtrar detalles', async () => {
    encolar('mesas', { count: null, data: null, error: { message: 'connection refused host=db.internal', code: '08006' } });
    const r = await request(app).get('/api/health/db');
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ status: 'error', db: 'unavailable' });
    expect(JSON.stringify(r.body)).not.toMatch(/connection|internal|08006/);
  });

  it('responde 503 generico si Supabase lanza excepcion', async () => {
    const spy = vi.spyOn(client, 'from').mockImplementationOnce(() => {
      throw new Error('timeout interno');
    });
    const r = await request(app).get('/api/health/db');
    spy.mockRestore();
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ status: 'error', db: 'unavailable' });
  });
});
