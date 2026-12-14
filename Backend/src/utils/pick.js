// Lista blanca: devuelve solo las claves permitidas que vengan en `obj`.
// Evita asignación masiva (id, estado_actual, rol, created_at, etc.).
export const pick = (obj, permitidas) =>
  Object.fromEntries(
    Object.entries(obj && typeof obj === 'object' ? obj : {}).filter(([k]) => permitidas.includes(k))
  );
