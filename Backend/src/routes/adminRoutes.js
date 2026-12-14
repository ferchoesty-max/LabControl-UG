import { Router } from 'express';
import { adminController } from '../controllers/adminController.js';
import { verificarAdmin, verificarSuperAdmin } from '../middlewares/authMiddleware.js';
import { validar } from '../middlewares/validar.js';
import * as s from '../validation/schemas.js';

const router = Router();

router.get('/', verificarAdmin, adminController.obtenerAdmins);

router.post(
  '/',
  verificarAdmin,
  verificarSuperAdmin,
  validar({ body: s.crearAdmin }),
  adminController.crearAdmin
);

// Cualquier admin puede editar SU perfil (firma); el resto solo super_admin.
// La regla fina vive en el controlador.
router.put(
  '/:id',
  verificarAdmin,
  validar({ params: s.paramsId, body: s.actualizarAdmin }),
  adminController.actualizarAdmin
);

router.delete(
  '/:id',
  verificarAdmin,
  verificarSuperAdmin,
  validar({ params: s.paramsId }),
  adminController.eliminarAdmin
);

export default router;
