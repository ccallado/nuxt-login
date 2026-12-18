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

    // Solo la clave primaria (?meta=1): para formularios cuya tabla no se lista en la página.
    if (query.meta) {
      return { rows: [], foreignKeys: {}, primaryKey }
    }

    // 2. Filas de la tabla física (límite 100), ordenadas por la clave primaria si la hay.
    const orderBy = primaryKey ? sql` ORDER BY ${sql.identifier(primaryKey)} DESC` : sql``
    const result = await db.execute(sql`SELECT * FROM ${sql.identifier(tableName)}${orderBy} LIMIT 100`)
    const cleanRows = stripSensitiveColumns(tableName, result as Record<string, unknown>[])

    // 2. DETECCIÓN AUTOMÁTICA EN POSTGRESQL DE TODAS LAS FOREIGN KEYS
    const fkDiscovery = await db.execute(sql`
      SELECT
        kcu.column_name,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
        AND tc.table_name = ${tableName}
    `)

    const fkRows = fkDiscovery
    const foreignKeys: Record<string, { table: string, column: string, displayField: string }> = {}

    // 3. Obtener displayField (comentarios de columna) para cada tabla referenciada
    for (const fk of fkRows) {
      const refTable = fk.foreign_table_name
      const refColumn = fk.foreign_column_name
      if (!refTable || !refColumn) continue

      const commentResult = await db.execute(sql`
        SELECT pg_catalog.col_description(table_class.oid, table_column.attnum) AS comment
        FROM pg_catalog.pg_class AS table_class
        JOIN pg_catalog.pg_namespace AS table_schema
          ON table_schema.oid = table_class.relnamespace
        JOIN pg_catalog.pg_attribute AS table_column
          ON table_column.attrelid = table_class.oid
        WHERE table_schema.nspname = 'public'
          AND table_class.relname = ${refTable}
          AND table_column.attname = ${refColumn}
          AND table_column.attnum > 0
          AND NOT table_column.attisdropped
      `)
      const commentRow = commentResult[0]
      foreignKeys[String(fk.column_name)] = {
        table: String(refTable),
        column: String(refColumn),
        displayField: String(commentRow?.comment || refColumn)
      }
    }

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
