import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { apiFetch } from '../config/sesion';
import { useVersionTiempoReal } from '../context/tiempoReal';
import { useCarga } from '../hooks/useCarga';
import styles from './MesasActivas.module.css';

export default function MesasActivas() {
  const version = useVersionTiempoReal();
  const [sesionCerrando, setSesionCerrando] = useState(null);
  const [formSalida, setFormSalida] = useState({ osc1: true, osc2: true, mult1: true, mult2: true, nota_admin: '' });

  // Sesiones activas o en entrega finalizadas por el alumno; se repite con cada evento SSE
  const { datos, cargando, error, recargar } = useCarga(async () => {
    const res = await apiFetch('/api/sesiones');
    const lista = await res.json();
    if (!res.ok) throw new Error(lista.error || 'Error al cargar');
    return lista.filter(s => ['activa', 'finalizada_alumno'].includes(s.estado_sesion));
  }, version);
  const sesiones = datos ?? [];

  // Procesa el cierre definitivo y la liberación física de la mesa
  const handleFinalizarSesion = async (e) => {
    e.preventDefault();
    const adminId = localStorage.getItem('admin_id');
    try {
      const res = await apiFetch(`/api/sesiones/${sesionCerrando.id}/finalizar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formSalida, admin_id: adminId })
      });
      if (!res.ok) throw new Error('Error al liberar mesa');
      setSesionCerrando(null);
      recargar();
      toast.success('Mesa liberada correctamente.');
    } catch (err) { 
      toast.error(err.message); 
    }
  };

  // Abre el modal de revisión validando previamente la firma digital del administrador
  const handleAbrirRevision = (sesion) => {
    const tieneFirma = localStorage.getItem('firma_url');

    if (!tieneFirma || tieneFirma === 'null' || tieneFirma === 'undefined') {
      toast.error("Acceso denegado: debes subir tu firma digital en 'Mi Perfil' antes de liberar equipos.");
      return; 
    }

    setFormSalida({ osc1: true, osc2: true, mult1: true, mult2: true, nota_admin: '' });
    setSesionCerrando(sesion);
  };

  return (
    <div className={styles.container}>
      <h2 className={styles.title}>Control de Mesas en Uso</h2>

      {cargando ? (
        <p className={styles.loading}>Cargando información...</p>
      ) : error && sesiones.length === 0 ? (
        <p className={styles.loading} role="alert">{error}</p>
      ) : sesiones.length === 0 ? (
        <div className={styles.emptyState}>No hay mesas en uso actualmente.</div>
      ) : (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Mesa</th>
                <th>Alumno</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {sesiones.map((s) => (
                <tr key={s.id}>
                  <td data-label="MESA">
                    <span className={styles.badgeMesa}>Mesa {s.mesa_id?.replace('MESA-', '')}</span>
                  </td>
                  <td data-label="ALUMNO" className={styles.nombreCell}>{s.nombre_alumno}</td>
                  <td data-label="ESTADO">
                    <span className={s.estado_sesion === 'activa' ? styles.statusActiva : styles.statusRevision}>
                      {s.estado_sesion === 'activa' ? 'En Uso' : 'Revisión'}
                    </span>
                  </td>
                  <td data-label="ACCIÓN">
                    <button className={styles.btnAccion} onClick={() => handleAbrirRevision(s)}>
                      {s.estado_sesion === 'finalizada_alumno' ? 'Revisar' : 'Forzar Salida'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de revisión y liberación de equipo */}
      {sesionCerrando && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3>Revisión Mesa {sesionCerrando.mesa_id.replace('MESA-', '')}</h3>
              <button className={styles.btnClose} onClick={() => setSesionCerrando(null)} aria-label="Cerrar revisión">&times;</button>
            </div>
            
            <div className={styles.modalBody}>
              <div className={styles.infoRow}>
                <span className={styles.infoLabel}>Alumno:</span>
                <span className={styles.infoValue}>{sesionCerrando.nombre_alumno}</span>
              </div>

              {sesionCerrando.nota_alumno && (
                <div className={styles.notaAlumnoBox}>
                  <span className={styles.notaLabel}>Nota dejada por el alumno:</span>
                  <p>{sesionCerrando.nota_alumno}</p>
                </div>
              )}


              <div className={styles.infoRowExtra}>
              <p><strong>Profesor Titular:</strong> {sesionCerrando.nombre_profesor}</p>
              <p><strong>Materia:</strong> {sesionCerrando.materia}</p>
            </div>

            <h4 className={styles.sectionTitle}>Reporte inicial del alumno (Validación de Equipo):</h4>
            <div className={styles.gridChecks}>
              <span className={sesionCerrando.osc1_entrada ? styles.ok : styles.fallo}>Osciloscopio 1: {sesionCerrando.osc1_entrada ? 'OK' : 'Fallo'}</span>
              <span className={sesionCerrando.osc2_entrada ? styles.ok : styles.fallo}>Osciloscopio 2: {sesionCerrando.osc2_entrada ? 'OK' : 'Fallo'}</span>
              <span className={sesionCerrando.mult1_entrada ? styles.ok : styles.fallo}>Multímetro 1: {sesionCerrando.mult1_entrada ? 'OK' : 'Fallo'}</span>
              <span className={sesionCerrando.mult2_entrada ? styles.ok : styles.fallo}>Multímetro 2: {sesionCerrando.mult2_entrada ? 'OK' : 'Fallo'}</span>
            </div>

              <form onSubmit={handleFinalizarSesion}>
                <h4 className={styles.sectionTitle}>Estado de Entrega del Equipo</h4>
                <div className={styles.gridChecks}>
                  {['osc1', 'osc2', 'mult1', 'mult2'].map(key => (
                    <label key={key} className={`${styles.checkCard} ${formSalida[key] ? styles.checkActive : styles.checkInactive}`}>
                      <input 
                        type="checkbox" 
                        checked={formSalida[key]} 
                        onChange={(e) => setFormSalida({...formSalida, [key]: e.target.checked})} 
                      />
                      <span className={styles.checkText}>{key.toUpperCase()} OK</span>
                    </label>
                  ))}
                </div>

                <div className={styles.observacionesGroup}>
                  <label>Observaciones del Administrador (Opcional)</label>
                  <textarea 
                    className={styles.textarea} 
                    placeholder="Describe si hay algún daño, cable faltante o incidencia..." 
                    value={formSalida.nota_admin}
                    onChange={(e) => setFormSalida({...formSalida, nota_admin: e.target.value})} 
                  />
                </div>

                <div className={styles.actions}>
                  <button type="button" onClick={() => setSesionCerrando(null)} className={styles.btnCancel}>Cancelar</button>
                  <button type="submit" className={styles.btnSave}>Liberar Mesa</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}