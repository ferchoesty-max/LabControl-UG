import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mesaRoutes from './routes/mesaRoutes.js';
import modeloRoutes from './routes/modeloRoutes.js';
import sesionRoutes from './routes/sesionRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import eventosRoutes from './routes/eventosRoutes.js';
import demoAuthRoutes from './routes/demoAuthRoutes.js';
import { limitadorGeneral } from './middlewares/rateLimit.js';
import { manejadorErrores, rutaNoEncontrada } from './middlewares/errorHandler.js';
import { supabase } from './config/supabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDistPath = path.resolve(__dirname, '../../Frontend/dist');
const indexHtmlPath = path.join(frontendDistPath, 'index.html');

const app = express();

const esProduccion = process.env.NODE_ENV === 'production';

// Detrás del proxy de Render la IP real llega en X-Forwarded-For (un salto);
// sin esto el rate limit contaría a todos los usuarios como una sola IP.
if (esProduccion) app.set('trust proxy', 1);

// CSP: el frontend (Vite) se sirve desde este mismo servidor y habla con
// Supabase (REST y Realtime por websocket); las fuentes vienen de Google Fonts
// y las imágenes de modelos pueden estar en cualquier https.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
      'img-src': ["'self'", 'data:', 'blob:', 'https:'],
      'connect-src': ["'self'", 'https://*.supabase.co', 'wss://*.supabase.co'],
      'upgrade-insecure-requests': esProduccion ? [] : null
    }
  }
}));

// CORS: solo los orígenes de CORS_ORIGIN (lista separada por comas). Sin la
// variable: en producción ninguno (el frontend va en el mismo origen) y en
// desarrollo el servidor de Vite.
const origenesPermitidos = (process.env.CORS_ORIGIN ?? (esProduccion ? '' : 'http://localhost:5173'))
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
app.use(cors({ origin: origenesPermitidos }));

app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'LabControl UG',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health/db', async (req, res) => {
  try {
    const { error } = await supabase
      .from('mesas')
      .select('id', { count: 'exact', head: true });
    if (error) {
      return res.status(503).json({ status: 'error', db: 'unavailable' });
    }
    return res.status(200).json({ status: 'ok', db: 'ok' });
  } catch {
    return res.status(503).json({ status: 'error', db: 'unavailable' });
  }
});

// Límite general (el health check de Render queda fuera)
app.use('/api', limitadorGeneral());

// Registro de rutas de la API
app.use('/api/mesas', mesaRoutes);
app.use('/api/modelos', modeloRoutes);
app.use('/api/sesiones', sesionRoutes);
app.use('/api/admins', adminRoutes);
app.use('/api/eventos', eventosRoutes);
app.use('/api/auth/demo', demoAuthRoutes);
app.use('/api', rutaNoEncontrada);

if (fs.existsSync(indexHtmlPath)) {
  app.use(express.static(frontendDistPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(indexHtmlPath);
    }
    next();
  });
} else {
  app.get('/', (req, res) => {
    res.send('🚀 Servidor de LabControl UG funcionando correctamente');
  });
}

app.use(manejadorErrores);

export default app;
