import { API_URL } from '../config/api';

// Mismo criterio de rango que el filtro de semestre del backend (UTC, por mes).
export const rangoDeFiltros = (semestre, fecha) => {
  if (fecha) return { desde: fecha, hasta: fecha };
  const m = semestre?.toUpperCase().match(/(ENERO\s*-\s*JUNIO|AGOSTO\s*-\s*DICIEMBRE)\s+(\d{4})/);
  if (!m) return null;
  return m[1].startsWith('ENERO')
    ? { desde: `${m[2]}-01-01`, hasta: `${m[2]}-06-30` }
    : { desde: `${m[2]}-07-01`, hasta: `${m[2]}-12-31` };
};

// Descarga el PDF con el token (un <a href> no puede enviar Authorization).
export async function exportarBitacoraPdf({ token, semestre, fecha, mesaId }) {
  const rango = rangoDeFiltros(semestre, fecha);
  if (!rango) throw new Error('Selecciona un semestre o una fecha válida');
  const params = new URLSearchParams({ ...rango, estado: 'cerrada' });
  if (mesaId) params.set('mesa_id', mesaId);

  const res = await fetch(`${API_URL}/api/sesiones/bitacora.pdf?${params}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    const cuerpo = await res.json().catch(() => ({}));
    throw new Error(cuerpo.error || 'No se pudo generar el PDF');
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `bitacora_${rango.desde}_${rango.hasta}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
