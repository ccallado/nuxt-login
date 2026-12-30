// Histórico de modificaciones de un registro (tabla historial_cambios, triggers de la migración 0010):
// quién lo creó y cuándo, quién lo modificó por última vez y cada cambio de campo con su valor anterior,
// valor nuevo, fecha, usuario anterior y usuario nuevo. ?tabla=clientes&clave=CLI-001
// Solo bajas y modificaciones: las altas se siguen guardando, pero no se muestran (quién y cuándo
// lo creó ya sale en los sellos del registro).
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { historialCambios, users } from '#server/db/schema'

const LIMITE = 500

interface SellosRegistro {
  creado_por: number | null
  fecha_creacion: string | null
  modificado_por: number | null
  fecha_modificacion: string | null
}

// postgres-js devuelve las filas como array; PGlite (tests), en .rows.
const filas = <T>(resultado: unknown) => (Array.isArray(resultado) ? resultado : (resultado as { rows?: T[] })?.rows ?? []) as T[]

/** Nombre visible de un usuario: su nombre (o usuario) y el correo. */
function etiquetaUsuario(user: { nombre: string, name: string, email: string }) {
  const nombre = user.nombre && user.nombre !== 'vacío' ? user.nombre : user.name
  return nombre && nombre !== user.email ? `${nombre} (${user.email})` : user.email
}

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const tabla = String(query.tabla || '')
  const clave = String(query.clave ?? '')
  if (!tabla || !clave) throw createError({ statusCode: 400, message: 'Indica la tabla y la clave del registro.' })

  // Puede ver el histórico quien puede consultar esa tabla en alguna de sus páginas.
  const user = await requireTableAccess(event, tabla)
  const { columns, primaryKey } = await getTableColumns(tabla)
  if (columns.size === 0) throw createError({ statusCode: 404, message: `La tabla '${tabla}' no existe.` })

  // Sellos actuales del registro (si sigue existiendo) y, en tablas de clientes, que el usuario pueda verlo.
  let registro = null as SellosRegistro | null
  if (primaryKey) {
    const scope = clientRowScope(user, columns)
    const auditada = columns.has('creado_por') && columns.has('modificado_por') && columns.has('fecha_modificacion')
    const seleccion = auditada
      ? sql`creado_por, fecha_creacion, modificado_por, fecha_modificacion`
      : sql`NULL::integer AS creado_por, NULL::timestamptz AS fecha_creacion, NULL::integer AS modificado_por, NULL::timestamptz AS fecha_modificacion`
    const resultado = await db.execute(sql`
      SELECT ${seleccion} FROM ${sql.identifier(tabla)}
      WHERE ${sql.identifier(primaryKey)}::text = ${clave}${scope ? sql` AND ${scope}` : sql``}
      LIMIT 1`)
    registro = filas<SellosRegistro>(resultado)[0] ?? null
    // Registro de un cliente que el usuario no tiene asignado (o borrado): sin acceso salvo CLIENTE 01.
    if (!registro && scope) throw createError({ statusCode: 404, message: 'El registro no existe o no tienes acceso a él.' })
  }

  const cambios = await db.select().from(historialCambios)
    .where(and(eq(historialCambios.tabla, tabla), eq(historialCambios.clave, clave), ne(historialCambios.operacion, 'alta')))
    .orderBy(desc(historialCambios.fecha), desc(historialCambios.id))
    .limit(LIMITE)

  const ids = [...new Set([
    registro?.creado_por, registro?.modificado_por,
    ...cambios.flatMap(cambio => [cambio.usuarioAnterior, cambio.usuarioNuevo])
  ].filter((id): id is number => typeof id === 'number'))]
  const usuarios: Record<number, string> = {}
  if (ids.length > 0) {
    const lista = await db.select({ id: users.id, nombre: users.nombre, name: users.name, email: users.email })
      .from(users).where(inArray(users.id, ids))
    for (const item of lista) usuarios[item.id] = etiquetaUsuario(item)
  }
  const nombre = (id: number | null | undefined) => id == null ? 'sistema' : usuarios[id] ?? `usuario ${id} (ya no existe)`
  const iso = (value: unknown) => value ? new Date(value as string).toISOString() : null

  return {
    tabla,
    clave,
    registro: registro && {
      creadoPor: nombre(registro.creado_por),
      fechaCreacion: iso(registro.fecha_creacion),
      modificadoPor: registro.fecha_modificacion ? nombre(registro.modificado_por) : null,
      fechaModificacion: iso(registro.fecha_modificacion)
    },
    cambios: cambios.map(cambio => ({
      id: cambio.id,
      fecha: iso(cambio.fecha),
      operacion: cambio.operacion,
      campo: cambio.campo,
      valorAnterior: cambio.valorAnterior,
      valorNuevo: cambio.valorNuevo,
      usuarioAnterior: cambio.operacion === 'alta' ? null : nombre(cambio.usuarioAnterior),
      usuarioNuevo: nombre(cambio.usuarioNuevo)
    })),
    limitado: cambios.length === LIMITE
  }
})
