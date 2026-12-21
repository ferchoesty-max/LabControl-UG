import { client, admin } from './supabaseFake.js';

export const moduloSupabase = () => ({
  supabase: client,
  supabaseAdmin: admin,
  crearClienteAuthDemo: () => client
});
