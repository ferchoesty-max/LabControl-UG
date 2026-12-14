import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import {
  obtenerCorteBloqueClase,
  obtenerConfigTimerMesa,
  iniciarLimpiezaAutomatica
} from '../src/services/cronService.js';
import { encolar, llamadas, reiniciar } from './helpers/supabaseFake.js';

// America/Mexico_City es UTC-6 todo el año desde 2022 (sin horario de verano)
const mx = (hhmm, fecha = '2026-12-14') => new Date(`${fecha}T${hhmm}:00-06:00`);

describe('obtenerCorteBloqueClase', () => {
  it('corta a las 09:45 para un inicio a las 08:10 (15 min antes)', () => {
    expect(obtenerCorteBloqueClase(mx('08:10'), 15)).toEqual(mx('09:45'));
  });

  it('corta a las 09:50 con 10 min antes', () => {
    expect(obtenerCorteBloqueClase(mx('08:10'), 10)).toEqual(mx('09:50'));
  });

  it('un inicio en la hora impar pertenece al bloque que empezó en la par', () => {
    expect(obtenerCorteBloqueClase(mx('09:30'), 15)).toEqual(mx('09:45'));
  });

  it('el inicio de un bloque nuevo (10:00) corta a las 11:45', () => {
    expect(obtenerCorteBloqueClase(mx('10:00'), 15)).toEqual(mx('11:45'));
  });

  it('el último bloque (16:00-18:00) corta a las 17:45', () => {
    expect(obtenerCorteBloqueClase(mx('16:30'), 15)).toEqual(mx('17:45'));
  });

  it('devuelve null fuera de 08:00-18:00 hora de México', () => {
    expect(obtenerCorteBloqueClase(mx('07:59'))).toBeNull();
    expect(obtenerCorteBloqueClase(mx('18:00'))).toBeNull();
    expect(obtenerCorteBloqueClase(mx('22:00'))).toBeNull();
  });

  it('usa la zona horaria de México y no la del servidor (UTC)', () => {
    // 14:10Z = 08:10 en CDMX
    expect(obtenerCorteBloqueClase('2026-12-14T14:10:00Z')).toEqual(mx('09:45'));
  });

  it('valores distintos de 10 caen a 15 minutos', () => {
    expect(obtenerCorteBloqueClase(mx('08:10'), 7)).toEqual(mx('09:45'));
  });
});

describe('obtenerConfigTimerMesa', () => {
  it('sin kit usa timer activo y 15 min', () => {
    expect(obtenerConfigTimerMesa(null)).toEqual({ usarTimer: true, minutosAntes: 15 });
  });

  it('lee un objeto', () => {
    expect(obtenerConfigTimerMesa({ _usar_timer: false, _minutos_antes: 10 }))
      .toEqual({ usarTimer: false, minutosAntes: 10 });
  });

  it('lee JSON en texto, incluso doblemente serializado', () => {
    const o = JSON.stringify({ _minutos_antes: 10 });
    expect(obtenerConfigTimerMesa(o).minutosAntes).toBe(10);
    expect(obtenerConfigTimerMesa(JSON.stringify(o)).minutosAntes).toBe(10);
  });

  it('texto inválido devuelve valores por defecto', () => {
    expect(obtenerConfigTimerMesa('no-json')).toEqual({ usarTimer: true, minutosAntes: 15 });
  });
});

describe('iniciarLimpiezaAutomatica', () => {
  beforeEach(() => {
    reiniciar();
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const opsDe = (tabla, op) =>
    llamadas.filter((l) => l.tabla === tabla && l.ops.some(([o]) => o === op));

  it('cancela peticiones expiradas y libera la mesa', async () => {
    vi.setSystemTime(mx('09:00'));
    encolar('sesiones_laboratorio', { data: [{ id: 's1', mesa_id: 'MESA-01' }], error: null });
    iniciarLimpiezaAutomatica();
    await vi.advanceTimersByTimeAsync(15000);

    const upd = opsDe('sesiones_laboratorio', 'update')[0];
    expect(upd.ops).toContainEqual(['update', { estado_sesion: 'cancelada' }]);
    expect(opsDe('mesas', 'update')[0].ops)
      .toContainEqual(['update', { estado_actual: 'disponible' }]);
  });

  it('pasa a revisión una sesión activa que ya pasó el corte', async () => {
    vi.setSystemTime(mx('09:46'));
    encolar('sesiones_laboratorio', { data: [], error: null });
    encolar('sesiones_laboratorio', {
      data: [{ id: 's2', mesa_id: 'MESA-02', created_at: mx('08:10').toISOString(), hora_entrada: mx('08:10').toISOString() }],
      error: null
    });
    encolar('mesas', { data: [{ id: 'MESA-02', kit_accesorios: null }], error: null });
    iniciarLimpiezaAutomatica();
    await vi.advanceTimersByTimeAsync(15000);

    const upds = opsDe('sesiones_laboratorio', 'update');
    expect(upds).toHaveLength(1);
    expect(upds[0].ops).toContainEqual(['update', { estado_sesion: 'finalizada_alumno' }]);
  });

  it('no toca una sesión activa antes del corte', async () => {
    vi.setSystemTime(mx('09:40'));
    encolar('sesiones_laboratorio', { data: [], error: null });
    encolar('sesiones_laboratorio', {
      data: [{ id: 's3', mesa_id: 'MESA-03', created_at: mx('08:10').toISOString(), hora_entrada: mx('08:10').toISOString() }],
      error: null
    });
    encolar('mesas', { data: [{ id: 'MESA-03', kit_accesorios: null }], error: null });
    iniciarLimpiezaAutomatica();
    await vi.advanceTimersByTimeAsync(15000);

    expect(opsDe('sesiones_laboratorio', 'update')).toHaveLength(0);
  });

  it('respeta mesas con timer desactivado', async () => {
    vi.setSystemTime(mx('09:50'));
    encolar('sesiones_laboratorio', { data: [], error: null });
    encolar('sesiones_laboratorio', {
      data: [{ id: 's4', mesa_id: 'MESA-04', created_at: mx('08:10').toISOString(), hora_entrada: mx('08:10').toISOString() }],
      error: null
    });
    encolar('mesas', { data: [{ id: 'MESA-04', kit_accesorios: { _usar_timer: false } }], error: null });
    iniciarLimpiezaAutomatica();
    await vi.advanceTimersByTimeAsync(15000);

    expect(opsDe('sesiones_laboratorio', 'update')).toHaveLength(0);
  });

  it('un error de Supabase se registra sin tumbar el proceso', async () => {
    encolar('sesiones_laboratorio', { data: null, error: new Error('caída') });
    iniciarLimpiezaAutomatica();
    await vi.advanceTimersByTimeAsync(15000);
    expect(console.error).toHaveBeenCalled();
  });
});
