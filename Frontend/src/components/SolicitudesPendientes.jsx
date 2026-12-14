import { toast } from 'react-hot-toast';
import { apiFetch } from '../config/sesion';
import { useVersionTiempoReal } from '../context/tiempoReal';
import { useCarga } from '../hooks/useCarga';
import styles from './SolicitudesPendientes.module.css';

export default function SolicitudesPendientes() {
  const version = useVersionTiempoReal();
  const { datos, cargando, error, recargar } = useCarga(async () => {
    const respuesta = await apiFetch('/api/sesiones?estado=solicitada', {
      headers: { 'Content-Type': 'application/json' }
    });
    const lista = await respuesta.json();
    if (!respuesta.ok) throw new Error(lista.error || 'Error del servidor');
    return lista;
  }, version);
  const solicitudes = datos ?? [];

  // Gestiona la aprobación o rechazo de una sesión pendiente
  const procesarSolicitud = async (idSesion, accion) => {
    try {
      const respuesta = await apiFetch(`/api/sesiones/${idSesion}/${accion}`, { method: 'PUT' });
      if (!respuesta.ok) throw new Error(`Error al ${accion} la solicitud`);
      recargar();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (cargando) return <div className={styles.statusMsg}>Cargando solicitudes...</div>;
  if (error) return <div className={styles.errorMsg}>Error: {error}</div>;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>Solicitudes Pendientes</h2>
        <button className={styles.btnRefresh} onClick={() => recargar()}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: '6px' }}>
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          Actualizar
        </button>
      </div>

      {solicitudes.length === 0 ? (
        <div className={styles.emptyState}>No hay solicitudes pendientes.</div>
      ) : (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Alumno</th>
                <th className={styles.hideMobile}>Mesa</th>
                <th className={styles.hideMobile}>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {solicitudes.map((sol) => (
                <tr key={sol.id}>
                  <td>
                    <div className={styles.cellMain}>{sol.nombre_alumno || 'Alumno'}</div>
                    {/* Badge de mesa visible solo en dispositivos móviles */}
                    <div className={styles.cellMesaMovil}>
                      <span className={styles.badgeMesa}>Mesa {sol.mesa_id?.replace('MESA-', '')}</span>
                    </div>
                    <div className={styles.cellSub}>ID: {sol.id.substring(0, 8)}</div>
                  </td>
                  
                  {/* Columnas ocultas en dispositivos móviles */}
                  <td className={styles.hideMobile}>
                    <span className={styles.badgeMesa}>Mesa {sol.mesa_id?.replace('MESA-', '')}</span>
                  </td>
                  <td className={styles.hideMobile}>
                    <span className={styles.badgeEstado}>En ventanilla</span>
                  </td>
                  
                  <td>
                    <div className={styles.actions}>
                      <button className={styles.btnAprobar} onClick={() => procesarSolicitud(sol.id, 'aprobar')}>
                        Recibir
                      </button>
                      <button className={styles.btnRechazar} onClick={() => procesarSolicitud(sol.id, 'rechazar')}>
                        Cancelar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}