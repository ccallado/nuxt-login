/* eslint-disable @typescript-eslint/no-explicit-any */
// server/api/db/tables.ts
// CRUD estructural sobre las tablas físicas reales de PostgreSQL (crear, listar, editar y borrar
// columnas/tablas) usando SQL crudo contra information_schema, siguiendo el mismo patrón que
// server/api/db/query.get.ts y server/api/db/save-form.ts (no depende del esquema tipado de Drizzle).
import { sql } from 'drizzle-orm'

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/

// Tablas propias del núcleo de la aplicación que jamás deben poder editarse/eliminarse desde este panel
const PROTECTED_TABLES = new Set([
  'users',
  'account',
  'sap_objects_master',
  'sap_object_fields',
  'master_roles',
  'users_to_roles',
  'user_sessions',
  'navigation_menu',
  'pages',
  '_hub_migrations'
])

type ColumnType = 'text' | 'integer' | 'boolean' | 'timestamp'

interface ColumnDef {
  name: string
  type: ColumnType
  notNull?: boolean
}

function assertValidIdentifier(name: string, label = 'identificador') {
  if (!name || !IDENTIFIER_REGEX.test(name)) {
    throw createError({ statusCode: 400, message: `El ${label} "${name}" contiene caracteres no permitidos. Usa solo letras, números y guión bajo, empezando por letra o "_".` })
  }
}

function sqlColumnType(type: ColumnType) {
  switch (type) {
    case 'text': return 'TEXT'
    case 'integer': return 'INTEGER'
    case 'boolean': return 'BOOLEAN'
    case 'timestamp': return 'TIMESTAMP'
    default: throw createError({ statusCode: 400, message: `Tipo de columna no soportado: ${type}` })
  }
}

// Valor por defecto seguro cuando la columna se marca NOT NULL (evita romper filas existentes al alterar la tabla)
function sqlDefaultFor(type: ColumnType) {
  switch (type) {
    case 'text': return `DEFAULT ''`
    case 'integer': return `DEFAULT 0`
    case 'boolean': return `DEFAULT FALSE`
    case 'timestamp': return `DEFAULT NOW()`
    default: return ''
  }
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'Content-Type', 'application/json')
  const method = event.method

  // 1. LISTAR TODAS LAS TABLAS FÍSICAS DE POSTGRES CON SUS COLUMNAS (GET)
  if (method === 'GET') {
    try {
      const tablesResult = await db.execute(sql.raw(`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
        ORDER BY table_name ASC
      `))
      const tableNames = ((tablesResult as any).rows || tablesResult || []).map((r: any) => r.table_name as string)

      if (tableNames.length === 0) return []

      const inList = tableNames.map(t => `'${t.replace(/'/g, '\'\'')}'`).join(', ')

      const columnsResult = await db.execute(sql.raw(`
        SELECT table_name, column_name, data_type, is_nullable, column_default
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN (${inList})
        ORDER BY table_name ASC, ordinal_position ASC
      `))
      const columnRows = (columnsResult as any).rows || columnsResult || []

      const pkResult = await db.execute(sql.raw(`
        SELECT tc.table_name, kcu.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public'
          AND tc.table_name IN (${inList})
      `))
      const pkRows = (pkResult as any).rows || pkResult || []

      return tableNames.map((tableName: string) => ({
        tableName,
        isProtected: PROTECTED_TABLES.has(tableName),
        columns: columnRows
          .filter((c: any) => c.table_name === tableName)
          .map((c: any) => ({
            name: c.column_name,
            dataType: c.data_type,
            notNull: c.is_nullable === 'NO',
            hasDefault: c.column_default !== null,
            isPrimaryKey: pkRows.some((p: any) => p.table_name === tableName && p.column_name === c.column_name)
          }))
      }))
    } catch (error: any) {
      console.error('❌ Error al listar tablas de PostgreSQL:', error.message)
      return []
    }
  }

  // 2. CREAR UNA NUEVA TABLA (POST)
  if (method === 'POST') {
    const body = await readBody(event)
    const tableName = String(body.tableName || '').toLowerCase().trim()
    const columns = Array.isArray(body.columns) ? body.columns as ColumnDef[] : []

    if (!tableName || columns.length === 0) {
      throw createError({ statusCode: 400, message: 'Debes indicar el nombre de la tabla y al menos una columna.' })
    }
    assertValidIdentifier(tableName, 'nombre de tabla')

    const columnDefinitions = [`"id" SERIAL PRIMARY KEY`]
    for (const col of columns) {
      if (col.name === 'id' || !col.name) continue
      assertValidIdentifier(col.name, 'nombre de columna')
      let line = `"${col.name}" ${sqlColumnType(col.type)}`
      if (col.notNull) line += ` NOT NULL ${sqlDefaultFor(col.type)}`
      columnDefinitions.push(line)
    }

    try {
      await db.execute(sql.raw(`CREATE TABLE "${tableName}" (${columnDefinitions.join(', ')})`))
      return { success: true, message: `Tabla "${tableName}" creada con éxito en PostgreSQL.` }
    } catch (error: any) {
      console.error('❌ Error al crear la tabla:', error.message)
      throw createError({ statusCode: 500, message: error.message || 'Error al crear la tabla.' })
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

    try {
      for (const col of addColumns) {
        if (!col.name || col.name === 'id') continue
        assertValidIdentifier(col.name, 'nombre de columna')
        let line = `ADD COLUMN "${col.name}" ${sqlColumnType(col.type)}`
        if (col.notNull) line += ` NOT NULL ${sqlDefaultFor(col.type)}`
        await db.execute(sql.raw(`ALTER TABLE "${tableName}" ${line}`))
      }

      for (const colName of dropColumns) {
        if (!colName || colName === 'id') continue
        assertValidIdentifier(colName, 'nombre de columna')
        await db.execute(sql.raw(`ALTER TABLE "${tableName}" DROP COLUMN "${colName}"`))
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
      await db.execute(sql.raw(`DROP TABLE IF EXISTS "${tableName}"`))
      return { success: true, message: `Tabla "${tableName}" eliminada con éxito.` }
    } catch (error: any) {
      console.error('❌ Error al eliminar la tabla:', error.message)
      throw createError({ statusCode: 500, message: error.message || 'Error al eliminar la tabla.' })
    }
  }
})
