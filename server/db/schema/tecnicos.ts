import { pgTable, serial, text, integer, timestamp, jsonb } from 'drizzle-orm/pg-core'

// Tabla de técnicos
export const tecnicos = pgTable('tecnicos', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
})