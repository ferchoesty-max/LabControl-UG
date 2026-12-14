import { useEffect, useRef, useState } from 'react';
import { API_URL } from '../config/api';
import { obtenerToken } from '../config/sesion';

const ESPERA_INICIAL_MS = 1000;
const ESPERA_MAXIMA_MS = 15000;

// Conecta con un endpoint SSE del backend y reconecta con backoff exponencial.
// `ruta` null desactiva la conexión. Con `admin` envía el token en ?token=
// (EventSource no permite cabeceras); se pide a obtenerToken() en cada
// reconexión para no reutilizar un token vencido.
//
// Devuelve:
//  - estado: 'conectando' | 'en_vivo' | 'reconectando'
//  - version: sube con cada evento y al caer/recuperar la conexión, de modo
//    que quien dependa de ella hace una carga puntual (fallback) sin polling.
export function useTiempoReal(ruta, { admin = false, alEvento } = {}) {
  const [estado, setEstado] = useState('conectando');
  const [version, setVersion] = useState(0);
  const alEventoRef = useRef(alEvento);

  useEffect(() => {
    alEventoRef.current = alEvento;
  });

  useEffect(() => {
    if (!ruta) return undefined;

    let fuente = null;
    let temporizador = null;
    let espera = ESPERA_INICIAL_MS;
    let cerrado = false;
    let huboCaida = false;
    const subir = () => setVersion((v) => v + 1);

    const conectar = async () => {
      const token = admin ? await obtenerToken() : null;
      if (cerrado) return;
      const url = `${API_URL}${ruta}${admin ? `?token=${encodeURIComponent(token || '')}` : ''}`;
      fuente = new EventSource(url);

      fuente.addEventListener('listo', () => {
        espera = ESPERA_INICIAL_MS;
        setEstado('en_vivo');
        if (huboCaida) subir(); // recupera lo que pasó mientras estuvo caído
        huboCaida = false;
      });

      fuente.addEventListener('cambio', (e) => {
        subir();
        try {
          alEventoRef.current?.(JSON.parse(e.data));
        } catch { /* evento mal formado: se ignora */ }
      });

      // Cerrar y reabrir nosotros (en vez de la reconexión nativa) permite
      // usar un token renovado y espaciar los intentos.
      fuente.onerror = () => {
        fuente.close();
        if (cerrado) return;
        huboCaida = true;
        setEstado('reconectando');
        subir(); // carga puntual mientras no hay conexión
        temporizador = setTimeout(conectar, espera);
        espera = Math.min(espera * 2, ESPERA_MAXIMA_MS);
      };
    };

    conectar();

    return () => {
      cerrado = true;
      clearTimeout(temporizador);
      fuente?.close();
    };
  }, [ruta, admin]);

  return { estado, version };
}
