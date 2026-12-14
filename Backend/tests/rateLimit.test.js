import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

vi.hoisted(() => {
  process.env.RATE_LIMIT_MAX = '5';
  process.env.RATE_LIMIT_ESCRITURA_MAX = '2';
});
vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';

describe('rate limit', () => {
  it('limitador general: responde 429 al exceder RATE_LIMIT_MAX en /api', async () => {
    const estados = [];
    for (let i = 0; i < 7; i++) estados.push((await request(app).get('/api/mesas')).status);
    expect(estados.slice(0, 5)).not.toContain(429);
    expect(estados.slice(5)).toEqual([429, 429]);
  });

  it('/api/health no cuenta para el límite', async () => {
    for (let i = 0; i < 10; i++) expect((await request(app).get('/api/health')).status).toBe(200);
  });

  it('el 429 es JSON y trae Retry-After', async () => {
    const r = await request(app).get('/api/mesas');
    expect(r.status).toBe(429);
    expect(r.body.error).toBeTypeOf('string');
    expect(r.headers['retry-after']).toBeDefined();
  });
});
