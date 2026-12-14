import { describe, it, expect, vi, beforeEach } from 'vitest';

const createClient = vi.fn(() => ({ marca: 'cliente' }));
vi.mock('@supabase/supabase-js', () => ({ createClient }));
vi.mock('dotenv', () => ({ default: { config: () => {} } }));

beforeEach(() => {
  vi.resetModules();
  createClient.mockClear();
  process.env.SUPABASE_URL = 'https://x.supabase.co';
  process.env.SUPABASE_SERVICE_KEY = 'service-key';
  process.env.SUPABASE_ANON_KEY = 'anon-key';
});

describe('config/supabase', () => {
  it('el backend usa solo la clave service_role, nunca la anon', async () => {
    await import('../src/config/supabase.js');
    expect(createClient).toHaveBeenCalled();
    for (const [, key] of createClient.mock.calls) expect(key).toBe('service-key');
  });

  it('no deja una sesión persistente ni refresca tokens en el servidor', async () => {
    await import('../src/config/supabase.js');
    expect(createClient.mock.calls[0][2]).toMatchObject({ auth: { persistSession: false, autoRefreshToken: false } });
  });
});
