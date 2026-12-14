import { sesionService } from '../services/sesionService.js';
import { supabase } from '../config/supabase.js';
import { ocultarNip } from '../services/nipService.js';
import { publicarEvento } from '../services/eventosService.js';
import { sesionRepository } from '../repositories/sesionRepository.js';
import { generarBitacoraPdf, descargarFirma } from '../services/bitacoraPdfService.js';
import { responderError } from '../middlewares/errorHandler.js';

export const sesionController = {
  async solicitar(req, res) {
    try {
      const sesion = await sesionService.solicitarMesa(req.body);

      res.status(201).json({
        mensaje: 'Petición enviada al administrador',
        data: ocultarNip(sesion)
      });
    } catch (error) {
      responderError(res, error, 400);
    }
  },

  async aprobar(req, res) {
    try {
      const sesion = await sesionService.aprobarSesion(req.params.id);

      res.status(200).json({
        mensaje: 'Sesión aprobada, mesa ocupada',
        data: ocultarNip(sesion)
      });
    } catch (error) {
      responderError(res, error, 400);
    }
  },

  // Registra la información inicial de la sesión y del equipo utilizado
  async registrarEntrada(req, res) {
    try {
      const { id } = req.params;
      const {
        nombre_profesor,
        materia,
        osc1,
        osc2,
        mult1,
        mult2,
        nip
      } = req.body;

      const sesion = await sesionService.registrarEntradaAlumno(id, {
        nombre_profesor, materia, osc1, osc2, mult1, mult2, nip
      });

      res.status(200).json({
        mensaje: 'Entrada registrada',
        data: [ocultarNip(sesion)]
      });
    } catch (error) {
      responderError(res, error, 500);
    }
  },

  async liberar(req, res) {
    try {
      const { nota_alumno } = req.body;

      const sesion = await sesionService.solicitarLiberacion(
        req.params.id,
        nota_alumno
      );

      res.status(200).json({
        mensaje: 'Mesa liberada por el alumno',
        data: ocultarNip(sesion)
      });
    } catch (error) {
      responderError(res, error, 400);
    }
  },

  // Cierra la sesión y libera la mesa asociada
  async finalizar(req, res) {
    try {
      const { id } = req.params;
      const {
        osc1,
        osc2,
        mult1,
        mult2,
        nota_admin
      } = req.body;

      const horaActual = new Date().toISOString();

      const { data: sesionData, error: sesionError } = await supabase
        .from('sesiones_laboratorio')
        .update({
          estado_sesion: 'cerrada',
          admin_id: req.admin.id,
          nota_admin: nota_admin || null,
          hora_salida: horaActual,
          osc1_salida: osc1,
          osc2_salida: osc2,
          mult1_salida: mult1,
          mult2_salida: mult2
        })
        .eq('id', id)
        .select();

      if (sesionError) {
        throw sesionError;
      }

      if (sesionData && sesionData.length > 0) {
        const idDeLaMesa = sesionData[0].mesa_id;

        await supabase
          .from('mesas')
          .update({ estado_actual: 'disponible' })
          .eq('id', idDeLaMesa);

        publicarEvento('sesion', { mesa_id: idDeLaMesa, estado: sesionData[0].estado_sesion });
        publicarEvento('mesa', { mesa_id: idDeLaMesa, estado: 'disponible' });
      }

      res.status(200).json({
        mensaje: 'Sesión forzada a cierre y mesa liberada',
        data: ocultarNip(sesionData)
      });
    } catch (error) {
      console.error('Error al forzar el cierre:', error);
      responderError(res, error, 500);
    }
  },

  async obtenerUna(req, res) {
    try {
      const sesion = await sesionService.obtenerSesion(req.params.id);

      res.status(200).json(ocultarNip(sesion));
    } catch (error) {
      responderError(res, error, 404);
    }
  },

  async obtenerSesiones(req, res) {
    try {
      const { estado, page: pageNum, limit: limitNum, mesa_id, semestre, fecha } = req.validQuery;
      const resultado = await sesionService.obtenerSesiones(estado, pageNum, limitNum, mesa_id, semestre, fecha);

      if (pageNum && limitNum) {
        const totalPaginas = Math.max(1, Math.ceil((resultado.count || 0) / limitNum));
        const folio = Math.max(1, totalPaginas - pageNum + 1);
        res.status(200).json({
          registros: ocultarNip(resultado.data),
          totalRegistros: resultado.count,
          paginaActual: pageNum,
          totalPaginas,
          folio
        });
      } else {
        res.status(200).json(ocultarNip(resultado.data));
      }
    } catch (error) {
      responderError(res, error, 500);
    }
  },

  // Exporta la bitácora del rango como PDF, firmada por el admin que la genera
  async exportarBitacoraPdf(req, res) {
    try {
      const q = req.validQuery;
      const sesiones = await sesionRepository.obtenerParaBitacora(q);
      const { data: perfil } = await supabase
        .from('perfiles_admin')
        .select('nombre_completo, firma_url')
        .eq('id', req.admin.id)
        .maybeSingle();
      const pdf = await generarBitacoraPdf({
        sesiones, desde: q.desde, hasta: q.hasta, mesaId: q.mesa_id,
        admin: perfil, firma: await descargarFirma(perfil?.firma_url)
      });

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="bitacora_${q.desde}_${q.hasta}.pdf"`,
        'Cache-Control': 'no-store'
      });
      res.status(200).send(pdf);
    } catch (error) {
      responderError(res, error, 500);
    }
  },

  // Devuelve la sesión activa asociada a una mesa, si existe
  async obtenerActivaPorMesa(req, res) {
    try {
      const { mesa_id } = req.params;

      const { data, error } = await supabase
        .from('sesiones_laboratorio')
        .select('*')
        .eq('mesa_id', mesa_id)
        .in('estado_sesion', ['solicitada', 'esperando_admin', 'activa', 'en_uso', 'finalizada_alumno'])
        .maybeSingle();

      if (error) {
        throw error;
      }

      res.status(200).json(ocultarNip(data));
    } catch (error) {
      responderError(res, error, 500);
    }
  },

  async verificarNip(req, res) {
    try {
      const resultado = await sesionService.verificarNip(req.params.id, req.body?.nip);
      res.status(200).json(resultado);
    } catch (error) {
      if (!Number.isInteger(error.status)) return responderError(res, error, 404);
      if (error.status === 429) res.set('Retry-After', String(error.reintentar_en_segundos));
      res.status(error.status).json({
        error: error.message,
        ...(error.intentos_restantes !== undefined && { intentos_restantes: error.intentos_restantes }),
        ...(error.reintentar_en_segundos !== undefined && { reintentar_en_segundos: error.reintentar_en_segundos })
      });
    }
  }
};