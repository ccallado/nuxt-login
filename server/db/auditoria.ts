// Columnas de auditoría que llevan todas las tablas. Las rellenan los triggers de PostgreSQL
// (función auditoria_sello, migración 0010) con el usuario que hace la modificación (app.usuario_id,
// ver conUsuario en server/utils/bloqueos.ts); sin usuario (procesos internos, seed) quedan a NULL = «sistema».
//   creado_por / fecha_creacion          → al crear el registro
//   modificado_por / fecha_modificacion  → en cada modificación real (si solo cambian sellos técnicos, no)
// Cada cambio queda además en historial_cambios (función auditoria_historial).
import { integer, timestamp } from 'drizzle-orm/pg-core'

export function auditoria() {
  return {
    creadoPor: integer('creado_por'),
    fechaCreacion: timestamp('fecha_creacion', { withTimezone: true }).defaultNow(),
    modificadoPor: integer('modificado_por'),
    fechaModificacion: timestamp('fecha_modificacion', { withTimezone: true })
  }
}

/** Solo las de modificación: para tablas que ya tenían su propio creado_por y fecha_creacion. */
export function auditoriaModificacion() {
  const { modificadoPor, fechaModificacion } = auditoria()
  return { modificadoPor, fechaModificacion }
}

/**
 * Borrado lógico (tablas de datos): borrar un registro lo marca para borrar en vez de eliminarlo.
 * fecha_borrado NULL = vivo. Los marcados solo se ven en los listados con el pin «Marcados para borrar»;
 * desde ahí se recuperan o, solo ADMIN, se borran del todo (server/utils/borrado-logico.ts).
 * Los hijos en cascada se marcan con la misma fecha, que es como se recuperan juntos.
 */
export function borradoLogico() {
  return {
    fechaBorrado: timestamp('fecha_borrado', { withTimezone: true }),
    borradoPor: integer('borrado_por')
  }
}
