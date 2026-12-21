import { rateLimit } from 'express-rate-limit';

const numero = (valor, defecto) => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : defecto;
};

// Cada llamada crea un contador independiente (por IP).
export const crearLimitador = ({ windowMs = 60_000, limit }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({ error: 'Demasiadas peticiones. Intenta más tarde.' })
  });

// Límite general de la API (por IP, por minuto). Generoso: varios alumnos
// pueden compartir la IP del laboratorio y la vista del alumno sondea.
export const limitadorGeneral = () =>
  crearLimitador({ limit: numero(process.env.RATE_LIMIT_MAX, 600) });

// Límite estricto para escrituras públicas (solicitar, entrada, NIP, liberar).
export const limitadorEscrituraPublica = () =>
  crearLimitador({ limit: numero(process.env.RATE_LIMIT_ESCRITURA_MAX, 60) });

// Límite estricto para el inicio de sesión demo de un clic.
export const limitadorDemo = () =>
  crearLimitador({ limit: numero(process.env.DEMO_RATE_LIMIT_MAX, 10) });
