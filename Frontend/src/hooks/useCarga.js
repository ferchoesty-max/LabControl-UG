import { useCallback, useEffect, useRef, useState } from 'react';

// Carga de datos para una vista: ejecuta `cargar()` al montar y cada vez que
// cambia `clave` (p. ej. la versión del canal SSE) o se llama a `recargar()`.
// Devuelve { datos, cargando, error, recargar }. `cargando` solo es true en la
// primera carga; las recargas son silenciosas para no parpadear.
// Los setState ocurren tras un await, no de forma síncrona dentro del efecto.
export function useCarga(cargar, clave = 0) {
  const [estado, setEstado] = useState({ datos: null, cargando: true, error: null });
  const [recarga, setRecarga] = useState(0);
  const cargarRef = useRef(cargar);

  useEffect(() => {
    cargarRef.current = cargar;
  });

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const datos = await cargarRef.current();
        if (!cancelado) setEstado({ datos, cargando: false, error: null });
      } catch (err) {
        if (!cancelado) {
          console.error(err);
          setEstado((previo) => ({ ...previo, cargando: false, error: err.message || 'Error al cargar' }));
        }
      }
    })();
    return () => { cancelado = true; };
  }, [clave, recarga]);

  const recargar = useCallback(() => setRecarga((n) => n + 1), []);

  return { ...estado, recargar };
}
