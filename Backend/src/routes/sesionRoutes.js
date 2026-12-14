import { Router } from 'express';
import { sesionController } from '../controllers/sesionController.js';
import { verificarAdmin } from '../middlewares/authMiddleware.js';
import { validar } from '../middlewares/validar.js';
import { limitadorEscrituraPublica } from '../middlewares/rateLimit.js';
import * as s from '../validation/schemas.js';

const router = Router();

// Rutas públicas del flujo del alumno (ver docs/PERMISOS.md).
// Las rutas específicas deben ir antes de las rutas con parámetros dinámicos.
// Cada escritura pública tiene su propio contador de rate limit.
router.post(
  '/solicitar',
  limitadorEscrituraPublica(),
  validar({ body: s.solicitarSesion }),
  sesionController.solicitar
);

router.get(
  '/activa/:mesa_id',
  validar({ params: s.paramsMesaId }),
  sesionController.obtenerActivaPorMesa
);

router.put(
  '/:id/entrada',
  limitadorEscrituraPublica(),
  validar({ params: s.paramsId, body: s.entradaSesion }),
  sesionController.registrarEntrada
);

router.post(
  '/:id/verificar-nip',
  limitadorEscrituraPublica(),
  validar({ params: s.paramsId, body: s.verificarNipSesion }),
  sesionController.verificarNip
);

router.put(
  '/:id/liberar',
  limitadorEscrituraPublica(),
  validar({ params: s.paramsId, body: s.liberarSesion }),
  sesionController.liberar
);

// Antes de '/:id' para que 'bitacora.pdf' no se interprete como un id.
router.get(
  '/bitacora.pdf',
  verificarAdmin,
  validar({ query: s.queryBitacoraPdf }),
  sesionController.exportarBitacoraPdf
);

// Debe mantenerse después de las rutas específicas para evitar conflictos con /:id
router.get('/:id', validar({ params: s.paramsId }), sesionController.obtenerUna);

// Rutas de administrador
router.put(
  '/:id/aprobar',
  verificarAdmin,
  validar({ params: s.paramsId }),
  sesionController.aprobar
);

router.put(
  '/:id/finalizar',
  verificarAdmin,
  validar({ params: s.paramsId, body: s.finalizarSesion }),
  sesionController.finalizar
);

router.get(
  '/',
  verificarAdmin,
  validar({ query: s.querySesiones }),
  sesionController.obtenerSesiones
);

export default router;
