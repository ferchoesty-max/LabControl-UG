import { Router } from 'express';
import { adminController } from '../controllers/adminController.js';
import { verificarAdmin, verificarSuperAdmin } from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/', verificarAdmin, adminController.obtenerAdmins);

router.post(
  '/',
  verificarAdmin,
  verificarSuperAdmin,
  adminController.crearAdmin
);

// Cualquier admin puede editar SU perfil (firma); el resto solo super_admin.
// La regla fina vive en el controlador.
router.put('/:id', verificarAdmin, adminController.actualizarAdmin);

router.delete(
  '/:id',
  verificarAdmin,
  verificarSuperAdmin,
  adminController.eliminarAdmin
);

export default router;