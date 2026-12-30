import type { H3Event } from 'h3'
import type { User } from '#auth-utils'
import { sql } from 'drizzle-orm'
import { pages } from '#server/db/schema'
import { hasPageActivity, type FormActivity } from '#shared/utils/form-permissions'

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/

/** Tablas del núcleo: no se pueden modificar desde los endpoints genéricos de /api/db. */
export const CORE_TABLES = new Set([
  '_hub_migrations',
  'account',
  'bloqueos',
  'comisiones',
  'facturas',
  'master_roles',
  'navigation_menu',
  'pages',
  'pagos_prescriptor',
  'sap_object_fields',
  'sap_objects_master',
  'user_sessions',
  'users',
  'users_to_roles'
])

/** Columnas que nunca salen hacia el navegador por los endpoints genéricos. */
const SENSITIVE_COLUMNS: Record<string, string[]> = {
  users: ['password'],
  user_sessions: ['id']
}

export function isSensitiveColumn(tableName: string, column: string) {
  return SENSITIVE_COLUMNS[tableName]?.includes(column) ?? false
}

export function stripSensitiveColumns<T extends Record<string, unknown>>(tableName: string, rows: T[]): T[] {
  const hidden = SENSITIVE_COLUMNS[tableName]
  if (!hidden) return rows
  return rows.map(row =>
    Object.fromEntries(Object.entries(row).filter(([column]) => !hidden.includes(column))) as T
  )
}

/** Recorre el JSON de una página (bloques raíz y anidados) y recoge las tablas que usa. */
export function collectPageTables(node: unknown, found: Set<string>) {
  if (Array.isArray(node)) {
    for (const item of node) collectPageTables(item, found)
    return
  }
  if (!node || typeof node !== 'object') return

  for (const [key, value] of Object.entries(node)) {
    if (key === 'tableName' && typeof value === 'string') {
      found.add(value)
    } else if (key === 'apiPut' && typeof value === 'string') {
      const table = new URL(value, 'http://local').searchParams.get('table')
      if (table) found.add(table)
    } else {
      collectPageTables(value, found)
    }
  }
}

/** Tabla en la que escribe un bloque form-fields: la de su apiPut o, si no tiene, su tableName. */
export function formBlockTable(block: { apiPut?: unknown, tableName?: unknown }): string | null {
  if (typeof block.apiPut === 'string') {
    const table = new URL(block.apiPut, 'http://local').searchParams.get('table')
    if (table) return table
  }
  return typeof block.tableName === 'string' && block.tableName ? block.tableName : null
}

/** Recoge las tablas en las que escriben los formularios (form-fields) de una página, también en pestañas. */
function collectFormTables(node: unknown, found: Set<string>) {
  if (Array.isArray(node)) {
    for (const item of node) collectFormTables(item, found)
    return
  }
  if (!node || typeof node !== 'object') return

  const block = node as Record<string, unknown>
  if (block.type === 'form-fields') {
    const table = formBlockTable(block)
    if (table) found.add(table)
  }
  for (const value of Object.values(block)) collectFormTables(value, found)
}

/** Misma regla que el middleware `authenticated` del cliente aplica a una página dinámica. */
export function canOpenPage(user: Pick<User, 'authorizations'>, meta: Record<string, unknown> | null) {
  const objReq = typeof meta?.obj_req === 'string' ? meta.obj_req : ''
  if (!objReq) return true

  const actReq = typeof meta?.act_req === 'string' && meta.act_req ? meta.act_req : '03'
  const varReq = typeof meta?.var_req === 'string' && meta.var_req ? { FIELD: meta.var_req } : undefined
  return hasAuthority(user, objReq, actReq, varReq)
}

/**
 * Lectura (`activity` sin indicar): el usuario debe poder abrir alguna página que use la tabla.
 * Un administrador (ADMIN 01) puede leer cualquier tabla que no sea del núcleo.
 *
 * Escritura (`activity` = 01 crear, 02 modificar, 04 borrar): debe haber una página con un
 * formulario sobre esa tabla que el usuario pueda abrir y en cuyo objeto (obj_req) tenga esa
 * actividad o '*'. Las tablas del núcleo nunca se modifican desde aquí.
 */
export async function requireTableAccess(
  event: H3Event,
  tableName: string,
  { activity }: { activity?: FormActivity } = {}
): Promise<User> {
  const user = await requireSessionUser(event)

  if (!IDENTIFIER_REGEX.test(tableName)) {
    throw createError({ statusCode: 400, message: 'Nombre de tabla inválido.' })
  }

  const isCore = CORE_TABLES.has(tableName)
  if (activity && isCore) {
    throw createError({ statusCode: 403, message: `La tabla "${tableName}" no se puede modificar desde aquí.` })
  }

  if (!activity && !isCore && hasAuthority(user, 'ADMIN', '01')) return user

  const allPages = await db.select({ meta: pages.meta, content: pages.content }).from(pages)
  const allowed = allPages.some((page) => {
    const meta = page.meta ?? null
    if (!canOpenPage(user, meta)) return false

    const tables = new Set<string>()
    if (activity) {
      collectFormTables(page.content, tables)
      return tables.has(tableName) && hasPageActivity(user.authorizations, meta, activity)
    }
    collectPageTables(page.content, tables)
    return tables.has(tableName)
  })

  if (!allowed) {
    throw createError({
      statusCode: 403,
      message: activity
        ? `No tienes permiso para esta acción en la tabla "${tableName}".`
        : `No tienes permiso para acceder a la tabla "${tableName}".`
    })
  }
  return user
}

/**
 * Columnas de una tabla del esquema public (nombre → tipo de dato) y su clave primaria,
 * si es de una sola columna (null si no tiene o es compuesta).
 */
export async function getTableColumns(tableName: string): Promise<{ columns: Map<string, string>, primaryKey: string | null }> {
  const columnRows = await db.execute(sql`
    SELECT column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${tableName}
  `) as unknown as { column_name: string, data_type: string }[]

  const pkRows = await db.execute(sql`
    SELECT kcu.column_name
    FROM information_schema.table_constraints AS tc
    JOIN information_schema.key_column_usage AS kcu
      ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
    WHERE tc.constraint_type = 'PRIMARY KEY'
      AND tc.table_schema = 'public'
      AND tc.table_name = ${tableName}
  `) as unknown as { column_name: string }[]

  return {
    columns: new Map(columnRows.map(row => [row.column_name, row.data_type])),
    primaryKey: pkRows.length === 1 && pkRows[0] ? pkRows[0].column_name : null
  }
}

export interface ForeignKeyInfo {
  /** Tabla y columna a las que apunta. */
  table: string
  column: string
  /** Columna de la tabla referenciada que se muestra en los desplegables (comentario de la columna, o la propia columna). */
  displayField: string
}

/** Claves foráneas de una tabla: columna → tabla, columna destino y campo a mostrar. */
export async function getForeignKeys(tableName: string): Promise<Record<string, ForeignKeyInfo>> {
  const rows = await db.execute(sql`
    SELECT
      kcu.column_name,
      ccu.table_name AS foreign_table_name,
      ccu.column_name AS foreign_column_name,
      pg_catalog.col_description(format('%I', ccu.table_name)::regclass, attr.attnum) AS display_field
    FROM information_schema.table_constraints AS tc
    JOIN information_schema.key_column_usage AS kcu
      ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
    JOIN information_schema.constraint_column_usage AS ccu
      ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
    LEFT JOIN pg_catalog.pg_attribute AS attr
      ON attr.attrelid = format('%I', ccu.table_name)::regclass
      AND attr.attname = ccu.column_name
      AND NOT attr.attisdropped
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
      AND tc.table_name = ${tableName}
  `) as unknown as { column_name: string, foreign_table_name: string, foreign_column_name: string, display_field: string | null }[]

  const foreignKeys: Record<string, ForeignKeyInfo> = {}
  for (const row of rows) {
    if (!row.foreign_table_name || !row.foreign_column_name) continue
    foreignKeys[row.column_name] = {
      table: row.foreign_table_name,
      column: row.foreign_column_name,
      displayField: row.display_field?.trim() || row.foreign_column_name
    }
  }
  return foreignKeys
}
