import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import { verificarAdmin, verificarSuperAdmin } from '../src/middlewares/authMiddleware.js';
import { auth, encolar, reiniciar } from './helpers/supabaseFake.js';

const crearRes = () => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  return res;
};
const correr = async (headers = {}) => {
  const req = { headers };
  const res = crearRes();
  const next = vi.fn();
  await verificarAdmin(req, res, next);
  return { req, res, next };
};

beforeEach(reiniciar);

describe('verificarAdmin', () => {
  it('401 sin cabecera Authorization', async () => {
    const { res, next } = await correr();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('401 con token inválido', async () => {
    const { res, next } = await correr({ authorization: 'Bearer malo' });
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('403 si el usuario no tiene perfil de admin', async () => {
    auth.getUser = async () => ({ data: { user: { id: 'u1' } }, error: null });
    encolar('perfiles_admin', { data: null, error: { message: 'no rows' } });
    const { res, next } = await correr({ authorization: 'Bearer ok' });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('403 si el rol no es admin ni super_admin', async () => {
    auth.getUser = async () => ({ data: { user: { id: 'u1' } }, error: null });
    encolar('perfiles_admin', { data: { rol: 'alumno' }, error: null });
    const { res, next } = await correr({ authorization: 'Bearer ok' });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['admin', 'super_admin'])('deja pasar y fija req.admin para rol %s', async (rol) => {
    auth.getUser = async () => ({ data: { user: { id: 'u1' } }, error: null });
    encolar('perfiles_admin', { data: { id: 'u1', rol }, error: null });
    const { req, next } = await correr({ authorization: 'Bearer ok' });
    expect(next).toHaveBeenCalled();
    expect(req.admin).toEqual({ id: 'u1', rol });
  });

  it('500 si algo lanza una excepción', async () => {
    auth.getUser = async () => { throw new Error('boom'); };
    const { res, next } = await correr({ authorization: 'Bearer ok' });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('verificarSuperAdmin', () => {
  it('403 para admin normal o sin req.admin', () => {
    for (const req of [{}, { admin: { rol: 'admin' } }]) {
      const res = crearRes();
      const next = vi.fn();
      verificarSuperAdmin(req, res, next);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it('deja pasar a super_admin', () => {
    const next = vi.fn();
    verificarSuperAdmin({ admin: { rol: 'super_admin' } }, crearRes(), next);
    expect(next).toHaveBeenCalled();
  });
});
