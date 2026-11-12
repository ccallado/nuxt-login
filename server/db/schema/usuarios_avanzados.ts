// Esquema de la Base de Datos con Drizzle - Tabla Avanzada de Usuarios
// Esta tabla extiende la lógica de autenticación SAP con campos adicionales

import { pgTable, serial, text, integer, timestamp, jsonb } from 'drizzle-orm/pg-core'

// Importamos el esquema de usuarios para las claves foráneas
import { users } from '../schema'
// Importar el esquema de técnicos para la FK
import { tecnicos } from './tecnicos'

// Tabla avanzada de usuarios con campos adicionales para el sistema SAP
// Incluye información adicional relevante para la integración SAP

export const usuariosAvanzados = pgTable('usuarios_avanzados', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  email: text('email').notNull().unique(),
  password: text(), // Opcional (para usuarios OAuth)
  avatar: text(),
  nombreReal: text('nombre_real').notNull(),
  biografia: text(),
  fechaCreacion: timestamp('fecha_creacion').notNull().defaultNow(),
  fechaActualizacion: timestamp('fecha_actualizacion').notNull().defaultNow(),
  estado: text('estado').default('activo').notNull(),
  nivelAcceso: integer('nivel_acceso').default(1).notNull(),
  rolesSAP: text('roles_sap').notNull(),
  metadatosSAP: jsonb('metadatos_sap').$type<{
    autobody?: string,
    organizacion?: string,
    departamento?: string
  }>(),
  lastLogin: timestamp('ultimo_inicio_sesion').notNull().defaultNow(),
  sessionsCount: integer('cantidad_sesiones').notNull().default(0),
  createdBy: integer('creado_por').references(() => users.id, { onDelete: 'cascade' }),
  updatedBy: integer('actualizado_por').references(() => users.id, { onDelete: 'cascade' }),
  // ✅ NUEVO: FK a la tabla técnicos (id)
  metadata: jsonb('metadata').$type<{
    tags?: string[],
    notas?: string,
    configuracion?: object
  }>()
})
