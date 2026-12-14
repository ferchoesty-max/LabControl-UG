const GENERICOS = {
  400: 'Solicitud inválida.',
  401: 'No autorizado.',
  403: 'Acceso denegado.',
  404: 'Recurso no encontrado.',
  409: 'La operación no se puede realizar en el estado actual.',
  413: 'El cuerpo de la petición excede el límite permitido.',
  429: 'Demasiadas peticiones. Intenta más tarde.',
  500: 'Error interno del servidor.'
};

const generico = (estado) => GENERICOS[estado] ?? GENERICOS[estado >= 500 ? 500 : 400];

// Error "de dominio": lanzado a propósito por los servicios (new Error('mensaje')
// o con .status). Los errores de Supabase/Postgres (con code/details/hint),
// TypeError, etc. son internos y no se exponen.
const esDeDominio = (e) =>
  e?.constructor === Error && !e.code && !('details' in e) && !('hint' in e);

// Responde un error de un controlador sin filtrar detalles internos.
export const responderError = (res, error, estadoPorDefecto = 500) => {
  const estado = Number.isInteger(error?.status) ? error.status : estadoPorDefecto;

  if (estado < 500 && esDeDominio(error)) {
    return res.status(estado).json({ error: error.message });
  }

  if (estado >= 500 || !esDeDominio(error)) {
    console.error('[api] error interno:', error?.message ?? error);
  }
  return res.status(estado).json({ error: generico(estado) });
};

export const rutaNoEncontrada = (req, res) =>
  res.status(404).json({ error: generico(404) });

// Manejador central (debe registrarse al final, con 4 argumentos).
// eslint-disable-next-line no-unused-vars
export const manejadorErrores = (err, req, res, next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: generico(413) });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON mal formado.' });
  }
  const estado = err?.status ?? err?.statusCode;
  if (Number.isInteger(estado) && estado >= 400 && estado < 500) {
    return res.status(estado).json({ error: generico(estado) });
  }
  console.error('[api] error no controlado:', err?.message ?? err);
  res.status(500).json({ error: generico(500) });
};
