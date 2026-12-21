import { Router } from 'express';
import { demoAuthService, demoLoginHabilitado } from '../services/demoAuthService.js';
import { limitadorDemo } from '../middlewares/rateLimit.js';

const router = Router();

router.get('/status', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ enabled: demoLoginHabilitado() });
});

router.post('/', limitadorDemo(), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!demoLoginHabilitado()) {
    return res.status(404).json({ error: 'Acceso demo deshabilitado.' });
  }
  try {
    const tokens = await demoAuthService.iniciarSesionDemo();
    return res.status(200).json({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token
    });
  } catch (error) {
    console.error('Error en acceso demo:', error.message);
    return res.status(500).json({ error: 'No se pudo iniciar la sesión demo.' });
  }
});

export default router;
