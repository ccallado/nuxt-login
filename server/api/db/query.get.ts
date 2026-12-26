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
  await requireTableAccess(event, tableName)

  try {
    const existingTable = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
        AND table_name = ${tableName}
      LIMIT 1
    `)

    if (!existingTable.length) {
      throw createError({ statusCode: 404, message: `La tabla '${tableName}' no existe.` })
    }

    // 1. Clave primaria real de la tabla (algunas, como 'clientes', usan id_cliente en lugar de id).
    // La página la usa para saber qué registro modifica o borra un formulario.
    const { primaryKey } = await getTableColumns(tableName)

    // Claves foráneas (todas, no solo las que apuntan a users), con la columna destino y el displayField.
    const foreignKeys = await getForeignKeys(tableName)

    // Solo la estructura (?meta=1): para formularios cuya tabla no se lista en la página.
    if (query.meta) {
      return { rows: [], foreignKeys, primaryKey }
    }

    // 2. Filas de la tabla física (límite 100), ordenadas por la clave primaria si la hay.
    const orderBy = primaryKey ? sql` ORDER BY ${sql.identifier(primaryKey)} DESC` : sql``
    const result = await db.execute(sql`SELECT * FROM ${sql.identifier(tableName)}${orderBy} LIMIT 100`)
    const cleanRows = stripSensitiveColumns(tableName, result as Record<string, unknown>[])

    // 4. Devolvemos el paquete completo
    return {
      rows: cleanRows,
      foreignKeys,
      primaryKey
    }
  } catch (error) {
    const { statusCode, message } = errorInfo(error)
    if (statusCode) throw error
    console.error('❌ Error en consulta RAW automatizada:', message)
    return { rows: [], foreignKeys: {}, primaryKey: null }
  }
})
