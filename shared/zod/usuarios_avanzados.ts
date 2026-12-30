// Esquemas Zod para la tabla usuarios_avanzados
// Estos esquemas se utilizan para validar datos de entrada y salida

import { z } from 'zod'

export const usuariosAvanzadosInsertSchema = z.object({
  nombre: z.string().min(1, 'El nombre es obligatorio').max(255),
  email: z.string().email('Email inválido'),
  password: z.string().optional(),
  avatar: z.string().optional(),
  nombreReal: z.string().min(1, 'El nombre real es obligatorio').max(255),
  biografia: z.string().max(1000, 'La biografía es demasiado larga').optional(),
  estado: z.enum(['activo', 'inactivo', 'suspendido']).default('activo'),
  nivelAcceso: z.number().int().min(1).max(3).default(1),
  rolesSAP: z.string().default(''),
  metadatosSAP: z.object({
    autobody: z.string().optional(),
    organizacion: z.string().optional(),
    departamento: z.string().optional()
  }).optional(),
  lastLogin: z.string().optional(),
  sessionsCount: z.number().int().nonnegative().default(0),
  createdBy: z.number().int().optional(),
  metadata: z.object({
    tags: z.array(z.string()).optional(),
    notas: z.string().optional(),
    configuracion: z.record(z.string(), z.unknown()).optional()
  }).optional()
})

export const usuariosAvanzadosSelectSchema = usuariosAvanzadosInsertSchema.extend({
  id: z.number().int(),
  fechaCreacion: z.date().optional(),
  modificadoPor: z.number().int().nullable().optional(),
  fechaModificacion: z.date().nullable().optional()
})

export type UsuariosAvanzadosInsert = z.output<typeof usuariosAvanzadosInsertSchema>
export type UsuariosAvanzadosSelect = z.output<typeof usuariosAvanzadosSelectSchema>
