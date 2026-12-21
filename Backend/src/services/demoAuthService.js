import crypto from 'crypto';
import { crearClienteAuthDemo, supabaseAdmin } from '../config/supabase.js';

const DEMO_NOMBRE = 'Admin Demo (Solo lectura)';

export const demoLoginHabilitado = () => process.env.DEMO_LOGIN_ENABLED === 'true';

const obtenerCorreoDemo = () =>
  (process.env.DEMO_ADMIN_EMAIL || 'demo-admin@labcontrol.local').trim().toLowerCase();

const buscarUsuarioDemoPorCorreo = async (email) => {
  const perPage = 1000;
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error('No se pudo consultar el usuario demo.');
    const users = data?.users || [];
    const encontrado = users.find((u) => String(u.email || '').toLowerCase() === email);
    if (encontrado) return encontrado;
    if (users.length < perPage) break;
  }
  return null;
};

export const demoAuthService = {
  async iniciarSesionDemo() {
    const email = obtenerCorreoDemo();
    const passwordAleatoria = crypto.randomBytes(32).toString('base64url');
    const existente = await buscarUsuarioDemoPorCorreo(email);

    let usuario;
    if (!existente) {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: passwordAleatoria,
        email_confirm: true,
        app_metadata: { demo: true, role: 'admin' },
        user_metadata: { nombre_completo: DEMO_NOMBRE }
      });
      if (error || !data?.user) {
        throw new Error('No se pudo crear la cuenta demo.');
      }
      usuario = data.user;
    } else {
      const { data, error } = await supabaseAdmin.auth.admin.updateUserById(existente.id, {
        password: passwordAleatoria,
        email_confirm: true,
        app_metadata: { ...(existente.app_metadata ?? {}), demo: true, role: 'admin' }
      });
      if (error || !data?.user) {
        throw new Error('No se pudo preparar la cuenta demo.');
      }
      usuario = data.user;
    }

    const { error: perfilError } = await supabaseAdmin
      .from('perfiles_admin')
      .upsert(
        {
          id: usuario.id,
          nombre_completo: DEMO_NOMBRE,
          rol: 'admin',
          email
        },
        { onConflict: 'id' }
      );

    if (perfilError) {
      throw new Error('No se pudo sincronizar el perfil demo.');
    }

    const clienteDemo = crearClienteAuthDemo();
    const { data: authData, error: signInError } = await clienteDemo.auth.signInWithPassword({
      email,
      password: passwordAleatoria
    });

    if (signInError || !authData?.session?.access_token || !authData?.session?.refresh_token) {
      throw new Error('No se pudo abrir la sesión demo.');
    }

    return {
      access_token: authData.session.access_token,
      refresh_token: authData.session.refresh_token
    };
  }
};
