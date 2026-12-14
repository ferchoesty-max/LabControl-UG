import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

vi.hoisted(() => {
  process.env.RATE_LIMIT_MAX = '1000';
  process.env.RATE_LIMIT_ESCRITURA_MAX = '2';
});
vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';

describe('rate limit de escrituras públicas', () => {
  it.each([
    ['post', '/api/sesiones/solicitar', { mesa_id: 'MESA-01', nombre_alumno: 'Ana' }],
    ['put', '/api/sesiones/s1/entrada', { nip: '1234' }],
    ['post', '/api/sesiones/s1/verificar-nip', { nip: '1234' }],
    ['put', '/api/sesiones/s1/liberar', {}]
  ])('%s %s: la tercera petición del minuto -> 429', async (metodo, ruta, body) => {
    const s = [];
    for (let i = 0; i < 3; i++) s.push((await request(app)[metodo](ruta).send(body)).status);
    expect(s.slice(0, 2)).not.toContain(429);
    expect(s[2]).toBe(429);
  });
});
