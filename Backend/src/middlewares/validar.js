// Valida params, query y body con esquemas zod. Reemplaza req.body por la
// versión parseada (sin claves desconocidas). La query validada queda en
// req.validQuery (en Express 5 req.query es de solo lectura).
export const validar = ({ params, query, body } = {}) => (req, res, next) => {
  const detalles = [];

  const revisar = (esquema, valor, asignar) => {
    const r = esquema.safeParse(valor ?? {});
    if (r.success) return asignar(r.data);
    for (const i of r.error.issues) {
      detalles.push({ campo: i.path.join('.') || '(raíz)', mensaje: i.message });
    }
  };

  if (params) revisar(params, req.params, () => {});
  if (query) revisar(query, req.query, (d) => { req.validQuery = d; });
  if (body) revisar(body, req.body, (d) => { req.body = d; });

  if (detalles.length > 0) {
    return res.status(400).json({ error: 'Datos de entrada inválidos.', detalles });
  }
  next();
};
