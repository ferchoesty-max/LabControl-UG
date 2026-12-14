import { EventEmitter } from 'node:events';

// Bus de eventos en memoria (una sola instancia de servidor, como en Render
// plan free). Los repositorios publican al escribir; los streams SSE escuchan.
// El payload es mínimo y público: nunca lleva NIP, hash ni datos del alumno.
// Los clientes lo usan solo como señal para volver a pedir los datos por la API
// (que sí valida token y rol).
const bus = new EventEmitter();
bus.setMaxListeners(0);

export const publicarEvento = (tipo, { mesa_id, estado } = {}) => {
  try {
    bus.emit('evento', { tipo, mesa_id, estado });
  } catch (error) {
    // Un listener roto nunca debe romper la escritura que lo originó.
    console.error('Error al publicar evento:', error.message);
  }
};

export const suscribir = (listener) => {
  bus.on('evento', listener);
  return () => bus.off('evento', listener);
};
