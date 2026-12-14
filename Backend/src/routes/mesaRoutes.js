import { Router } from 'express';
import { mesaController } from '../controllers/mesaController.js';
import { verificarAdmin } from '../middlewares/authMiddleware.js';
import { validar } from '../middlewares/validar.js';
import * as s from '../validation/schemas.js';

const router = Router();

router.get('/', mesaController.obtenerMesas);

router.get('/:id', validar({ params: s.paramsId }), mesaController.obtenerMesa);

// Rutas que requieren permisos de administrador
router.post('/', verificarAdmin, validar({ body: s.crearMesa }), mesaController.crearMesa);

router.put(
  '/:id',
  verificarAdmin,
  validar({ params: s.paramsId, body: s.actualizarMesa }),
  mesaController.actualizarMesa
);

export default router;
