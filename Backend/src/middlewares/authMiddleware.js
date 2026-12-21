import { supabase } from '../config/supabase.js';

const METODOS_LECTURA = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXCEPCIONES_ESCRITURA_DEMO = new Set([
  // Lista explícita para futuras lecturas que usen POST (por ejemplo exportar PDF).
]);

export const bloquearEscrituraDemo = (req, res, next) => {
  const metodo = (req.method || 'GET').toUpperCase();
  if (req.admin?.esDemo && !METODOS_LECTURA.has(metodo)) {
    const ruta = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '');
    if (!EXCEPCIONES_ESCRITURA_DEMO.has(`${metodo} ${ruta}`)) {
      return res.status(403).json({
        error: 'Modo demo de solo lectura: esta acción no está permitida.'
      });
    }
  }
  return next();
};

export const verificarAdmin = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        error: 'Acceso denegado. No se proporcionó un token.'
      });
    }

    const [esquema, token] = authHeader.split(' ');

    if (esquema !== 'Bearer' || !token) {
      return res.status(401).json({
        error: 'Token inválido o sesión expirada.'
      });
    }

    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return res.status(401).json({
        error: 'Token inválido o sesión expirada.'
      });
    }

    const { data: perfil, error: perfilError } = await supabase
      .from('perfiles_admin')
      .select('id, rol')
      .eq('id', user.id)
      .single();

    if (perfilError || !perfil) {
      return res.status(403).json({
        error: 'Perfil de administrador no encontrado.'
      });
    }

    if (perfil.rol !== 'admin' && perfil.rol !== 'super_admin') {
      return res.status(403).json({
        error: 'No tienes permisos suficientes para esta acción.'
      });
    }

    // Guardar el perfil para usarlo en los siguientes middlewares o controladores
    const esDemo = user.app_metadata?.demo === true;
    req.admin = esDemo ? { id: user.id, rol: perfil.rol, esDemo: true } : { id: user.id, rol: perfil.rol };

    return bloquearEscrituraDemo(req, res, next);
  } catch {
    res.status(500).json({
      error: 'Error interno en la autenticación.'
    });
  }
};

// Restringe acciones que requieren permisos de Super Admin
export const verificarSuperAdmin = async (req, res, next) => {
  if (!req.admin || req.admin.rol !== 'super_admin') {
    return res.status(403).json({
      error: 'Acceso denegado: Se requiere privilegios de Super Admin.'
    });
  }

  next();
};