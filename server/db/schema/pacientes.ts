import { pgTable, serial, text, integer } from 'drizzle-orm/pg-core'
import { createInsertSchema, createSelectSchema } from 'drizzle-zod'

// Esquema de la Base de Datos con Drizzle
export const pacientes = pgTable('pacientes', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  edad: integer('edad'),
  Direccion: text('direccion')
})

// Esquemas de Validación Automáticos con Zod
export const insertPacientesSchema = createInsertSchema(pacientes)
export const selectPacientesSchema = createSelectSchema(pacientes)
