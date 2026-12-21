import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('ERROR: Faltan SUPABASE_URL o SUPABASE_SERVICE_KEY en el archivo .env');
}

// El backend usa SIEMPRE la clave service_role (omite RLS). La autorización
// real la hacen los middlewares (JWT + rol). Nunca se usa la clave anon aquí
// ni se expone esta clave al frontend.
export const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

// Alias histórico: mismo cliente service_role (usado para auth.admin.*).
export const supabaseAdmin = supabase;

// Cliente desechable para iniciar sesión demo sin mutar el cliente compartido.
export const crearClienteAuthDemo = () => {
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || supabaseServiceKey;
  return createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
};
