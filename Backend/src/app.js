import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mesaRoutes from './routes/mesaRoutes.js';
import modeloRoutes from './routes/modeloRoutes.js';
import sesionRoutes from './routes/sesionRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDistPath = path.resolve(__dirname, '../../Frontend/dist');
const indexHtmlPath = path.join(frontendDistPath, 'index.html');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'LabControl UG',
    timestamp: new Date().toISOString()
  });
});

// Registro de rutas de la API
app.use('/api/mesas', mesaRoutes);
app.use('/api/modelos', modeloRoutes);
app.use('/api/sesiones', sesionRoutes);
app.use('/api/admins', adminRoutes);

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

export default app;
