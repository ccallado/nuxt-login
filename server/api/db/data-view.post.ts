// server/api/db/data-view.post.ts
// Datos de los bloques genéricos del creador de páginas (shared/utils/data-views.ts):
// - mode 'rows': columnas elegidas de una tabla, con filtros y orden;
// - mode 'aggregate': sumas de columnas numéricas agrupadas por una columna, por año o por mes.
//
// Seguridad:
// - tabla: la misma regla de lectura que /api/db/query (alguna página que el usuario puede abrir la usa);
// - columnas: solo nombres que existen en la tabla (nunca texto del cliente dentro del SQL) y nunca las sensibles;
// - filas: en las tablas con id_cliente, CLIENTE 03 solo ve sus clientes (server/utils/row-scope.ts).
import { z } from 'zod'
import { sql, type SQL } from 'drizzle-orm'
import { FK_MAX_SEPARATOR_LENGTH } from '../../../shared/utils/fk-display'
import { MAX_FIELD_COLUMNS, MAX_VIEW_ROWS } from '../../../shared/utils/data-views'

const identifier = z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'Identificador no válido.').max(63)
const scalar = z.union([z.string().max(200), z.number()])

const bodySchema = z.object({
  tableName: identifier,
  mode: z.enum(['rows', 'aggregate']),
  columns: z.array(identifier).max(40).optional().default([]),
  sums: z.array(identifier).max(40).optional().default([]),
  filter: z.object({ column: identifier, value: scalar }).optional(),
  filterIn: z.object({ column: identifier, values: z.array(scalar).max(MAX_VIEW_ROWS) }).optional(),
  year: z.object({ column: identifier, value: z.number().int().min(1900).max(2200) }).optional(),
  groupBy: z.object({
    column: identifier,
    mode: z.enum(['value', 'year', 'month']),
    labelColumns: z.array(identifier).max(MAX_FIELD_COLUMNS).optional(),
    labelSeparator: z.string().max(FK_MAX_SEPARATOR_LENGTH).optional()
  }).optional(),
  orderBy: identifier.optional(),
  orderDir: z.enum(['asc', 'desc']).optional(),
  limit: z.number().int().min(1).max(MAX_VIEW_ROWS).optional()
})

const NUMERIC_TYPES = new Set(['smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision'])
const DATE_TYPES = new Set(['date', 'timestamp without time zone', 'timestamp with time zone'])

export default defineEventHandler(async (event) => {
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]?.message ?? 'Petición no válida.' })
  }
  const body = parsed.data
  const { tableName } = body

  const user = await requireTableAccess(event, tableName)

  const { columns } = await getTableColumns(tableName)
  if (columns.size === 0) {
    throw createError({ statusCode: 404, message: `La tabla '${tableName}' no existe.` })
  }

  /** Comprueba que la columna existe y no es sensible; con `types`, que además sea de ese tipo. */
  const column = (name: string, types?: Set<string>, kind?: string) => {
    const type = columns.get(name)
    if (!type || isSensitiveColumn(tableName, name)) {
      throw createError({ statusCode: 400, message: `La tabla '${tableName}' no tiene la columna '${name}'.` })
    }
    if (types && !types.has(type)) {
      throw createError({ statusCode: 400, message: `La columna '${name}' no es ${kind}.` })
    }
    return sql.identifier(name)
  }

  const conditions: SQL[] = []
  const scope = clientRowScope(user, columns)
  if (scope) conditions.push(scope)
  // Lo marcado para borrar no cuenta en las vistas de datos.
  const vivos = soloVivos(columns)
  if (vivos) conditions.push(vivos)
  if (body.filter) conditions.push(sql`${column(body.filter.column)}::text = ${String(body.filter.value)}`)
  if (body.filterIn) {
    if (body.filterIn.values.length === 0) return { rows: [] }
    const values = body.filterIn.values.map(value => sql`${String(value)}`)
    conditions.push(sql`${column(body.filterIn.column)}::text IN (${sql.join(values, sql`, `)})`)
  }
  if (body.year) {
    conditions.push(sql`EXTRACT(YEAR FROM ${column(body.year.column, DATE_TYPES, 'una fecha')}) = ${body.year.value}`)
  }
  const where = conditions.length ? sql` WHERE ${sql.join(conditions, sql` AND `)}` : sql``
  const direction = body.orderDir === 'desc' ? sql` DESC` : sql` ASC`
  const limit = body.limit ?? MAX_VIEW_ROWS

  // Filas: solo las columnas pedidas.
  if (body.mode === 'rows') {
    if (body.columns.length === 0) return { rows: [] }
    const selected = body.columns.map(name => column(name))
    const orderBy = body.orderBy ? sql` ORDER BY ${column(body.orderBy)}${direction}` : sql``
    const rows = await db.execute(sql`
      SELECT ${sql.join(selected, sql`, `)}
      FROM ${sql.identifier(tableName)}${where}${orderBy}
      LIMIT ${limit}
    `)
    return { rows }
  }

  // Agrupado: __group (y __label si la columna es clave foránea y se piden sus columnas) más una suma por columna.
  if (!body.groupBy) {
    throw createError({ statusCode: 400, message: 'Falta la columna por la que agrupar.' })
  }
  const groupBy = body.groupBy
  const groupExpression = groupBy.mode === 'value'
    ? column(groupBy.column)
    : sql`EXTRACT(${groupBy.mode === 'year' ? sql`YEAR` : sql`MONTH`} FROM ${column(groupBy.column, DATE_TYPES, 'una fecha')})::int`

  const sums = body.sums.map(name =>
    sql`COALESCE(SUM(${column(name, NUMERIC_TYPES, 'numérica')}), 0) AS ${sql.identifier(name)}`
  )

  let label = sql`NULL`
  if (groupBy.mode === 'value' && groupBy.labelColumns?.length) {
    label = await foreignLabel(tableName, groupBy.column, groupBy.labelColumns, groupBy.labelSeparator ?? ' ')
  }

  const rows = await db.execute(sql`
    SELECT grouped.__group, ${label} AS __label${sums.length ? sql`, ${sql.join(body.sums.map(name => sql`grouped.${sql.identifier(name)}`), sql`, `)}` : sql``}
    FROM (
      SELECT ${groupExpression} AS __group${sums.length ? sql`, ${sql.join(sums, sql`, `)}` : sql``}
      FROM ${sql.identifier(tableName)}${where}
      GROUP BY 1
    ) AS grouped
    ORDER BY 2, 1
    LIMIT ${limit}
  `)
  return { rows }
})

/**
 * Etiqueta de un grupo por clave foránea: columnas de la tabla relacionada unidas con el separador
 * (como en /api/db/fk-options). Las tablas del núcleo no se usan para etiquetas.
 */
async function foreignLabel(tableName: string, groupColumn: string, labelColumns: string[], separator: string): Promise<SQL> {
  const foreignKey = (await getForeignKeys(tableName))[groupColumn]
  if (!foreignKey) {
    throw createError({ statusCode: 400, message: `La columna '${groupColumn}' no es una clave foránea: no puede llevar etiqueta.` })
  }
  if (CORE_TABLES.has(foreignKey.table)) {
    throw createError({ statusCode: 403, message: `La tabla '${foreignKey.table}' no se puede usar para etiquetas.` })
  }
  const { columns } = await getTableColumns(foreignKey.table)
  const unknown = labelColumns.find(name => !columns.has(name) || isSensitiveColumn(foreignKey.table, name))
  if (unknown) {
    throw createError({ statusCode: 400, message: `La tabla '${foreignKey.table}' no tiene la columna '${unknown}'.` })
  }
  const parts = labelColumns.map(name => sql`label_source.${sql.identifier(name)}::text`)
  return sql`(
    SELECT NULLIF(concat_ws(${separator}::text, ${sql.join(parts, sql`, `)}), '')
    FROM ${sql.identifier(foreignKey.table)} AS label_source
    WHERE label_source.${sql.identifier(foreignKey.column)} = grouped.__group
    LIMIT 1
  )`
}
