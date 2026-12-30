/* eslint-disable @typescript-eslint/no-explicit-any */
// server/api/db/tables.ts
// La creación de tablas genera esquema Drizzle, validación Zod y migración.
// La edición y eliminación existentes siguen operando sobre tablas físicas de PostgreSQL.
import { sql } from 'drizzle-orm'
import { createDrizzleTable, createTableSchema, removeGeneratedTableFiles } from '#server/utils/create-drizzle-table'

const DYNAMIC_JSON_COLUMN = 'datos_dinamicos'
const JSON_TYPES = new Set(['json', 'jsonb'])
// Tipo JSON → tipo de columna equivalente, para que el editor proponga el tipo de campo adecuado.
const JSON_KEY_TYPES: Record<string, string> = { number: 'numeric', boolean: 'boolean' }

/** Claves que aparecen en datos_dinamicos (muestra de hasta 1000 filas) con su tipo más frecuente. */
async function getJsonKeys(tableName: string) {
  const rows = await db.execute(sql`
    SELECT entry.key, jsonb_typeof(entry.value) AS json_type, count(*) AS total
    FROM (
      SELECT ${sql.identifier(DYNAMIC_JSON_COLUMN)}::jsonb AS data
      FROM ${sql.identifier(tableName)}
      LIMIT 1000
    ) AS sample, jsonb_each(sample.data) AS entry
    WHERE jsonb_typeof(sample.data) = 'object'
    GROUP BY entry.key, json_type
    ORDER BY entry.key, total DESC
  `) as unknown as { key: string, json_type: string }[]

  const keys = new Map<string, string>()
  for (const row of rows) {
    if (!keys.has(row.key)) keys.set(row.key, JSON_KEY_TYPES[row.json_type] ?? 'text')
  }
  return [...keys].map(([name, dataType]) => ({ name, dataType }))
}

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/

// Tablas propias del núcleo de la aplicación que jamás deben poder editarse/eliminarse desde este panel
const PROTECTED_TABLES = CORE_TABLES

type ColumnType = 'text' | 'integer' | 'boolean' | 'timestamp' | 'foreignkey'

interface ColumnDef {
  name: string
  type: ColumnType
  notNull?: boolean
  references?: { table: string, column: string }
  displayField?: string
}

function assertValidIdentifier(name: string, label = 'identificador') {
  if (!name || !IDENTIFIER_REGEX.test(name)) {
    throw createError({ statusCode: 400, message: `El ${label} "${name}" contiene caracteres no permitidos. Usa solo letras, números y guión bajo, empezando por letra o "_".` })
  }
}

// Tipos y valores por defecto salen de esta tabla cerrada: nunca del texto que envía el cliente.
const COLUMN_SQL: Record<ColumnType, { type: string, defaultClause: string }> = {
  text: { type: 'TEXT', defaultClause: `DEFAULT ''` },
  integer: { type: 'INTEGER', defaultClause: 'DEFAULT 0' },
  foreignkey: { type: 'INTEGER', defaultClause: 'DEFAULT 0' },
  boolean: { type: 'BOOLEAN', defaultClause: 'DEFAULT FALSE' },
  timestamp: { type: 'TIMESTAMP', defaultClause: 'DEFAULT NOW()' }
}

function columnSql(type: ColumnType) {
  const definition = Object.hasOwn(COLUMN_SQL, type) ? COLUMN_SQL[type] : undefined
  if (!definition) {
    throw createError({ statusCode: 400, message: `Tipo de columna no soportado: ${String(type)}` })
  }
  return definition
}

// COMMENT ON no admite parámetros ($1): se envía como literal con las comillas simples duplicadas
// (standard_conforming_strings está activo por defecto, así que la barra invertida no escapa nada).
function sqlStringLiteral(value: string) {
  return sql.raw(`'${value.replaceAll('\'', '\'\'')}'`)
}

export default defineEventHandler(async (event) => {
  // Todo el panel de tablas (listar, crear, alterar, borrar) es solo para administradores.
  await requireAdmin(event, 'No tienes permiso para gestionar tablas.')

  setHeader(event, 'Content-Type', 'application/json')
  const method = event.method

  // 1. LISTAR TODAS LAS TABLAS FÍSICAS DE POSTGRES CON SUS COLUMNAS (GET)
  // ?vistas=1 (creador de páginas): también las vistas, marcadas con isView (solo se leen).
  if (method === 'GET') {
    try {
      const conVistas = Boolean(getQuery(event).vistas)
      const tipos = conVistas ? ['BASE TABLE', 'VIEW'] : ['BASE TABLE']
      const tablesResult = await db.execute(sql`
        SELECT table_name, table_type
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type IN ${tipos}
        ORDER BY table_name ASC
      `)
      const tableRows = tablesResult as unknown as { table_name: string, table_type: string }[]
      const tableNames = tableRows.map(r => r.table_name)
      const vistas = new Set(tableRows.filter(r => r.table_type === 'VIEW').map(r => r.table_name))

      if (tableNames.length === 0) return []

      const columnsResult = await db.execute(sql`
        SELECT table_name, column_name, data_type, is_nullable, column_default
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN ${tableNames}
        ORDER BY table_name ASC, ordinal_position ASC
      `)
      const columnRows = (columnsResult as any).rows || columnsResult || []

      const pkResult = await db.execute(sql`
        SELECT tc.table_name, kcu.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public'
          AND tc.table_name IN ${tableNames}
      `)
      const pkRows = (pkResult as any).rows || pkResult || []

      // Consultar foreign keys existentes
      const fkResult = await db.execute(sql`
        SELECT
          tc.table_name,
          kcu.column_name,
          ccu.table_name AS foreign_table_name,
          ccu.column_name AS foreign_column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage ccu
          ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
          AND tc.table_name IN ${tableNames}
      `)
      const fkRows = (fkResult as any).rows || fkResult || []

      // Consultar displayField desde comentarios de columna (pg_catalog.col_description)
      // Usa la OID de pg_class y se une por nombre + esquema para evitar ambigüedad
      const commentResult = await db.execute(sql`
        SELECT c.table_name, c.column_name, pg_catalog.col_description(cl.oid, c.ordinal_position) AS comment
        FROM information_schema.columns c
        JOIN pg_catalog.pg_class cl ON cl.relname = c.table_name
        JOIN pg_catalog.pg_namespace ns ON ns.oid = cl.relnamespace
        WHERE c.table_schema = 'public' AND c.table_name IN ${tableNames}
          AND ns.nspname = 'public'
      `)
      const commentRows = (commentResult as any).rows || commentResult || []

      // Claves guardadas en el JSON datos_dinamicos de cada tabla que lo tenga, para ofrecerlas
      // en el creador de páginas junto a las columnas reales.
      const jsonKeysByTable = new Map<string, { name: string, dataType: string }[]>()
      const dynamicTables = columnRows
        .filter((c: any) => c.column_name === DYNAMIC_JSON_COLUMN && JSON_TYPES.has(c.data_type))
        .map((c: any) => c.table_name as string)
      for (const tableName of dynamicTables) {
        jsonKeysByTable.set(tableName, await getJsonKeys(tableName))
      }

      return tableNames.map((tableName: string) => ({
        tableName,
        isProtected: PROTECTED_TABLES.has(tableName),
        isView: vistas.has(tableName),
        jsonKeys: (jsonKeysByTable.get(tableName) || [])
          .filter(key => !columnRows.some((c: any) => c.table_name === tableName && c.column_name === key.name)),
        columns: columnRows
          .filter((c: any) => c.table_name === tableName)
          .map((c: any) => {
            const fkInfo = fkRows.find((f: any) => f.table_name === tableName && f.column_name === c.column_name)
            const comment = commentRows.find((r: any) => r.table_name === tableName && r.column_name === c.column_name)
            return {
              name: c.column_name,
              dataType: c.data_type,
              type: fkInfo ? 'foreignkey' : c.data_type,
              notNull: c.is_nullable === 'NO',
              hasDefault: c.column_default !== null,
              isPrimaryKey: pkRows.some((p: any) => p.table_name === tableName && p.column_name === c.column_name),
              references: fkInfo ? { table: fkInfo.foreign_table_name, column: fkInfo.foreign_column_name } : undefined,
              displayField: comment?.comment || ''
            }
          })
      }))
    } catch (error: any) {
      console.error('❌ Error al listar tablas de PostgreSQL:', error.message)
      return []
    }
  }

  // 2. CREAR UNA NUEVA TABLA (POST)
  if (method === 'POST') {
    if (!import.meta.dev) {
      throw createError({
        statusCode: 403,
        message: 'La creación de tablas y archivos de migración solo está disponible en desarrollo local.'
      })
    }

    const parsed = createTableSchema.safeParse(await readBody(event))
    if (!parsed.success) {
      throw createError({
        statusCode: 400,
        message: parsed.error.issues.map(issue => issue.message).join(' ')
      })
    }

    const { tableName } = parsed.data
    if (PROTECTED_TABLES.has(tableName)) {
      throw createError({ statusCode: 403, message: `El nombre "${tableName}" está reservado por el sistema.` })
    }

    const existing = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = ${tableName}
      LIMIT 1
    `)
    if (Array.isArray(existing) && existing.length > 0) {
      throw createError({ statusCode: 409, message: `La tabla "${tableName}" ya existe en PostgreSQL.` })
    }

    try {
      const result = await createDrizzleTable(parsed.data)
      return {
        success: true,
        message: `Tabla "${tableName}" creada con Drizzle y migración aplicada.`,
        ...result
      }
    } catch (error) {
      console.error('❌ Error al crear la tabla con Drizzle:', error)
      throw createError({
        statusCode: 500,
        message: error instanceof Error ? error.message : 'Error al crear la tabla con Drizzle.'
      })
    }
  }

  // 3. EDITAR LA ESTRUCTURA DE UNA TABLA EXISTENTE (PUT): añade y/o elimina columnas
  if (method === 'PUT') {
    const body = await readBody(event)
    const tableName = String(body.tableName || '').trim()
    const addColumns = Array.isArray(body.addColumns) ? body.addColumns as ColumnDef[] : []
    const dropColumns = Array.isArray(body.dropColumns) ? body.dropColumns as string[] : []

    if (!tableName) {
      throw createError({ statusCode: 400, message: 'Falta el nombre de la tabla a editar.' })
    }
    assertValidIdentifier(tableName, 'nombre de tabla')

    if (PROTECTED_TABLES.has(tableName)) {
      throw createError({ statusCode: 403, message: `La tabla "${tableName}" es del núcleo del sistema y no puede editarse desde aquí.` })
    }

    if (addColumns.length === 0 && dropColumns.length === 0) {
      throw createError({ statusCode: 400, message: 'No hay cambios que aplicar.' })
    }

    // Validamos toda la petición antes de ejecutar nada, para no dejar la tabla a medias.
    const columnsToAdd = addColumns.filter(col => col?.name && col.name !== 'id')
    for (const col of columnsToAdd) {
      assertValidIdentifier(col.name, 'nombre de columna')
      columnSql(col.type)
      if (col.references) {
        assertValidIdentifier(String(col.references.table ?? ''), 'tabla de referencia')
        assertValidIdentifier(String(col.references.column ?? ''), 'columna de referencia')
      }
      if (col.displayField !== undefined && (typeof col.displayField !== 'string' || col.displayField.length > 255 || col.displayField.includes('\0'))) {
        throw createError({ statusCode: 400, message: `El campo de visualización de "${col.name}" no es válido.` })
      }
    }
    const columnsToDrop = dropColumns.filter(colName => colName && colName !== 'id')
    for (const colName of columnsToDrop) {
      assertValidIdentifier(String(colName), 'nombre de columna')
    }

    const table = sql.identifier(tableName)

    try {
      for (const colName of columnsToDrop) {
        await db.execute(sql`ALTER TABLE ${table} DROP COLUMN ${sql.identifier(colName)}`)
      }

      // Definiciones de columnas nuevas
      if (columnsToAdd.length > 0) {
        const definitions = columnsToAdd.map((col) => {
          const { type, defaultClause } = columnSql(col.type)
          const notNull = col.notNull === true ? sql.raw(` NOT NULL ${defaultClause}`) : sql.raw('')
          return sql`ADD COLUMN ${sql.identifier(col.name)} ${sql.raw(type)}${notNull}`
        })
        await db.execute(sql`ALTER TABLE ${table} ${sql.join(definitions, sql`, `)}`)
      }

      for (const col of columnsToAdd) {
        // 👑 Foreign Key: Si la columna tiene una referencia, la añadimos
        if (col.references?.table && col.references?.column) {
          await db.execute(sql`ALTER TABLE ${table} ADD CONSTRAINT ${sql.identifier(`fk_${tableName}_${col.name}`)} FOREIGN KEY (${sql.identifier(col.name)}) REFERENCES ${sql.identifier(col.references.table)} (${sql.identifier(col.references.column)})`)
        }
        // 👑 DISPLAY FIELD: Persistir el campo de visualización como comentario de columna
        if (col.displayField) {
          await db.execute(sql`COMMENT ON COLUMN ${table}.${sql.identifier(col.name)} IS ${sqlStringLiteral(col.displayField)}`)
        }
      }

      return { success: true, message: `Tabla "${tableName}" actualizada con éxito.` }
    } catch (error: any) {
      console.error('❌ Error al editar la tabla:', error.message)
      throw createError({ statusCode: 500, message: error.message || 'Error al editar la tabla.' })
    }
  }

  // 4. ELIMINAR UNA TABLA COMPLETA (DELETE)
  if (method === 'DELETE') {
    const query = getQuery(event)
    const tableName = String(query.table || '').trim()

    if (!tableName) {
      throw createError({ statusCode: 400, message: 'Falta el parámetro table.' })
    }
    assertValidIdentifier(tableName, 'nombre de tabla')

    if (PROTECTED_TABLES.has(tableName)) {
      throw createError({ statusCode: 403, message: `La tabla "${tableName}" es del núcleo del sistema y no puede eliminarse.` })
    }

    try {
      await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(tableName)}`)
      const removedFiles = await removeGeneratedTableFiles(tableName)
      return {
        success: true,
        message: `Tabla "${tableName}" eliminada con éxito.`,
        removedFiles
      }
    } catch (error: any) {
      console.error('❌ Error al eliminar la tabla:', error.message)
      throw createError({ statusCode: 500, message: error.message || 'Error al eliminar la tabla.' })
    }
  }
})
