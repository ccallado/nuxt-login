// server/api/db/query.get.ts
// Devuelve las filas de cualquier tabla física y detecta todas sus Foreign Keys
// (no solo las que apuntan a `users`), con la columna destino y el displayField.
import { sql } from 'drizzle-orm'
// import { db } from '../../database/db'

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/

export default defineEventHandler(async (event) => {
  setHeader(event, 'Content-Type', 'application/json')

  const query = getQuery(event)
  const tableName = String(query.table || '').trim()

  if (!tableName) {
    throw createError({ statusCode: 400, message: 'Falta el parámetro table.' })
  }

  if (!IDENTIFIER_REGEX.test(tableName)) {
    throw createError({ statusCode: 400, message: 'Nombre de tabla inválido.' })
  }

  // Solo tablas usadas por alguna página que el usuario pueda abrir (o cualquiera no del núcleo si es ADMIN).
  const user = await requireTableAccess(event, tableName)

  try {
    const existingTable = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type IN ('BASE TABLE', 'VIEW')
        AND table_name = ${tableName}
      LIMIT 1
    `)

    if (!existingTable.length) {
      throw createError({ statusCode: 404, message: `La tabla '${tableName}' no existe.` })
    }

    // 1. Clave primaria real de la tabla (algunas, como 'clientes', usan id_cliente en lugar de id).
    // La página la usa para saber qué registro modifica o borra un formulario.
    const { columns, primaryKey } = await getTableColumns(tableName)

    // Claves foráneas (todas, no solo las que apuntan a users), con la columna destino y el displayField.
    const foreignKeys = await getForeignKeys(tableName)

    // Solo la estructura (?meta=1): para formularios cuya tabla no se lista en la página.
    if (query.meta) {
      return { rows: [], foreignKeys, primaryKey, borradoLogico: columns.has(COLUMNA_BORRADO) }
    }

    // 2. Filas de la tabla física (límite 100), ordenadas por la clave primaria si la hay.
    const orderBy = primaryKey ? sql` ORDER BY ${sql.identifier(primaryKey)} DESC` : sql``
    // Clientes: CLIENTE 03 solo ve los suyos (server/utils/row-scope.ts).
    const scope = clientRowScope(user, columns)
    // Borrado lógico: lo marcado para borrar no sale; con ?borrados=1 (pin «Marcados para borrar» de las
    // tablas dinámicas) vienen además los marcados, hasta otros 100, y la tabla decide si los enseña.
    const vivos = soloVivos(columns)
    const condiciones = [scope, vivos].filter((condicion): condicion is NonNullable<typeof condicion> => Boolean(condicion))
    const where = condiciones.length ? sql` WHERE ${sql.join(condiciones, sql` AND `)}` : sql``
    const result = await db.execute(sql`SELECT * FROM ${sql.identifier(tableName)}${where}${orderBy} LIMIT 100`) as Record<string, unknown>[]
    if (vivos && query.borrados) {
      const marcadosWhere = sql` WHERE ${sql.join([...(scope ? [scope] : []), sql`fecha_borrado IS NOT NULL`], sql` AND `)}`
      const marcados = await db.execute(sql`SELECT * FROM ${sql.identifier(tableName)}${marcadosWhere} ORDER BY fecha_borrado DESC LIMIT 100`) as Record<string, unknown>[]
      result.push(...marcados)
    }
    const cleanRows = stripSensitiveColumns(tableName, result)

    // 4. Devolvemos el paquete completo
    return {
      rows: cleanRows,
      foreignKeys,
      primaryKey,
      borradoLogico: Boolean(vivos)
    }
  } catch (error) {
    const { statusCode, message } = errorInfo(error)
    if (statusCode) throw error
    console.error('❌ Error en consulta RAW automatizada:', message)
    return { rows: [], foreignKeys: {}, primaryKey: null }
  }
})
