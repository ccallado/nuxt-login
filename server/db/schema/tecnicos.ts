import { pgTable, serial, text } from 'drizzle-orm/pg-core'
import { auditoria, borradoLogico } from '../auditoria'

// Tabla de técnicos
export const tecnicos = pgTable('tecnicos', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  ...auditoria(),
  ...borradoLogico()
})
