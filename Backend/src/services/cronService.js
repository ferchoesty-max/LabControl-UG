import { supabase } from '../config/supabase.js';
import { publicarEvento } from './eventosService.js';

const LAB_TZ = process.env.LAB_TIMEZONE || 'America/Mexico_City';

const obtenerPartesLocales = (fecha) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: LAB_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(fecha);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second)
  };
};

// Calcula el corte de revisión (15 o 10 min antes del fin de cada bloque de 2h entre 08:00 y 18:00)
export const obtenerCorteBloqueClase = (fechaInicio, minutosAntes = 15) => {
  const mins = Number(minutosAntes) === 10 ? 10 : 15;
  const inicio = new Date(fechaInicio);
  const local = obtenerPartesLocales(inicio);

  if (local.hour < 8 || local.hour >= 18) return null;

  const finBloqueHora = local.hour % 2 === 0 ? local.hour + 2 : local.hour + 1;
  const corteHoraLocal = finBloqueHora - 1;
  const corteMinLocal = 60 - mins;

  const inicioSegsDia = local.hour * 3600 + local.minute * 60 + local.second;
  const corteSegsDia = corteHoraLocal * 3600 + corteMinLocal * 60;
  const diffMs = (corteSegsDia - inicioSegsDia) * 1000;

  return new Date(inicio.getTime() - inicio.getMilliseconds() + diffMs);
};

export const obtenerConfigTimerMesa = (kitObj) => {
  if (!kitObj) return { usarTimer: true, minutosAntes: 15 };
  let obj = kitObj;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch { /* JSON inválido: se conserva el valor original */ }
    if (typeof obj === 'string') {
      try { obj = JSON.parse(obj); } catch { /* JSON inválido: se conserva el valor original */ }
    }
  }
  if (typeof obj === 'object' && obj !== null) {
    const usarTimer = '_usar_timer' in obj ? Boolean(obj._usar_timer) : true;
    const minutosAntes = Number(obj._minutos_antes) === 10 ? 10 : 15;
    return { usarTimer, minutosAntes };
  }
  return { usarTimer: true, minutosAntes: 15 };
};

export const iniciarLimpiezaAutomatica = () => {
  // Ejecutar la revisión cada 15 segundos para mayor precisión en los cortes de clase (:45)
  setInterval(async () => {
    try {
      const ahoraDate = new Date();
      const ahora = ahoraDate.toISOString();

      // 1. Limpiar peticiones en espera que expiraron
      const { data: expiradas, error: selectError } = await supabase
        .from('sesiones_laboratorio')
        .select('id, mesa_id')
        .eq('estado_sesion', 'solicitada')
        .lt('expira_en', ahora);

      if (selectError) {
        throw selectError;
      }

      if (expiradas && expiradas.length > 0) {
        for (const sesion of expiradas) {
          await supabase
            .from('sesiones_laboratorio')
            .update({ estado_sesion: 'cancelada' })
            .eq('id', sesion.id);

          await supabase
            .from('mesas')
            .update({ estado_actual: 'disponible' })
            .eq('id', sesion.mesa_id);

          publicarEvento('sesion', { mesa_id: sesion.mesa_id, estado: 'cancelada' });
          publicarEvento('mesa', { mesa_id: sesion.mesa_id, estado: 'disponible' });

          console.log(
            `⏱️ Petición expirada cancelada. Mesa ${sesion.mesa_id} liberada.`
          );
        }
      }

      // 2. Pasar automáticamente a revisión ('finalizada_alumno') las sesiones activas cuyo bloque de 2h llegó a los 15 o 10 min previos
      const { data: activas, error: activasErr } = await supabase
        .from('sesiones_laboratorio')
        .select('id, mesa_id, created_at, hora_entrada')
        .eq('estado_sesion', 'activa');

      if (!activasErr && activas && activas.length > 0) {
        const { data: mesas } = await supabase
          .from('mesas')
          .select('id, kit_accesorios');
        const mapaMesas = new Map((mesas || []).map((m) => [m.id, m]));

        for (const sesion of activas) {
          const mesa = mapaMesas.get(sesion.mesa_id);
          const { usarTimer, minutosAntes } = obtenerConfigTimerMesa(mesa?.kit_accesorios);
          if (!usarTimer) continue;

          const baseTiempo = sesion.hora_entrada || sesion.created_at;
          const corte = obtenerCorteBloqueClase(baseTiempo, minutosAntes);

          if (corte && ahoraDate >= corte) {
            await supabase
              .from('sesiones_laboratorio')
              .update({ estado_sesion: 'finalizada_alumno' })
              .eq('id', sesion.id);

            publicarEvento('sesion', { mesa_id: sesion.mesa_id, estado: 'finalizada_alumno' });

            console.log(
              `🔔 Corte de clase alcanzado (${corte.toLocaleTimeString('es-MX', { timeZone: LAB_TZ, hour: '2-digit', minute: '2-digit' })}, ${minutosAntes} min antes). Mesa ${sesion.mesa_id} pasó a modo revisión.`
            );
          }
        }
      }
    } catch (error) {
      console.error(
        'Error en el proceso de limpieza automática:',
        error.message
      );
    }
  }, 15000);
};
