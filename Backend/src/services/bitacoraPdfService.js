import PDFDocument from 'pdfkit';

const TZ = 'America/Mexico_City';
const FOLIO_CADA = 10;
const MAX_FIRMA_BYTES = 512 * 1024;
const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX', { timeZone: TZ }) : '--');
const hora = (v) => (v ? new Date(v).toLocaleTimeString('es-MX', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '--:--');

// La firma es una URL guardada por el admin: solo se descarga si pertenece al
// origen de Supabase (evita SSRF). Cualquier fallo devuelve null y el PDF sale sin firma.
export async function descargarFirma(url) {
  try {
    if (!url || !process.env.SUPABASE_URL) return null;
    const u = new URL(url);
    if (u.origin !== new URL(process.env.SUPABASE_URL).origin) return null;
    const r = await fetch(u, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length <= MAX_FIRMA_BYTES ? buf : null;
  } catch {
    return null;
  }
}

const COLS = [
  ['Folio', 40], ['Fecha', 62], ['Mesa', 56], ['Alumno', 190], ['Materia', 120],
  ['Entrada', 50], ['Salida', 50], ['Estado', 100]
];
const ANCHO = COLS.reduce((a, [, w]) => a + w, 0);
const ALTO_FILA = 18;

// Devuelve un Buffer con el PDF. `firma` es un Buffer PNG/JPEG o null.
export function generarBitacoraPdf({ sesiones, desde, hasta, mesaId, admin, firma, generadoEn = new Date() }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', layout: 'landscape', margin: 36, bufferPages: true });
    const partes = [];
    doc.on('data', (c) => partes.push(c));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);

    const x0 = doc.page.margins.left;
    const limiteY = doc.page.height - doc.page.margins.bottom - 60; // reserva el pie y la firma

    const encabezadoTabla = () => {
      let x = x0;
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(9);
      doc.rect(x0, y - 3, ANCHO, ALTO_FILA).fill('#e2e8f0').fillColor('#000');
      for (const [t, w] of COLS) { doc.text(t, x + 3, y, { width: w - 6, lineBreak: false }); x += w; }
      doc.y = y + ALTO_FILA;
      doc.font('Helvetica').fontSize(9);
    };

    doc.font('Helvetica-Bold').fontSize(14).text('UNIVERSIDAD DE GUANAJUATO', { align: 'center' });
    doc.fontSize(11).text('DIVISIÓN DE INGENIERÍAS DEL CAMPUS IRAPUATO-SALAMANCA (DICIS)', { align: 'center' });
    doc.text('Laboratorio de Electrónica - Bitácora de sesiones', { align: 'center' });
    doc.moveDown(0.5).font('Helvetica').fontSize(10)
      .text(`Periodo: ${desde} al ${hasta}${mesaId ? `   Mesa: ${mesaId}` : ''}   Registros: ${sesiones.length}`, { align: 'center' });
    doc.moveDown();

    encabezadoTabla();
    sesiones.forEach((s, i) => {
      if (doc.y + ALTO_FILA > limiteY) { doc.addPage(); encabezadoTabla(); }
      const y = doc.y;
      const celdas = [
        String(Math.floor(i / FOLIO_CADA) + 1).padStart(2, '0'), fecha(s.created_at), s.mesa_id ?? '',
        s.nombre_alumno ?? '', s.materia ?? '-', hora(s.hora_entrada), hora(s.hora_salida), s.estado_sesion ?? ''
      ];
      let x = x0;
      celdas.forEach((t, c) => {
        doc.text(t, x + 3, y, { width: COLS[c][1] - 6, height: ALTO_FILA - 4, ellipsis: true, lineBreak: false });
        x += COLS[c][1];
      });
      doc.moveTo(x0, y + ALTO_FILA - 3).lineTo(x0 + ANCHO, y + ALTO_FILA - 3).strokeColor('#cbd5e1').stroke();
      doc.y = y + ALTO_FILA;
    });
    if (sesiones.length === 0) doc.text('Sin registros en el periodo seleccionado.', x0, doc.y + 4);

    // Firma del admin en turno al final del contenido
    if (doc.y + 70 > limiteY + 60) doc.addPage();
    const yFirma = doc.y + 12;
    if (firma) {
      try { doc.image(firma, x0, yFirma, { fit: [140, 45] }); } catch { /* imagen no soportada: sin firma */ }
    }
    doc.moveTo(x0, yFirma + 48).lineTo(x0 + 180, yFirma + 48).strokeColor('#000').stroke();
    doc.fontSize(9).text(admin?.nombre_completo || 'Administrador en turno', x0, yFirma + 51, { lineBreak: false });

    // Pie con fecha de generación y número de página en todas las páginas
    const { count } = doc.bufferedPageRange();
    for (let p = 0; p < count; p++) {
      doc.switchToPage(p);
      doc.page.margins.bottom = 0; // sin esto, escribir en el pie crea una página nueva
      doc.fontSize(8).fillColor('#475569').text(
        `Generado el ${generadoEn.toLocaleString('es-MX', { timeZone: TZ })} - Página ${p + 1} de ${count}`,
        x0, doc.page.height - 30, { width: ANCHO, align: 'center', lineBreak: false }
      );
    }
    doc.end();
  });
}
