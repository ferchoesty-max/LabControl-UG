import { suscribir } from '../services/eventosService.js';

const LATIDO_MS = 25000; // < 55 s de inactividad que cortan los proxies (Render)
const MAX_CLIENTES = 200;
let clientes = 0;

// Abre un stream SSE. `filtro(evento)` decide qué eventos recibe el cliente.
const abrirStream = (filtro) => (req, res) => {
  if (clientes >= MAX_CLIENTES) {
    return res.status(503).json({ error: 'Demasiadas conexiones en tiempo real.' });
  }
  clientes += 1;

  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no' // evita el buffer de nginx/proxies
  });
  res.flushHeaders();
  res.write('retry: 3000\nevent: listo\ndata: {}\n\n');

  const baja = suscribir((evento) => {
    if (filtro(req, evento)) {
      res.write(`event: cambio\ndata: ${JSON.stringify(evento)}\n\n`);
    }
  });
  const latido = setInterval(() => res.write(': ping\n\n'), LATIDO_MS);

  req.on('close', () => {
    clearInterval(latido);
    baja();
    clientes -= 1;
  });
};

export const eventosController = {
  // Admin: todos los cambios de mesas y sesiones.
  admin: abrirStream(() => true),
  // Alumno: solo los cambios de la mesa que escaneó.
  mesa: abrirStream((req, evento) => evento.mesa_id === req.params.mesa_id)
};
