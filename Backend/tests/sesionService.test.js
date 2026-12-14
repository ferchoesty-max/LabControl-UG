import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/repositories/sesionRepository.js', () => ({
  sesionRepository: {
    crear: vi.fn(), obtenerPorId: vi.fn(), actualizar: vi.fn(),
    obtenerPorEstado: vi.fn(), obtenerExpiradas: vi.fn()
  }
}));
vi.mock('../src/repositories/mesaRepository.js', () => ({
  mesaRepository: { obtenerPorId: vi.fn(), actualizar: vi.fn() }
}));

import { sesionService } from '../src/services/sesionService.js';
import { sesionRepository as sesiones } from '../src/repositories/sesionRepository.js';
import { mesaRepository as mesas } from '../src/repositories/mesaRepository.js';

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.useRealTimers());

describe('solicitarMesa', () => {
  it('crea la sesión "solicitada" con expiración a 5 min y marca la mesa en_peticion', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
    mesas.obtenerPorId.mockResolvedValue({ estado_actual: 'disponible' });
    sesiones.crear.mockImplementation(async (d) => d);

    const r = await sesionService.solicitarMesa({ mesa_id: 'MESA-01', nombre_alumno: 'Ana' });

    expect(mesas.actualizar).toHaveBeenCalledWith('MESA-01', { estado_actual: 'en_peticion' });
    expect(r).toMatchObject({ mesa_id: 'MESA-01', estado_sesion: 'solicitada', expira_en: '2026-12-14T15:05:00.000Z' });
  });

  it.each(['en_peticion', 'ocupada', 'mantenimiento'])('rechaza si la mesa está %s', async (estado) => {
    mesas.obtenerPorId.mockResolvedValue({ estado_actual: estado });
    await expect(sesionService.solicitarMesa({ mesa_id: 'M' })).rejects.toThrow(/no está disponible/);
    expect(sesiones.crear).not.toHaveBeenCalled();
    expect(mesas.actualizar).not.toHaveBeenCalled();
  });
});

describe('limpiarExpiradas / obtenerSesiones', () => {
  it('expira cada sesión y libera su mesa', async () => {
    sesiones.obtenerExpiradas.mockResolvedValue([{ id: 'a', mesa_id: 'M1' }, { id: 'b', mesa_id: 'M2' }]);
    await sesionService.limpiarExpiradas();
    expect(sesiones.actualizar).toHaveBeenCalledWith('a', { estado_sesion: 'expirada' });
    expect(sesiones.actualizar).toHaveBeenCalledWith('b', { estado_sesion: 'expirada' });
    expect(mesas.actualizar).toHaveBeenCalledWith('M1', { estado_actual: 'disponible' });
    expect(mesas.actualizar).toHaveBeenCalledWith('M2', { estado_actual: 'disponible' });
  });

  it('obtenerSesiones limpia expiradas y luego consulta', async () => {
    sesiones.obtenerExpiradas.mockResolvedValue([]);
    sesiones.obtenerPorEstado.mockResolvedValue({ data: [1], count: 1 });
    const r = await sesionService.obtenerSesiones('activa', 1, 10, 'M1', undefined, undefined);
    expect(sesiones.obtenerExpiradas).toHaveBeenCalled();
    expect(sesiones.obtenerPorEstado).toHaveBeenCalledWith('activa', 1, 10, 'M1', undefined, undefined);
    expect(r.count).toBe(1);
  });
});

describe('transiciones de estado', () => {
  it('aprobarSesion: mesa ocupada y sesión activa', async () => {
    sesiones.obtenerPorId.mockResolvedValue({ id: 's', mesa_id: 'M1' });
    await sesionService.aprobarSesion('s');
    expect(mesas.actualizar).toHaveBeenCalledWith('M1', { estado_actual: 'ocupada' });
    expect(sesiones.actualizar).toHaveBeenCalledWith('s', { estado_sesion: 'activa' });
  });

  it('solicitarLiberacion: activa -> finalizada_alumno con nota', async () => {
    sesiones.obtenerPorId.mockResolvedValue({ estado_sesion: 'activa' });
    await sesionService.solicitarLiberacion('s', 'todo ok');
    expect(sesiones.actualizar).toHaveBeenCalledWith('s', { estado_sesion: 'finalizada_alumno', nota_alumno: 'todo ok' });
  });

  it.each(['solicitada', 'finalizada_alumno', 'cerrada'])('solicitarLiberacion rechaza desde %s', async (estado) => {
    sesiones.obtenerPorId.mockResolvedValue({ estado_sesion: estado });
    await expect(sesionService.solicitarLiberacion('s')).rejects.toThrow(/no está activa/);
    expect(sesiones.actualizar).not.toHaveBeenCalled();
  });

  it('cerrarSesion: finalizada_alumno -> cerrada y libera la mesa', async () => {
    sesiones.obtenerPorId.mockResolvedValue({ estado_sesion: 'finalizada_alumno', mesa_id: 'M1' });
    await sesionService.cerrarSesion('s', { osc1: 'ok', nota_admin: 'n', admin_id: 'adm' });
    expect(mesas.actualizar).toHaveBeenCalledWith('M1', { estado_actual: 'disponible' });
    expect(sesiones.actualizar).toHaveBeenCalledWith('s', expect.objectContaining({
      estado_sesion: 'cerrada', osc1_salida: 'ok', nota_admin: 'n', admin_id: 'adm'
    }));
  });

  it.each(['solicitada', 'activa', 'cerrada'])('cerrarSesion rechaza desde %s sin liberar la mesa', async (estado) => {
    sesiones.obtenerPorId.mockResolvedValue({ estado_sesion: estado, mesa_id: 'M1' });
    await expect(sesionService.cerrarSesion('s', {})).rejects.toThrow(/no está lista/);
    expect(mesas.actualizar).not.toHaveBeenCalled();
  });

  it('registrarEntradaAlumno guarda los datos del formulario con hora de entrada', async () => {
    await sesionService.registrarEntradaAlumno('s', { nombre_profesor: 'P', materia: 'Circuitos', osc1: 'a' });
    expect(sesiones.actualizar).toHaveBeenCalledWith('s', expect.objectContaining({
      nombre_profesor: 'P', materia: 'Circuitos', osc1_entrada: 'a', hora_entrada: expect.any(String)
    }));
  });
});
