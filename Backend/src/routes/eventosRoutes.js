import { Router } from 'express';
import { eventosController } from '../controllers/eventosController.js';
import { verificarAdmin } from '../middlewares/authMiddleware.js';
import { validar } from '../middlewares/validar.js';
import * as s from '../validation/schemas.js';

const router = Router();

// EventSource no permite cabeceras: el token puede ir en ?token=. Se copia a
// Authorization y se valida igual que en el resto de rutas de admin.
const tokenDeQuery = (req, res, next) => {
  if (!req.headers.authorization && typeof req.query.token === 'string') {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  next();
};

router.get('/', tokenDeQuery, verificarAdmin, eventosController.admin);

router.get(
  '/mesa/:mesa_id',
  validar({ params: s.paramsMesaId }),
  eventosController.mesa
);

export default router;
