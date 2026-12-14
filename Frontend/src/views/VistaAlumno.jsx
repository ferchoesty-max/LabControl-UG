import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { API_URL } from '../config/api';
import { useTiempoReal } from '../hooks/useTiempoReal';
import styles from './VistaAlumno.module.css';

// Lee si la mesa tiene habilitado el temporizador de corte de clase (por defecto true)
const mesaUsaTimer = (kitObj) => {
  if (!kitObj) return true;
  let obj = kitObj;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch { /* JSON inválido: se conserva el valor original */ }
    if (typeof obj === 'string') {
      try { obj = JSON.parse(obj); } catch { /* JSON inválido: se conserva el valor original */ }
    }
  }
  if (typeof obj === 'object' && obj !== null && '_usar_timer' in obj) {
    return Boolean(obj._usar_timer);
  }
  return true;
};

// Lee cuántos minutos antes del fin de clase corta el temporizador (15 o 10; por defecto 15)
const leerMinutosAntesMesa = (kitObj) => {
  if (!kitObj) return 15;
  let obj = kitObj;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch { /* JSON inválido: se conserva el valor original */ }
    if (typeof obj === 'string') {
      try { obj = JSON.parse(obj); } catch { /* JSON inválido: se conserva el valor original */ }
    }
  }
  if (typeof obj === 'object' && obj !== null && '_minutos_antes' in obj) {
    return Number(obj._minutos_antes) === 10 ? 10 : 15;
  }
  return 15;
};

// Calcula el bloque de 2 horas (de 8:00 a 18:00) y la hora exacta de corte (15 o 10 min antes del fin)
const calcularInfoCorteClase = (ahora = new Date(), minutosAntes = 15) => {
  const mins = Number(minutosAntes) === 10 ? 10 : 15;
  const minutoCorte = 60 - mins;
  const h = ahora.getHours();
  if (h < 8 || h >= 18) return null;
  const inicioHora = h % 2 === 0 ? h : h - 1;
  const finHora = inicioHora + 2;
  const corte = new Date(ahora);
  corte.setHours(finHora - 1, minutoCorte, 0, 0);

  // Si ya pasamos el minuto de corte del bloque actual, el corte activo ya se alcanzó
  const segundosRestantes = Math.max(0, Math.floor((corte.getTime() - ahora.getTime()) / 1000));
  const horaCorteTexto = `${String(finHora - 1).padStart(2, '0')}:${String(minutoCorte).padStart(2, '0')}`;
  const bloqueTexto = `${String(inicioHora).padStart(2, '0')}:00 - ${String(finHora).padStart(2, '0')}:00`;

  return {
    corte,
    segundosRestantes,
    horaCorteTexto,
    bloqueTexto,
    minutosAntes: mins,
    enVentanaRevision: ahora >= corte
  };
};

// Formatea segundos a HH:MM:SS o MM:SS
const formatearCuentaRegresiva = (segundos) => {
  const hrs = Math.floor(segundos / 3600);
  const mins = Math.floor((segundos % 3600) / 60);
  const secs = segundos % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const EquipoCard = ({ equipo, tipo }) => {
  if (!equipo) return null;
  return (
    <div className={styles.equipoCard}>
      {equipo.imagen_url ? (
        <img src={equipo.imagen_url} alt={tipo} className={styles.equipoImg} />
      ) : (
        <div className={styles.equipoIconoFallback} aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="4" width="20" height="14" rx="2" />
            <polyline points="5 12 8 12 10 8 13 15 15 11 19 11" />
            <line x1="8" y1="21" x2="16" y2="21" />
          </svg>
        </div>
      )}
      <span className={styles.equipoTipo}>{tipo}</span>
      <span className={styles.equipoModelo}>{equipo.marca} {equipo.nombre_modelo}</span>
    </div>
  );
};

export default function VistaAlumno() {
  const { id: mesaId } = useParams();

  const [datosMesa, setDatosMesa] = useState(null);
  const [cargandoMesa, setCargandoMesa] = useState(true);
  const [form, setForm] = useState({ nombre_alumno: '' });
  const [aceptaCondiciones, setAceptaCondiciones] = useState(false);
  const [idSesion, setIdSesion] = useState(null); 
  const [estado, setEstado] = useState('formulario'); 
  const [mensajeError, setMensajeError] = useState('');
  const [notaAlumno, setNotaAlumno] = useState('');
  const [sesionActual, setSesionActual] = useState(null); 
  const [desbloqueado, setDesbloqueado] = useState(false);
  const [nipIntento, setNipIntento] = useState('');
  const [errorNip, setErrorNip] = useState('');

  // Estado para el tiempo restante en segundos del formulario inicial (10 minutos = 600 segundos)
  const [tiempoRestante, setTiempoRestante] = useState(600);

  // Estado para el contador del bloque de clase (cierre 15 min antes de las 2 horas)
  const [infoClase, setInfoClase] = useState(() => calcularInfoCorteClase(new Date()));

  const [formEntrada, setFormEntrada] = useState({
    nombre_profesor: '',
    materia: '',
    osc1: false,
    osc2: false,
    mult1: false,
    mult2: false,
    nip: ''
  });

  useEffect(() => {
    const cargarInfoMesa = async () => {
      try {
        let idFormateado = mesaId.toUpperCase().replace(/^MESA[_ ]/, 'MESA-');
        if (!idFormateado.startsWith('MESA-')) idFormateado = `MESA-${idFormateado.padStart(2, '0')}`; 

        const res = await fetch(`${API_URL}/api/mesas/${idFormateado}`);
        if (res.ok) {
          const data = await res.json();
          setDatosMesa(data);
          if (!data.notas_mantenimiento) setAceptaCondiciones(true);
        }

        const urlActiva = `${API_URL}/api/sesiones/activa/${idFormateado}`;
        const resActiva = await fetch(urlActiva);
        
        if (resActiva.ok) {
          const sesionRecuperada = await resActiva.json();
          if (sesionRecuperada) { 
            setIdSesion(sesionRecuperada.id);
            setSesionActual(sesionRecuperada);
            if (sesionRecuperada.estado_sesion === 'solicitada') {
              setEstado('esperando_admin');
            } else if (sesionRecuperada.estado_sesion === 'finalizada_alumno') {
              setEstado('finalizado');
            } else if (sesionRecuperada.estado_sesion === 'activa' && !sesionRecuperada.tiene_nip) {
              setEstado('formulario_entrada');
            } else {
              setEstado(sesionRecuperada.estado_sesion);
            }
          }
        }
      } catch (error) { 
        console.error("Error", error); 
      } finally { 
        setCargandoMesa(false); 
      }
    };
    cargarInfoMesa();
  }, [mesaId]);

  // Sincroniza la sesión con el servidor por SSE (canal solo de esta mesa) en
  // vez de sondear: espera de aprobación, sesión activa y revisión. Cada evento
  // (o reconexión) dispara una carga puntual del estado de la sesión.
  let idCanal = mesaId.toUpperCase().replace(/^MESA[_ ]/, 'MESA-');
  if (!idCanal.startsWith('MESA-')) idCanal = `MESA-${idCanal.padStart(2, '0')}`;
  const observando = Boolean(idSesion) && ['esperando_admin', 'activa', 'finalizado'].includes(estado);
  const { version: versionCanal } = useTiempoReal(observando ? `/api/eventos/mesa/${encodeURIComponent(idCanal)}` : null);

  useEffect(() => {
    if (!observando) return;
    let cancelado = false;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/sesiones/${idSesion}`);
        if (!res.ok || cancelado) return;
        const sesion = await res.json();
        setSesionActual(sesion);
        if (estado === 'esperando_admin') {
          if (sesion.estado_sesion === 'activa') setEstado('formulario_entrada');
          else if (['expirada', 'cerrada', 'cancelada'].includes(sesion.estado_sesion)) {
            setMensajeError('Tu solicitud ha sido cancelada o expiró.');
            setEstado('formulario');
          }
        } else if (sesion.estado_sesion === 'finalizada_alumno' && estado !== 'finalizado') {
          setEstado('finalizado');
        } else if (sesion.estado_sesion === 'cerrada') {
          window.location.reload();
        }
      } catch (error) {
        console.error(error);
      }
    })();
    return () => { cancelado = true; };
  }, [observando, estado, idSesion, versionCanal]);

  // Temporizador de 10 minutos visible y controlado por segundo en validación de equipo
  useEffect(() => {
    let timerExpulsion;
    let cuentaRegresiva;
    let timerInicial;

    if (estado === 'formulario_entrada') {
      // Cuenta contra una hora de fin fija; el primer tick (asíncrono) reinicia
      // el reloj a 10:00 al entrar en este estado.
      const fin = Date.now() + 600000;
      const tick = () => {
        const restante = Math.max(0, Math.ceil((fin - Date.now()) / 1000));
        setTiempoRestante(restante);
        if (restante === 0) clearInterval(cuentaRegresiva);
      };
      timerInicial = setTimeout(tick, 0);
      cuentaRegresiva = setInterval(tick, 1000);

      timerExpulsion = setTimeout(() => {
        toast.error("Tiempo límite de 10 minutos superado.");
        setTimeout(() => window.location.reload(), 1200);
      }, 600000); 
    }

    return () => {
      clearTimeout(timerExpulsion);
      clearTimeout(timerInicial);
      clearInterval(cuentaRegresiva);
    };
  }, [estado]);

  // Formatear segundos a MM:SS
  const formatearTiempo = (segundos) => {
    const mins = Math.floor(segundos / 60);
    const secs = segundos % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const timerHabilitadoEnMesa = mesaUsaTimer(datosMesa?.kit_accesorios);
  const minutosAntesEnMesa = leerMinutosAntesMesa(datosMesa?.kit_accesorios);

  // Libera automáticamente la sesión para pasar a modo revisión cuando llega el corte (:45 o :50)
  const pasarAModoRevisionAutomatico = useCallback(async () => {
    if (!idSesion || estado !== 'activa') return;
    try {
      await fetch(`${API_URL}/api/sesiones/${idSesion}/liberar`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nota_alumno: notaAlumno || `Cierre automático por corte de horario de clase (${minutosAntesEnMesa} min antes de finalizar el bloque).` }) 
      });
      setEstado('finalizado');
    } catch (error) {
      console.error('Error al pasar a revisión automática:', error);
    }
  }, [idSesion, estado, notaAlumno, minutosAntesEnMesa]);

  // Reloj de cuenta regresiva del bloque de 2 horas (8:00 a 18:00, corte 15 o 10 min antes del fin)
  useEffect(() => {
    if (!timerHabilitadoEnMesa) return;

    const tick = () => {
      const ahora = new Date();
      const info = calcularInfoCorteClase(ahora, minutosAntesEnMesa);
      setInfoClase(info);

      if (estado === 'activa' && sesionActual) {
        const inicioSesion = new Date(sesionActual.hora_entrada || sesionActual.created_at || ahora);
        const hInicio = inicioSesion.getHours();
        if (hInicio >= 8 && hInicio < 18) {
          const finHora = hInicio % 2 === 0 ? hInicio + 2 : hInicio + 1;
          const corteSesion = new Date(inicioSesion);
          corteSesion.setHours(finHora - 1, 60 - minutosAntesEnMesa, 0, 0);

          if (ahora >= corteSesion) {
            pasarAModoRevisionAutomatico();
          }
        }
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timerHabilitadoEnMesa, minutosAntesEnMesa, estado, sesionActual, pasarAModoRevisionAutomatico]);

  const handleSolicitar = async (e) => {
    e.preventDefault();
    setEstado('cargando');
    try {
      const res = await fetch(`${API_URL}/api/sesiones/solicitar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesa_id: datosMesa.id, nombre_alumno: form.nombre_alumno })
      });
      const datos = await res.json();
      if (!res.ok) throw new Error(datos.error);
      setIdSesion(datos.data.id);
      setSesionActual(datos.data);
      setEstado('esperando_admin');
    } catch (error) {
      setMensajeError(error.message);
      setEstado('formulario');
    }
  };

  const handleEntradaSubmit = async (e) => {
    e.preventDefault();
    if (formEntrada.nip.length !== 4) return toast.error("El NIP debe ser exactamente de 4 dígitos.");
    
    setEstado('cargando');
    try {
      const res = await fetch(`${API_URL}/api/sesiones/${idSesion}/entrada`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre_profesor: formEntrada.nombre_profesor,
          materia: formEntrada.materia,
          osc1: formEntrada.osc1,
          osc2: formEntrada.osc2,
          mult1: formEntrada.mult1,
          mult2: formEntrada.mult2,
          nip: formEntrada.nip
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'No se pudo registrar la entrada.');
      const registroActualizado = json?.data?.[0] || { ...sesionActual, tiene_nip: true, hora_entrada: new Date().toISOString() };
      
      setSesionActual(registroActualizado); 
      setDesbloqueado(true); 
      setEstado('activa');
    } catch (error) { 
      toast.error(error.message); 
      setEstado('formulario_entrada'); 
    }
  };

  const handleLiberar = async () => {
    if (!window.confirm('¿Finalizar práctica?')) return;
    setEstado('cargando');
    try {
      await fetch(`${API_URL}/api/sesiones/${idSesion}/liberar`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nota_alumno: notaAlumno }) 
      });
      setEstado('finalizado');
    } catch (error) { 
      toast.error(error.message); 
      setEstado('activa'); 
    }
  };

  // Renderizador del banner del contador de clase (visible si la mesa tiene activo el timer y estamos entre 8:00 y 18:00)
  const renderContadorClase = () => {
    if (!timerHabilitadoEnMesa || !infoClase) return null;
    const urgente = infoClase.segundosRestantes <= 600; // Últimos 10 min en rojo
    return (
      <div
        style={{
          background: urgente ? '#fef2f2' : '#eff6ff',
          border: `1.5px solid ${urgente ? '#f87171' : '#93c5fd'}`,
          padding: '0.85rem 1.1rem',
          borderRadius: '10px',
          marginBottom: '1.25rem',
          textAlign: 'center'
        }}
      >
        <span style={{ fontSize: '0.75rem', fontWeight: 800, color: urgente ? '#991b1b' : '#1e40af', display: 'inline-flex', alignItems: 'center', gap: '6px', letterSpacing: '0.5px' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          TIEMPO RESTANTE DE LA SESIÓN (BLOQUE {infoClase.bloqueTexto})
        </span>
        <span style={{ fontSize: '1.8rem', fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', fontWeight: 800, color: urgente ? '#dc2626' : '#1e3a8a', display: 'block', margin: '0.2rem 0' }}>
          {formatearCuentaRegresiva(infoClase.segundosRestantes)}
        </span>
        <span style={{ fontSize: '0.78rem', color: '#475569' }}>
          La sesión pasará automáticamente a <strong>Revisión</strong> a las <strong>{infoClase.horaCorteTexto} hrs</strong> ({infoClase.minutosAntes} min antes del fin de clase).
        </span>
      </div>
    );
  };

  if (estado === 'finalizado') return (
    <div className={styles.pantallaCompleta}>
      <div className={styles.tarjetaCentrada}>
        <div className={styles.iconoGrande} style={{ color: '#059669' }} aria-hidden="true">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
        </div>
        <h3 className={styles.tituloCentrado}>Práctica en Modo Revisión</h3>
        <p className={styles.textoSecundario}>
          Mesa {mesaId.replace(/MESA[-_ ]?/i, '')} lista para revisión del administrador. Una vez liberada quedará disponible para el siguiente bloque de clase.
        </p>
      </div>
    </div>
  );

  if (estado === 'activa') {
    if (!desbloqueado) {
      return (
        <div className={styles.pantallaCompleta}>
          <div className={styles.tarjetaCentrada}>
            <div className={styles.iconoGrande} style={{ color: '#1e3a5f' }} aria-hidden="true">
              <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
            <h3 className={styles.tituloCentrado}>Mesa Protegida</h3>
            {renderContadorClase()}
            <p className={styles.textoSecundario}>Ingresa el NIP de tu equipo para retomar la práctica.</p>
            <input 
              type="password" 
              maxLength="4" 
              placeholder="****" 
              value={nipIntento} 
              onChange={(e) => setNipIntento(e.target.value.replace(/\D/g, ''))}
              className={styles.inputNip}
            />
            {errorNip && <p className={styles.errorText}>{errorNip}</p>}
            <button 
              className={styles.btnSubmit} 
              onClick={async () => {
                try {
                  const res = await fetch(`${API_URL}/api/sesiones/${idSesion}/verificar-nip`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ nip: nipIntento })
                  });
                  const json = await res.json().catch(() => ({}));
                  if (res.ok) {
                    setDesbloqueado(true);
                    setErrorNip('');
                  } else if (res.status === 429) {
                    setErrorNip(`Demasiados intentos. Espera ${Math.ceil((json.reintentar_en_segundos || 300) / 60)} min.`);
                    setNipIntento('');
                  } else {
                    setErrorNip('NIP Incorrecto. Intenta de nuevo.');
                    setNipIntento('');
                  }
                } catch {
                  setErrorNip('No se pudo verificar el NIP. Revisa tu conexión.');
                }
              }}
            >
              Desbloquear Mesa
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className={styles.pantallaCompleta}>
        <div className={styles.tarjetaCentrada}>
          <div className={styles.iconoGrande} style={{ color: '#2563eb' }} aria-hidden="true">
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
          </div>
          <h3 className={styles.tituloCentrado}>Sesión en Curso</h3>
          {renderContadorClase()}
          <div className={styles.seccionObservaciones}>
            <label className={styles.labelForm}>
              Observaciones durante la práctica (Opcional):
            </label>
            <textarea 
              value={notaAlumno} 
              onChange={(e)=>setNotaAlumno(e.target.value)} 
              placeholder="Ej. El generador dejó de dar señal..." 
              className={styles.textareaForm}
            />
            <button onClick={handleLiberar} className={styles.btnPeligro}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: '8px' }}>
                <circle cx="12" cy="12" r="10" />
                <rect x="9" y="9" width="6" height="6" />
              </svg>
              Terminar Práctica
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (estado === 'esperando_admin') return (
    <div className={styles.pantallaCompleta}>
      <div className={styles.tarjetaCentrada}>
        <div className={styles.iconoGrande} style={{ color: '#b45309' }} aria-hidden="true">
          <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        </div>
        <h3 className={styles.tituloCentrado}>Petición Enviada</h3>
        {renderContadorClase()}
        <p className={styles.textoSecundario}>Por favor, dirígete con el administrador para que asigne tu mesa.</p>
      </div>
    </div>
  );

  if (estado === 'formulario_entrada') return (
    <div className={styles.pantallaCompleta}>
      <div className={styles.tarjetaAncha}>
        <div className={styles.headerFormulario} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1>Validación de Equipo</h1>
            <p>Prueba los accesorios antes de iniciar.</p>
          </div>
          {/* Visualizador del contador regresivo de validación (10 min) */}
          <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.5rem 1rem', borderRadius: '8px', textAlign: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: '#1e40af', display: 'block', fontWeight: 'bold' }}>TIEMPO P/ VALIDAR</span>
            <span style={{ fontSize: '1.25rem', fontFamily: 'monospace', fontWeight: 'bold', color: tiempoRestante < 60 ? '#dc2626' : '#1e3a8a' }}>
              {formatearTiempo(tiempoRestante)}
            </span>
          </div>
        </div>

        {renderContadorClase()}
        
        <form onSubmit={handleEntradaSubmit} className={styles.formulario}>
          <div className={styles.filaInputs}>
            <div className={styles.inputGroup}>
              <label className={styles.labelForm}>Profesor Titular:</label>
              <input 
                type="text" 
                value={formEntrada.nombre_profesor} 
                onChange={(e)=>setFormEntrada({...formEntrada, nombre_profesor: e.target.value})} 
                placeholder="Ej. Ing. Contreras" 
                required 
                className={styles.inputGeneral}
              />
            </div>
            <div className={styles.inputGroup}>
              <label className={styles.labelForm}>Materia:</label>
              <input 
                type="text" 
                value={formEntrada.materia} 
                onChange={(e)=>setFormEntrada({...formEntrada, materia: e.target.value})} 
                placeholder="Ej. Mediciones" 
                required 
                className={styles.inputGeneral}
              />
            </div>
          </div>

          <h3 className={styles.subtituloForm}>Osciloscopio (Prueba de Onda Cuadrada)</h3>
          <div className={styles.gridVerificacion}>
            <label className={styles.checkboxCard}>
              <input type="checkbox" checked={formEntrada.osc1} onChange={(e)=>setFormEntrada({...formEntrada, osc1: e.target.checked})} />
              <span>Osc 1 (Punta 1 OK)</span>
            </label>
            <label className={styles.checkboxCard}>
              <input type="checkbox" checked={formEntrada.osc2} onChange={(e)=>setFormEntrada({...formEntrada, osc2: e.target.checked})} />
              <span>Osc 2 (Punta 2 OK)</span>
            </label>
          </div>

          <h3 className={styles.subtituloForm}>Multímetros (Prueba de Continuidad)</h3>
          <div className={styles.gridVerificacion}>
            <label className={styles.checkboxCard}>
              <input type="checkbox" checked={formEntrada.mult1} onChange={(e)=>setFormEntrada({...formEntrada, mult1: e.target.checked})} />
              <span>Multímetro 1 OK</span>
            </label>
            <label className={styles.checkboxCard}>
              <input type="checkbox" checked={formEntrada.mult2} onChange={(e)=>setFormEntrada({...formEntrada, mult2: e.target.checked})} />
              <span>Multímetro 2 OK</span>
            </label>
          </div>
          
          <div className={styles.cajaNipCreacion}>
            <label className={styles.labelNipCreacion}>
              Crea un NIP de 4 dígitos (Para compartir con tu equipo):
            </label>
            <input 
              type="text" 
              maxLength="4" 
              placeholder="Ej. 1234" 
              value={formEntrada.nip} 
              onChange={(e)=>setFormEntrada({...formEntrada, nip: e.target.value.replace(/\D/g, '')})} 
              required 
              className={styles.inputNipCreacion}
            />
          </div>
          
          <button type="submit" className={styles.btnSubmitForm}>Comenzar Práctica</button>
        </form>
      </div>
    </div>
  );

  if (estado === 'cargando') return (
    <div className={styles.pantallaCompleta}>
      <div style={{ textAlign: 'center' }} role="status">
        <div className={styles.iconoGrande} style={{ color: '#2563eb', marginBottom: '1rem' }} aria-hidden="true">
          <svg className={styles.spinnerIcon} width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="2" x2="12" y2="6" />
            <line x1="12" y1="18" x2="12" y2="22" />
            <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
            <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
            <line x1="2" y1="12" x2="6" y2="12" />
            <line x1="18" y1="12" x2="22" y2="12" />
            <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
            <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
          </svg>
        </div>
        <h3 style={{ color: '#1e3a5f', fontFamily: 'var(--font-mono)', letterSpacing: '2px', margin: 0 }}>PROCESANDO...</h3>
        <p className={styles.textoCargando} style={{ padding: '0', marginTop: '0.5rem' }}>Por favor espera</p>
      </div>
    </div>
  );

  const kitArray = datosMesa?.kit_accesorios
    ? Object.entries(datosMesa.kit_accesorios)
        .filter(([key]) => !key.startsWith('_'))
        .map(([, val]) => val)
    : [];

  return (
    <div className={styles.pantallaCompleta}>
      <div className={styles.tarjetaAncha}>
        
        <div className={styles.headerPrincipal}>
          <h1>LabControl UG</h1>
          <span className={styles.badgeMesa}>
            Mesa {datosMesa?.numero_mesa || mesaId.replace(/MESA[-_ ]?/i, '')}
          </span>
        </div>

        {cargandoMesa ? (
          <p className={styles.textoCargando}>Cargando inventario...</p>
        ) : (
          <>
            {renderContadorClase()}

            <h3 className={styles.seccionTitulo}>Equipamiento Principal</h3>
            <div className={styles.gridEquipo}>
              <EquipoCard equipo={datosMesa?.osciloscopio} tipo="Osciloscopio" />
              <EquipoCard equipo={datosMesa?.generador} tipo="Generador" />
              <EquipoCard equipo={datosMesa?.fuente} tipo="Fuente" />
              <EquipoCard equipo={datosMesa?.multimetro1} tipo="Multímetro 1" />
              <EquipoCard equipo={datosMesa?.multimetro2} tipo="Multímetro 2" />
            </div>

            <h3 className={styles.seccionTitulo}>Kit de Accesorios Asignado</h3>
            {kitArray.length > 0 ? (
              <ul className={styles.listaKit}>
                {kitArray.map((item, index) => (
                  <li key={index} className={styles.itemKit}>
                    <span className={styles.itemKitNombre}>{item.nombre}</span>
                    <span className={styles.itemCantidad}>x{item.cantidad_ideal}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.kitVacio}>No hay kit registrado en esta mesa.</p>
            )}

            {datosMesa?.notas_mantenimiento && (
              <div className={styles.cajaAlerta}>
                <p className={styles.alertaTexto}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: '6px' }}>
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                  <strong>Nota de Laboratorio:</strong> {datosMesa.notas_mantenimiento}
                </p>
                <label className={styles.alertaCheckbox}>
                  <input 
                    type="checkbox" 
                    checked={aceptaCondiciones} 
                    onChange={(e)=>setAceptaCondiciones(e.target.checked)}
                  /> 
                  Acepto usar la mesa en estas condiciones.
                </label>
              </div>
            )}

            {mensajeError && <div className={styles.errorMsg}>{mensajeError}</div>}

            <h3 className={styles.seccionTituloFinal}>Registro de Alumno</h3>
            <form onSubmit={handleSolicitar} className={styles.formularioRegistro}>
              <div className={styles.inputGroup}>
                <label className={styles.labelForm}>Tu Nombre Completo</label>
                <input 
                  type="text" 
                  placeholder="Ej. Juan Pérez" 
                  value={form.nombre_alumno} 
                  onChange={(e)=>setForm({nombre_alumno: e.target.value})} 
                  required 
                  className={styles.inputGeneral}
                />
              </div>
              <button 
                type="submit" 
                className={styles.btnSubmitRegistro} 
                disabled={!form.nombre_alumno || (!aceptaCondiciones && datosMesa?.notas_mantenimiento)}
              >
                Solicitar Mesa
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
