import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { apiFetch } from '../config/sesion';
import { useCarga } from '../hooks/useCarga';
import EstadoCarga from './EstadoCarga';
import styles from './GestionAdmins.module.css';

export default function GestionAdmins() {
  const [mensaje, setMensaje] = useState({ texto: '', tipo: '' });

  // Control de rol y credenciales de autenticación
  const miRol = localStorage.getItem('admin_rol') || 'admin'; 

  const [form, setForm] = useState({ nombre_completo: '', email: '', password: '', rol: 'admin' });
  
  // Estados para control del flujo de edición
  const [adminEditando, setAdminEditando] = useState(null);
  const [formEdit, setFormEdit] = useState({ nombre_completo: '', email: '', rol: '' });

  // Carga la lista global de administradores registrados
  const { datos, cargando, error, recargar } = useCarga(async () => {
    const res = await apiFetch('/api/admins');
    const lista = await res.json();
    if (!res.ok) throw new Error(lista.error || 'No se pudo cargar la lista de administradores.');
    return lista;
  });
  const admins = datos ?? [];

  // Procesa el registro de un nuevo administrador en la plataforma
  const handleSubmit = async (e) => {
    e.preventDefault();
    setMensaje({ texto: 'Creando administrador...', tipo: 'info' });
    try {
      const res = await apiFetch(`/api/admins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const datos = await res.json();
      if (!res.ok) throw new Error(datos.error || 'Error al crear usuario');
      
      setMensaje({ texto: 'Administrador creado con éxito', tipo: 'exito' });
      setForm({ nombre_completo: '', email: '', password: '', rol: 'admin' });
      recargar(); 
    } catch (error) { 
      setMensaje({ texto: error.message, tipo: 'error' }); 
    }
  };

  // Remueve un perfil de administrador de la base de datos y del servicio de autenticación
  const handleDelete = async (id) => {
    if (!window.confirm('¿Eliminar este administrador de forma permanente?')) return;
    try {
      const res = await apiFetch(`/api/admins/${id}`, {
        method: 'DELETE'
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error desconocido del servidor');
      
      recargar();
      toast.success('Administrador eliminado.');
    } catch (error) { 
      toast.error(`Motivo del fallo: ${error.message}`); 
    }
  };

  // Prepara los estados locales con la información del administrador a editar
  const handleEdit = (admin) => {
    setAdminEditando(admin.id);
    setFormEdit({ nombre_completo: admin.nombre_completo, email: admin.email, rol: admin.rol });
  };

  // Envía las modificaciones del perfil seleccionado al servidor
  const handleUpdate = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch(`/api/admins/${adminEditando}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formEdit)
      });
      if (!res.ok) throw new Error('Error al actualizar');
      setAdminEditando(null);
      recargar();
      toast.success('Administrador actualizado.');
    } catch (error) { 
      toast.error(error.message); 
    }
  };

  return (
    <div className={styles.container}>
      <h2 className={styles.mainTitle}>Gestión de Administradores</h2>

      {/* Formulario de registro visible únicamente para Super Administradores */}
      {miRol === 'super_admin' && (
        <div className={styles.formSection}>
          <h3 className={styles.sectionTitle}>Registrar Nuevo Perfil</h3>
          
          {mensaje.texto && (
            <div className={`${styles.alert} ${styles[mensaje.tipo]}`}>
              {mensaje.texto}
            </div>
          )}

          <form onSubmit={handleSubmit} className={styles.gridForm}>
            <div className={styles.inputGroup}>
              <label>Nombre Completo</label>
              <input 
                type="text" required value={form.nombre_completo}
                onChange={(e) => setForm({...form, nombre_completo: e.target.value})}
              />
            </div>
            
            <div className={styles.inputGroup}>
              <label>Correo Electrónico</label>
              <input 
                type="email" required value={form.email}
                onChange={(e) => setForm({...form, email: e.target.value})}
              />
            </div>
            
            <div className={styles.inputGroup}>
              <label>Contraseña Temporal</label>
              <input 
                type="password" autoComplete="new-password" required value={form.password}
                onChange={(e) => setForm({...form, password: e.target.value})}
              />
            </div>
            
            <div className={styles.inputGroup}>
              <label>Rol en el Sistema</label>
              <select 
                value={form.rol} onChange={(e) => setForm({...form, rol: e.target.value})}
              >
                <option value="admin">Administrador (Solo revisa mesas)</option>
                <option value="super_admin">Super Admin (Control Total)</option>
              </select>
            </div>
            
            <div className={styles.actionRow}>
              <button type="submit" className={styles.btnSubmit}>
                Crear Usuario
              </button>
            </div>
          </form>
        </div>
      )}

      <h3 className={styles.tableTitle}>Usuarios Registrados</h3>
      <EstadoCarga cargando={cargando} error={error} texto="Cargando administradores..." />
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Rol</th>
              {miRol === 'super_admin' && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {admins.map(admin => (
              <tr key={admin.id}>
                <td data-label="NOMBRE" className={styles.nameCell}>{admin.nombre_completo}</td>
                <td data-label="ROL">
                  <span className={`${styles.badge} ${admin.rol === 'super_admin' ? styles.badgeSuper : styles.badgeAdmin}`}>
                    {admin.rol === 'super_admin' ? 'Super Admin' : 'Admin'}
                  </span>
                </td>
                {miRol === 'super_admin' && (
                  <td data-label="ACCIONES">
                    <div className={styles.actionsCell}>
                      <button className={styles.btnEdit} onClick={() => handleEdit(admin)} aria-label={`Editar administrador ${admin.nombre_completo}`}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                      </button>
                      {/* Restricción de seguridad para prevenir la auto-eliminación */}
                      {admin.id !== localStorage.getItem('admin_id') && (
                        <button className={styles.btnDelete} onClick={() => handleDelete(admin.id)} aria-label={`Eliminar administrador ${admin.nombre_completo}`}>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal de edición de credenciales y privilegios */}
      {adminEditando && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <h3>Editar Administrador</h3>
            <form onSubmit={handleUpdate} className={styles.modalForm}>
              <div className={styles.inputGroup}>
                <label>Nombre Completo</label>
                <input type="text" value={formEdit.nombre_completo} onChange={(e) => setFormEdit({...formEdit, nombre_completo: e.target.value})} required />
              </div>
              <div className={styles.inputGroup}>
                <label>Rol</label>
                <select value={formEdit.rol} onChange={(e) => setFormEdit({...formEdit, rol: e.target.value})}>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              <div className={styles.modalActions}>
                <button type="button" className={styles.btnCancel} onClick={() => setAdminEditando(null)}>Cancelar</button>
                <button type="submit" className={styles.btnSubmitModal}>Guardar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}