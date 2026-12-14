// Cliente Supabase falso: encadenable, "esperable" y con respuestas en cola por tabla.
const colas = {};
export const llamadas = [];
export const auth = { getUser: async () => ({ data: { user: null }, error: null }) };

export const encolar = (tabla, resultado) => {
  (colas[tabla] ||= []).push(resultado);
};

export const reiniciar = () => {
  for (const k of Object.keys(colas)) delete colas[k];
  llamadas.length = 0;
  auth.getUser = async () => ({ data: { user: null }, error: null });
};

const crearConsulta = (tabla) => {
  const registro = { tabla, ops: [] };
  llamadas.push(registro);
  const q = new Proxy({}, {
    get(_, op) {
      if (op === 'then') {
        const res = colas[tabla]?.shift() ?? { data: null, error: null };
        return (ok, ko) => Promise.resolve(res).then(ok, ko);
      }
      return (...args) => {
        registro.ops.push([op, ...args]);
        return q;
      };
    }
  });
  return q;
};

export const client = { from: crearConsulta, auth };
export const admin = {
  from: crearConsulta,
  auth: {
    admin: {
      createUser: async () => ({ data: { user: { id: 'u-nuevo' } }, error: null }),
      deleteUser: async () => ({ error: null })
    }
  }
};
