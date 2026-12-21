import { toast } from 'react-hot-toast';
import { API_URL } from './api';
import { supabase } from './supabase';

// Único punto de lectura del token de admin. Pide la sesión al cliente de
// Supabase, que renueva el JWT si venció; así ningún componente montado se
// queda con un token viejo. Si no hay sesión de Supabase, cae al valor que
// guardó el login.
export async function obtenerToken() {
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) return data.session.access_token;
  } catch { /* sin sesión de Supabase: se usa el token guardado */ }
  return localStorage.getItem('token');
}

// fetch contra la API del backend; `auth: false` para rutas públicas.
export async function apiFetch(ruta, { auth = true, headers, ...opciones } = {}) {
  const cabeceras = { ...headers };
  if (auth) cabeceras.Authorization = `Bearer ${await obtenerToken()}`;
  const respuesta = await fetch(`${API_URL}${ruta}`, { ...opciones, headers: cabeceras });

  if (respuesta.status === 403 && opciones.method && !['GET', 'HEAD'].includes(opciones.method.toUpperCase())) {
    try {
      const cuerpo = await respuesta.clone().json();
      if (typeof cuerpo?.error === 'string' && /solo lectura/i.test(cuerpo.error)) {
        toast.error('Modo demo de solo lectura: esta acción no está permitida.', { id: 'demo-solo-lectura' });
      }
    } catch { /* respuesta no JSON */ }
  }

  return respuesta;
}
