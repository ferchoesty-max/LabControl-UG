import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  hashNip, comparaNip, ocultarNip, crearLimitadorNip
} from '../src/services/nipService.js';

describe('hashNip / comparaNip', () => {
  it('no guarda el NIP en claro y usa sal distinta cada vez', async () => {
    const a = await hashNip('1234');
    const b = await hashNip('1234');
    expect(a).not.toContain('1234');
    expect(a).not.toBe(b);
  });

  it('acepta el NIP correcto y rechaza el incorrecto', async () => {
    const h = await hashNip('4821');
    expect(await comparaNip('4821', h)).toBe(true);
    expect(await comparaNip('4822', h)).toBe(false);
  });

  it('un hash ausente o mal formado nunca valida', async () => {
    expect(await comparaNip('1234', null)).toBe(false);
    expect(await comparaNip('1234', 'basura')).toBe(false);
    expect(await comparaNip(undefined, await hashNip('1234'))).toBe(false);
  });
});

describe('ocultarNip', () => {
  it('quita nip y nip_hash y expone tiene_nip', () => {
    const s = ocultarNip({ id: 1, nip: '1234', nip_hash: 'x:y' });
    expect(s).toEqual({ id: 1, tiene_nip: true });
  });

  it('tiene_nip es false sin hash, y soporta null y arreglos', () => {
    expect(ocultarNip({ id: 1, nip_hash: null }).tiene_nip).toBe(false);
    expect(ocultarNip(null)).toBeNull();
    expect(ocultarNip([{ nip_hash: 'a:b' }])).toEqual([{ tiene_nip: true }]);
  });

  it('un NIP legado en claro no cuenta como NIP válido pero tampoco se filtra', () => {
    const s = ocultarNip({ id: 1, nip: '1234' });
    expect(s).toEqual({ id: 1, tiene_nip: false });
  });
});

describe('limitador de intentos', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); });
  afterEach(() => vi.useRealTimers());

  it('bloquea tras 5 fallos y reporta el tiempo restante', () => {
    const l = crearLimitadorNip({ maxIntentos: 5, bloqueoMs: 300000 });
    for (let i = 0; i < 5; i++) {
      expect(l.estaBloqueado('s1')).toBe(0);
      l.registrarFallo('s1');
    }
    expect(l.estaBloqueado('s1')).toBe(300);
  });

  it('el bloqueo expira y reinicia el conteo', () => {
    const l = crearLimitadorNip({ maxIntentos: 2, bloqueoMs: 1000 });
    l.registrarFallo('s1'); l.registrarFallo('s1');
    expect(l.estaBloqueado('s1')).toBeGreaterThan(0);
    vi.advanceTimersByTime(1001);
    expect(l.estaBloqueado('s1')).toBe(0);
    expect(l.intentosRestantes('s1')).toBe(2);
  });

  it('un acierto reinicia el conteo y las sesiones son independientes', () => {
    const l = crearLimitadorNip({ maxIntentos: 3, bloqueoMs: 1000 });
    l.registrarFallo('s1'); l.registrarFallo('s1');
    expect(l.intentosRestantes('s1')).toBe(1);
    expect(l.intentosRestantes('s2')).toBe(3);
    l.reiniciar('s1');
    expect(l.intentosRestantes('s1')).toBe(3);
  });
});
