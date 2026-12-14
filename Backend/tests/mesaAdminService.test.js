import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());
vi.mock('../src/repositories/mesaRepository.js', () => ({
  mesaRepository: { obtenerTodas: vi.fn(), obtenerPorId: vi.fn(), crear: vi.fn(), actualizar: vi.fn() }
}));
vi.mock('../src/repositories/adminRepository.js', () => ({
  adminRepository: { obtenerTodos: vi.fn(), crear: vi.fn(), actualizar: vi.fn(), eliminar: vi.fn() }
}));

import { mesaService } from '../src/services/mesaService.js';
import { adminService } from '../src/services/adminService.js';
import { mesaRepository as mesas } from '../src/repositories/mesaRepository.js';
import { adminRepository as admins } from '../src/repositories/adminRepository.js';
import { admin as supabaseAdmin } from './helpers/supabaseFake.js';

beforeEach(() => vi.resetAllMocks());

describe('mesaService', () => {
  it('obtenerMesa exige ID y que exista', async () => {
    await expect(mesaService.obtenerMesa('')).rejects.toThrow(/obligatorio/);
    mesas.obtenerPorId.mockResolvedValue(null);
    await expect(mesaService.obtenerMesa('X')).rejects.toThrow(/No se encontró/);
  });

  it('agregarMesa exige id y numero_mesa', async () => {
    await expect(mesaService.agregarMesa({ id: 'M1' })).rejects.toThrow(/obligatorios/);
  });

  it('agregarMesa asigna el kit por defecto, pero respeta uno propio', async () => {
    mesas.crear.mockImplementation(async (d) => d);
    const a = await mesaService.agregarMesa({ id: 'M1', numero_mesa: 1 });
    expect(a.kit_accesorios.desarmadores.cantidad_ideal).toBe(2);
    const b = await mesaService.agregarMesa({ id: 'M2', numero_mesa: 2, kit_accesorios: { x: 1 } });
    expect(b.kit_accesorios).toEqual({ x: 1 });
  });

  it('editarMesa falla si la mesa no existe', async () => {
    mesas.obtenerPorId.mockResolvedValue(null);
    await expect(mesaService.editarMesa('M1', {})).rejects.toThrow(/no existe/);
    expect(mesas.actualizar).not.toHaveBeenCalled();
  });
});

describe('adminService', () => {
  it('registrarAdmin valida campos obligatorios', async () => {
    await expect(adminService.registrarAdmin({ email: 'a@b.c' })).rejects.toThrow(/obligatorios/);
  });

  it('registrarAdmin crea el usuario Auth y el perfil con rol por defecto "admin"', async () => {
    admins.crear.mockImplementation(async (d) => d);
    const r = await adminService.registrarAdmin({ email: 'a@b.c', password: 'x', nombre_completo: 'Ana' });
    expect(r).toEqual({ id: 'u-nuevo', nombre_completo: 'Ana', rol: 'admin' });
  });

  it('registrarAdmin no crea perfil si falla Auth', async () => {
    const spy = vi.spyOn(supabaseAdmin.auth.admin, 'createUser')
      .mockResolvedValue({ data: null, error: { message: 'duplicado' } });
    await expect(adminService.registrarAdmin({ email: 'a', password: 'b', nombre_completo: 'c' }))
      .rejects.toThrow(/duplicado/);
    expect(admins.crear).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('eliminarAdmin borra perfil y usuario Auth', async () => {
    const spy = vi.spyOn(supabaseAdmin.auth.admin, 'deleteUser').mockResolvedValue({ error: null });
    expect(await adminService.eliminarAdmin('u1')).toBe(true);
    expect(admins.eliminar).toHaveBeenCalledWith('u1');
    expect(spy).toHaveBeenCalledWith('u1');
    spy.mockRestore();
  });

  it('editar/eliminar exigen ID', async () => {
    await expect(adminService.editarAdmin('', {})).rejects.toThrow(/ID/);
    await expect(adminService.eliminarAdmin('')).rejects.toThrow(/ID/);
  });
});
