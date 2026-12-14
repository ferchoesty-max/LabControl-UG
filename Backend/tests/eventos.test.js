import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'node:http';

vi.mock('../src/config/supabase.js', async () => (await import('./helpers/mockSupabase.js')).moduloSupabase());

import app from '../src/app.js';
import { publicarEvento } from '../src/services/eventosService.js';
import { sesionRepository } from '../src/repositories/sesionRepository.js';
import { mesaRepository } from '../src/repositories/mesaRepository.js';
import { auth, encolar, reiniciar } from './helpers/supabaseFake.js';

let servidor;
let puerto;
const abiertos = [];

beforeEach(async () => {
  reiniciar();
  servidor = http.createServer(app);
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  puerto = servidor.address().port;
});

afterEach(async () => {
  abiertos.splice(0).forEach((r) => r.destroy());
  servidor.closeAllConnections();
  await new Promise((ok) => servidor.close(ok));
});

// Abre un stream SSE y devuelve cabeceras + acceso al texto acumulado.
const abrirSse = (ruta) => new Promise((resolve, reject) => {
  const req = http.get({ host: '127.0.0.1', port: puerto, path: ruta }, (res) => {
    abiertos.push(res);
    let texto = '';
    const esperas = [];
    res.setEncoding('utf8');
    res.on('data', (c) => {
      texto += c;
      esperas.filter((e) => e.cond(texto)).forEach((e) => e.ok(texto));
    });
    resolve({
      status: res.statusCode,
      headers: res.headers,
      texto: () => texto,
      esperar: (cond) => new Promise((ok) => {
        if (cond(texto)) return ok(texto);
        esperas.push({ cond, ok });
      }),
      cerrar: () => res.destroy()
    });
  });
  req.on('error', reject);
  abiertos.push(req);
});

const comoAdmin = () => {
  auth.getUser = async () => ({ data: { user: { id: 'u1' } }, error: null });
  encolar('perfiles_admin', { data: { rol: 'admin' }, error: null });
};

describe('GET /api/eventos (admin)', () => {
  it('401 sin token', async () => {
    const r = await abrirSse('/api/eventos');
    expect(r.status).toBe(401);
  });

  it('401 con token inválido en query', async () => {
    const r = await abrirSse('/api/eventos?token=malo');
    expect(r.status).toBe(401);
  });

  it('abre un stream SSE con token en query y recibe todos los eventos', async () => {
    comoAdmin();
    const r = await abrirSse('/api/eventos?token=ok');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/event-stream/);
    expect(r.headers['cache-control']).toMatch(/no-cache/);
    expect(r.headers['x-accel-buffering']).toBe('no');
    await r.esperar((t) => t.includes('event: listo'));

    publicarEvento('sesion', { mesa_id: 'MESA-01', estado: 'activa' });
    publicarEvento('mesa', { mesa_id: 'MESA-02', estado: 'ocupada' });
    const t = await r.esperar((x) => x.includes('MESA-02'));
    expect(t).toContain('event: cambio');
    expect(t).toContain('"mesa_id":"MESA-01"');
    expect(t).toContain('"estado":"ocupada"');
  });

  it('acepta el token por cabecera Authorization', async () => {
    comoAdmin();
    const r = await new Promise((ok) => {
      http.get({ host: '127.0.0.1', port: puerto, path: '/api/eventos', headers: { Authorization: 'Bearer ok' } }, (res) => {
        abiertos.push(res);
        ok(res);
      });
    });
    expect(r.statusCode).toBe(200);
  });
});

describe('GET /api/eventos/mesa/:mesa_id (alumno)', () => {
  it('es público y solo emite eventos de su mesa', async () => {
    const r = await abrirSse('/api/eventos/mesa/MESA-01');
    expect(r.status).toBe(200);
    await r.esperar((t) => t.includes('event: listo'));

    publicarEvento('sesion', { mesa_id: 'MESA-02', estado: 'activa' });
    publicarEvento('sesion', { mesa_id: 'MESA-01', estado: 'finalizada_alumno' });
    const t = await r.esperar((x) => x.includes('finalizada_alumno'));
    expect(t).not.toContain('MESA-02');
  });

  it('400 con mesa_id inválido', async () => {
    const r = await abrirSse('/api/eventos/mesa/' + 'x'.repeat(200));
    expect(r.status).toBe(400);
  });
});

describe('publicación al escribir', () => {
  it('sesionRepository.actualizar publica el cambio de la sesión sin datos sensibles', async () => {
    comoAdmin();
    const r = await abrirSse('/api/eventos?token=ok');
    await r.esperar((t) => t.includes('event: listo'));

    encolar('sesiones_laboratorio', {
      data: { id: 's1', mesa_id: 'MESA-03', estado_sesion: 'activa', nip_hash: 'secreto' },
      error: null
    });
    await sesionRepository.actualizar('s1', { estado_sesion: 'activa' });
    const t = await r.esperar((x) => x.includes('MESA-03'));
    expect(t).toContain('"tipo":"sesion"');
    expect(t).not.toContain('secreto');
  });

  it('mesaRepository.actualizar publica el cambio de la mesa', async () => {
    comoAdmin();
    const r = await abrirSse('/api/eventos?token=ok');
    await r.esperar((t) => t.includes('event: listo'));

    encolar('mesas', { data: { id: 'MESA-04', estado_actual: 'en_peticion' }, error: null });
    await mesaRepository.actualizar('MESA-04', { estado_actual: 'en_peticion' });
    const t = await r.esperar((x) => x.includes('MESA-04'));
    expect(t).toContain('"tipo":"mesa"');
    expect(t).toContain('en_peticion');
  });

  it('una escritura fallida no publica nada', async () => {
    const recibidos = [];
    const { suscribir } = await import('../src/services/eventosService.js');
    const baja = suscribir((e) => recibidos.push(e));
    encolar('mesas', { data: null, error: { message: 'boom' } });
    await expect(mesaRepository.actualizar('MESA-05', {})).rejects.toBeDefined();
    baja();
    expect(recibidos).toHaveLength(0);
  });
});
