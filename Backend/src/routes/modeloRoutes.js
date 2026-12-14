import { Router } from 'express';
import { modeloController } from '../controllers/modeloController.js';
import { verificarAdmin, verificarSuperAdmin } from '../middlewares/authMiddleware.js';
import { validar } from '../middlewares/validar.js';
import * as s from '../validation/schemas.js';

const router = Router();

router.get('/', modeloController.obtenerModelos);

router.post(
  '/',
  verificarAdmin,
  verificarSuperAdmin,
  validar({ body: s.crearModelo }),
  modeloController.crearModelo
);

router.put(
  '/:id',
  verificarAdmin,
  verificarSuperAdmin,
  validar({ params: s.paramsId, body: s.actualizarModelo }),
  modeloController.actualizarModelo
);

router.delete(
  '/:id',
  verificarAdmin,
  verificarSuperAdmin,
  validar({ params: s.paramsId }),
  modeloController.eliminarModelo
);

export default router;
