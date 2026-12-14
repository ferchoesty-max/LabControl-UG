import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { apiFetch } from '../config/sesion';
import { useVersionTiempoReal } from '../context/tiempoReal';
import { useCarga } from '../hooks/useCarga';
import EstadoCarga from './EstadoCarga';
import styles from './ResumenMesas.module.css';

export default function ResumenMesas() {
  const version = useVersionTiempoReal();
  const [filtro, setFiltro] = useState('todas'); 
  const [mesaSeleccionada, setMesaSeleccionada] = useState(null);

  // Estados locales para la edición de notas de mantenimiento y kits de accesorios
  const [editNotas, setEditNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [editKitList, setEditKitList] = useState([]);
  const [editUsarTimer, setEditUsarTimer] = useState(true);
  const [editMinutosAntes, setEditMinutosAntes] = useState(15);

  // Carga paralela de mesas y sesiones activas; se repite con cada evento SSE
  const { datos, cargando, error, recargar } = useCarga(async () => {
    const [resMesas, resSesiones] = await Promise.all([
      apiFetch('/api/mesas', { auth: false }),
      apiFetch('/api/sesiones')
    ]);
    if (!resMesas.ok || !resSesiones.ok) throw new Error('No se pudo cargar el mapa de mesas.');
    const dataMesas = await resMesas.json();
    const dataSesiones = await resSesiones.json();
    return {
      mesas: dataMesas.sort((a, b) => a.id.localeCompare(b.id)),
      sesionesActivas: dataSesiones.filter(s => ['solicitada', 'activa', 'finalizada_alumno'].includes(s.estado_sesion))
    };
  }, version);
  const mesas = datos?.mesas ?? [];
  const sesionesActivas = datos?.sesionesActivas ?? [];

  // Retorna el esquema de color adecuado para representar el estado en el mapa
  const obtenerColorMesa = (est) => {
    if (['ocupada', 'en_uso'].includes(est)) return { bg: '#eff6ff', border: '#3b82f6', text: '#1e40af' };
    if (est === 'en_peticion') return { bg: '#fefce8', border: '#eab308', text: '#854d0e' };
    return { bg: '#f0fdf4', border: '#22c55e', text: '#166534' };
  };

  const agregarItemKit = () => {
    setEditKitList([...editKitList, { nombre: '', cantidad_ideal: 1 }]);
  };

  const actualizarItemKit = (index, campo, valor) => {
    const nuevaLista = [...editKitList];
    nuevaLista[index][campo] = valor;
    setEditKitList(nuevaLista);
  };

  const eliminarItemKit = (index) => {
    const nuevaLista = editKitList.filter((_, i) => i !== index);
    setEditKitList(nuevaLista);
  };

  // Procesa y serializa el kit interactivo a JSON para guardarlo en la base de datos
  const handleGuardarCambios = async () => {
    setGuardando(true);
    try {
      const kitJSON = { _usar_timer: editUsarTimer, _minutos_antes: editMinutosAntes };
      
      editKitList.forEach(item => {
        if (item.nombre.trim() !== '') {
          const idInterno = item.nombre.trim().toLowerCase().replace(/\s+/g, '_');
          kitJSON[idInterno] = {
            nombre: item.nombre.trim(),
            cantidad_ideal: Number(item.cantidad_ideal) || 1
          };
        }
      });

      const res = await apiFetch(`/api/mesas/${mesaSeleccionada.mesa.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notas_mantenimiento: editNotas,
          kit_accesorios: kitJSON 
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Error del servidor: ${res.status}`);
      }
      
      recargar();
      setMesaSeleccionada(null);
      toast.success('Cambios guardados correctamente.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setGuardando(false);
    }
  };

  // Abre el panel de control de la mesa parseando las notas y el kit de accesorios
  const abrirModalMesa = (m, ses) => {
    setMesaSeleccionada({ mesa: m, sesion: ses });
    setEditNotas(m.notas_mantenimiento || "");
    
    let kitObj = m.kit_accesorios;
    if (!kitObj) {
      setEditUsarTimer(true);
      setEditMinutosAntes(15);
      setEditKitList([]);
      return;
    }

    // Deserialización segura del kit de accesorios
    if (typeof kitObj === 'string') {
      try { kitObj = JSON.parse(kitObj); } catch { /* JSON inválido: se conserva el valor original */ }
      if (typeof kitObj === 'string') {
        try { kitObj = JSON.parse(kitObj); } catch { /* JSON inválido: se conserva el valor original */ }
      }
    }

    let kitArreglo = [];
    if (Array.isArray(kitObj)) {
      setEditUsarTimer(true);
      setEditMinutosAntes(15);
      kitArreglo = kitObj.map(item => ({
        nombre: item.nombre || 'Accesorio',
        cantidad_ideal: item.cantidad_ideal || 1
      }));
    } else if (typeof kitObj === 'object' && kitObj !== null) {
      setEditUsarTimer('_usar_timer' in kitObj ? Boolean(kitObj._usar_timer) : true);
      setEditMinutosAntes(Number(kitObj._minutos_antes) === 10 ? 10 : 15);
      kitArreglo = Object.entries(kitObj)
        .filter(([key]) => !key.startsWith('_'))
        .map(([key, item]) => {
          if (typeof item !== 'object' || item === null) {
            return { nombre: key, cantidad_ideal: 1 };
          }
          return {
            nombre: item.nombre || key,
            cantidad_ideal: item.cantidad_ideal || 1
          };
        });
    }
    setEditKitList(kitArreglo);
  };

  return (
    <div className={styles.contenedorPrincipal}>
      
      <div className={styles.encabezado}>
        <h2>Mapa del Laboratorio</h2>
        <div className={styles.filtros}>
          {['todas', 'disponible', 'ocupada'].map(f => (
            <button 
              key={f} 
              onClick={() => setFiltro(f)} 
              className={`${styles.btnFiltro} ${filtro === f ? styles.btnFiltroActivo : ''}`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <EstadoCarga cargando={cargando} error={error} texto="Cargando mapa de mesas..." />

      {/* Grid del mapa de mesas físico */}
      <div className={styles.gridMesas}>
        {mesas.filter(m => filtro === 'todas' || m.estado_actual === filtro).map(m => {
          const col = obtenerColorMesa(m.estado_actual);
          const ses = sesionesActivas.find(s => s.mesa_id === m.id);
          
          return (
            <div 
              key={m.id} 
              onClick={() => abrirModalMesa(m, ses)} 
              className={styles.mesaCard}
              style={{ background: col.bg, borderColor: col.border }}
            >
              <div className={styles.mesaTitulo} style={{ color: col.text }}>
                Mesa {m.id.replace(/MESA[-_ ]?/i, '').padStart(2, '0')}
              </div>
              <div className={styles.mesaEstado} style={{ color: col.text }}>
                {m.estado_actual.replace('_', ' ').toUpperCase()}
              </div>
              
              {ses && (
                <div className={styles.mesaUsuario}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: '4px' }}>
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  {ses.nombre_alumno.split(' ')[0]}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal de administración y consulta de mesa */}
      {mesaSeleccionada && (
        <div className={styles.modalOverlay} onClick={() => setMesaSeleccionada(null)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            
            <div className={styles.modalHeader}>
              <h3>Detalles Mesa {mesaSeleccionada.mesa.id.replace(/MESA[-_ ]?/i, '')}</h3>
              <button onClick={() => setMesaSeleccionada(null)} className={styles.btnCerrarModal} aria-label="Cerrar detalles de mesa">&times;</button>
            </div>
            
            <div className={styles.equiposGrid}>
              {[
                mesaSeleccionada.mesa.osciloscopio, 
                mesaSeleccionada.mesa.multimetro1, 
                mesaSeleccionada.mesa.multimetro2, 
                mesaSeleccionada.mesa.fuente, 
                mesaSeleccionada.mesa.generador
              ].map((eq, i) => eq && (
                <div key={i} className={styles.equipoItem}>
                  <img src={eq.imagen_url} alt={eq.nombre_modelo} />
                  <span>{eq.nombre_modelo}</span>
                </div>
              ))}
            </div>

            <div className={styles.modalBody}>
              
              <div className={styles.seccionMantenimiento}>
                <label>Reporte de Mantenimiento Público:</label>
                <textarea 
                  value={editNotas} 
                  onChange={(e) => setEditNotas(e.target.value)}
                  placeholder="Ej. El generador tiene el botón atascado..."
                />
              </div>

              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.75rem 1rem', borderRadius: '8px', marginBottom: '1rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', fontWeight: 700, color: '#1e3a8a', fontSize: '0.9rem' }}>
                  <input
                    type="checkbox"
                    checked={editUsarTimer}
                    onChange={(e) => setEditUsarTimer(e.target.checked)}
                    style={{ width: '18px', height: '18px', accentColor: '#1e40af' }}
                  />
                  Usar temporizador de fin de clase (Bloques de 2h: cierre automático a las :{60 - editMinutosAntes})
                </label>

                {editUsarTimer && (
                  <div style={{ marginTop: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e3a8a' }}>
                      Corte antes de terminar las 2h:
                    </span>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      {[15, 10].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setEditMinutosAntes(mins)}
                          style={{
                            padding: '0.35rem 0.7rem',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: '1.5px solid',
                            borderColor: editMinutosAntes === mins ? '#1e40af' : '#cbd5e1',
                            background: editMinutosAntes === mins ? '#1e40af' : '#ffffff',
                            color: editMinutosAntes === mins ? '#ffffff' : '#475569'
                          }}
                        >
                          {mins} min antes (:{60 - mins})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className={styles.seccionKit}>
                <div className={styles.kitHeader}>
                  <label>Kit de Accesorios Asignado:</label>
                  <button onClick={agregarItemKit} className={styles.btnAñadirKit}>
                    + Añadir Accesorio
                  </button>
                </div>
                
                {editKitList.length === 0 ? (
                  <p className={styles.kitVacio}>No hay accesorios registrados en esta mesa.</p>
                ) : (
                  <div className={styles.listaKit}>
                    {editKitList.map((item, index) => (
                      <div key={index} className={styles.kitItemRow}>
                        <input 
                          type="text" 
                          value={item.nombre} 
                          onChange={(e) => actualizarItemKit(index, 'nombre', e.target.value)}
                          placeholder="Ej. Cables Caimán-Caimán"
                          className={styles.inputNombre}
                        />
                        <input 
                          type="number" 
                          min="1"
                          value={item.cantidad_ideal} 
                          onChange={(e) => actualizarItemKit(index, 'cantidad_ideal', e.target.value)}
                          className={styles.inputCantidad}
                        />
                        <button 
                          onClick={() => eliminarItemKit(index)}
                          className={styles.btnEliminarKit}
                          title="Eliminar"
                          aria-label="Eliminar accesorio"
                        >
                          &times;
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {mesaSeleccionada.sesion && (
                <div className={styles.seccionSesion}>
                  <strong>Sesión Activa: {mesaSeleccionada.sesion.nombre_alumno}</strong>
                  {mesaSeleccionada.sesion.nota_alumno && (
                    <p>"{mesaSeleccionada.sesion.nota_alumno}"</p>
                  )}
                </div>
              )}

              <div className={styles.modalAcciones}>
                <button onClick={() => setMesaSeleccionada(null)} className={styles.btnCancelar}>
                  Cancelar
                </button>
                <button onClick={handleGuardarCambios} disabled={guardando} className={styles.btnGuardar}>
                  {guardando ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
}