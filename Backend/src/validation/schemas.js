import { z } from 'zod';

// Zod descarta por defecto las claves desconocidas (.strip): es la lista
// blanca contra asignación masiva.

export const ESTADOS_SESION = [
  'solicitada', 'esperando_admin', 'activa', 'en_uso',
  'finalizada_alumno', 'cerrada', 'cancelada', 'expirada'
];
export const TIPOS_EQUIPO = ['osciloscopio', 'fuente', 'generador', 'multimetro'];
export const ROLES = ['admin', 'super_admin'];

// Identificador genérico (uuid, MESA-01...): solo caracteres seguros y corto.
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Identificador inválido');
const texto = (max) => z.string().trim().max(max);
const textoObligatorio = (max) => z.string().trim().min(1, 'Obligatorio').max(max);
const bool = z.boolean();
const uuidNulo = z.string().uuid().nullable();

// ---- params ----
export const paramsId = z.object({ id });
export const paramsMesaId = z.object({ mesa_id: id });

// ---- query ----
export const querySesiones = z.object({
  estado: z.enum(ESTADOS_SESION).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  mesa_id: texto(20).optional(),
  semestre: texto(40).optional(),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD').optional()
});

const fechaReal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD')
  .refine((v) => { const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v); }, 'Fecha inexistente');
export const queryBitacoraPdf = z.object({
  desde: fechaReal,
  hasta: fechaReal,
  mesa_id: texto(20).optional(),
  estado: z.enum(ESTADOS_SESION).optional()
}).refine((q) => q.desde <= q.hasta, { path: ['hasta'], message: 'hasta debe ser igual o posterior a desde' });

// ---- sesiones ----
export const solicitarSesion = z.object({
  mesa_id: id,
  nombre_alumno: textoObligatorio(100)
});

export const entradaSesion = z.object({
  nombre_profesor: texto(100).optional(),
  materia: texto(100).optional(),
  osc1: bool.optional(),
  osc2: bool.optional(),
  mult1: bool.optional(),
  mult2: bool.optional(),
  nip: z.string().regex(/^[0-9]{4}$/, 'El NIP debe ser de exactamente 4 dígitos.')
});

export const verificarNipSesion = z.object({
  nip: z.string().regex(/^[0-9]{4}$/, 'El NIP debe ser de exactamente 4 dígitos.')
});

export const liberarSesion = z.object({
  nota_alumno: texto(1000).nullable().optional()
});

export const finalizarSesion = z.object({
  osc1: bool.optional(),
  osc2: bool.optional(),
  mult1: bool.optional(),
  mult2: bool.optional(),
  nota_admin: texto(1000).nullable().optional()
});

// ---- mesas ----
const camposMesa = {
  numero_mesa: z.number().int().min(1).max(9999),
  kit_accesorios: z.record(z.string().max(100), z.any()),
  notas_mantenimiento: texto(1000).nullable(),
  osciloscopio_id: uuidNulo,
  generador_id: uuidNulo,
  fuente_id: uuidNulo,
  multimetro1_id: uuidNulo,
  multimetro2_id: uuidNulo
};

export const crearMesa = z.object({
  id: z.string().regex(/^MESA-[0-9]{2,}$/, 'Formato MESA-NN'),
  ...camposMesa,
  kit_accesorios: camposMesa.kit_accesorios.optional(),
  notas_mantenimiento: camposMesa.notas_mantenimiento.optional(),
  osciloscopio_id: uuidNulo.optional(),
  generador_id: uuidNulo.optional(),
  fuente_id: uuidNulo.optional(),
  multimetro1_id: uuidNulo.optional(),
  multimetro2_id: uuidNulo.optional()
});

export const actualizarMesa = z.object(camposMesa).partial();

// ---- modelos ----
const camposModelo = {
  nombre_modelo: textoObligatorio(100),
  marca: texto(100).nullable(),
  tipo_equipo: z.enum(TIPOS_EQUIPO),
  imagen_url: z.string().trim().max(500).nullable()
};
export const crearModelo = z.object({
  nombre_modelo: camposModelo.nombre_modelo,
  tipo_equipo: camposModelo.tipo_equipo,
  marca: camposModelo.marca.optional(),
  imagen_url: camposModelo.imagen_url.optional()
});
export const actualizarModelo = z.object(camposModelo).partial();

// ---- admins ----
export const crearAdmin = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(72),
  nombre_completo: textoObligatorio(100),
  rol: z.enum(ROLES).optional()
});

export const actualizarAdmin = z.object({
  nombre_completo: textoObligatorio(100).optional(),
  rol: z.enum(ROLES).optional(),
  firma_url: z.string().trim().max(500).nullable().optional()
});
