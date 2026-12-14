import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const LONGITUD_CLAVE = 32;

export const NIP_VALIDO = /^\d{4}$/;

// Formato guardado: "<sal hex>:<hash hex>" (scrypt con sal aleatoria por NIP)
export const hashNip = async (nip) => {
  const sal = randomBytes(16);
  const clave = await scryptAsync(String(nip), sal, LONGITUD_CLAVE);
  return `${sal.toString('hex')}:${clave.toString('hex')}`;
};

export const comparaNip = async (nip, almacenado) => {
  if (typeof nip !== 'string' || typeof almacenado !== 'string') return false;
  const [salHex, claveHex] = almacenado.split(':');
  if (!salHex || !claveHex) return false;
  const esperada = Buffer.from(claveHex, 'hex');
  if (esperada.length !== LONGITUD_CLAVE) return false;
  const calculada = await scryptAsync(nip, Buffer.from(salHex, 'hex'), LONGITUD_CLAVE);
  return timingSafeEqual(calculada, esperada);
};

// Quita cualquier rastro del NIP de una sesión (o lista) antes de responder
export const ocultarNip = (sesion) => {
  if (Array.isArray(sesion)) return sesion.map(ocultarNip);
  if (!sesion || typeof sesion !== 'object') return sesion;
  // eslint-disable-next-line no-unused-vars
  const { nip, nip_hash, ...resto } = sesion;
  return { ...resto, tiene_nip: Boolean(nip_hash) };
};

// Límite de intentos fallidos por sesión, en memoria (se reinicia al reiniciar el servidor)
export const crearLimitadorNip = ({ maxIntentos = 5, bloqueoMs = 5 * 60 * 1000 } = {}) => {
  const registros = new Map(); // id -> { fallos, hasta }

  const vigente = (id) => {
    const r = registros.get(id);
    if (r?.hasta && r.hasta <= Date.now()) {
      registros.delete(id);
      return undefined;
    }
    return r;
  };

  return {
    // Segundos restantes de bloqueo; 0 si no está bloqueado
    estaBloqueado(id) {
      const r = vigente(id);
      return r?.hasta ? Math.ceil((r.hasta - Date.now()) / 1000) : 0;
    },
    intentosRestantes(id) {
      return maxIntentos - (vigente(id)?.fallos || 0);
    },
    registrarFallo(id) {
      const r = vigente(id) || { fallos: 0 };
      r.fallos += 1;
      if (r.fallos >= maxIntentos) r.hasta = Date.now() + bloqueoMs;
      registros.set(id, r);
    },
    reiniciar(id) {
      registros.delete(id);
    },
    reiniciarTodo() {
      registros.clear();
    }
  };
};
