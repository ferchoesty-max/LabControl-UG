import { createContext, useContext } from 'react';

// Contador que sube con cada evento (o reconexión) del canal SSE. Los
// componentes lo ponen en las dependencias de su efecto de carga para volver a
// pedir sus datos a la API, sin temporizadores.
export const TiempoRealContext = createContext(0);

export const useVersionTiempoReal = () => useContext(TiempoRealContext);
