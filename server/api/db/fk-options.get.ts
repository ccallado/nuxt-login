// server/api/db/fk-options.get.ts
// Opciones de un desplegable de clave foránea en los formularios de las páginas dinámicas:
// los registros de la tabla referenciada, con su valor (columna destino) y el texto a mostrar (displayField).
// También lo usan las tablas dinámicas para pintar la descripción en lugar del valor: con ?display=col1,col2
// se usan esas columnas de la tabla referenciada, unidas con ?sep= (por defecto un espacio), en lugar de la
// descripción automática.
import { sql } from 'drizzle-orm'
import type { ForeignKeyInfo } from '#server/utils/table-access'
import { FK_DEFAULT_SEPARATOR, FK_MAX_DISPLAY_FIELDS, FK_MAX_SEPARATOR_LENGTH } from '../../../shared/utils/fk-display'

const MAX_OPTIONS = 1000

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const tableName = String(query.table || '').trim()
  const fieldName = String(query.field || '').trim()
  const displayNames = String(query.display || '').split(',').map(name => name.trim()).filter(Boolean)
  const separator = query.sep === undefined ? FK_DEFAULT_SEPARATOR : String(query.sep)

  if (!tableName || !fieldName) {
    throw createError({ statusCode: 400, message: 'Faltan los parámetros table y field.' })
  }

  // Mismo permiso que leer la tabla del formulario.
  const user = await requireTableAccess(event, tableName)

  const foreignKey = (await getForeignKeys(tableName))[fieldName]
  if (!foreignKey) {
    throw createError({ statusCode: 404, message: `El campo '${fieldName}' no es una clave foránea de '${tableName}'.` })
  }

  // Las tablas del núcleo no se exponen por aquí (los usuarios salen de /api/db/users-list, con sus reglas).
  if (CORE_TABLES.has(foreignKey.table)) {
    throw createError({ statusCode: 403, message: `La tabla '${foreignKey.table}' no se puede listar desde aquí.` })
  }

  if (displayNames.length > FK_MAX_DISPLAY_FIELDS) {
    throw createError({ statusCode: 400, message: `Como máximo ${FK_MAX_DISPLAY_FIELDS} campos a mostrar.` })
  }
  if (separator.length > FK_MAX_SEPARATOR_LENGTH) {
    throw createError({ statusCode: 400, message: `El separador admite como máximo ${FK_MAX_SEPARATOR_LENGTH} caracteres.` })
  }

  const columns = await referencedColumns(foreignKey.table)
  const unknownColumn = displayNames.find(name => !columns.some(column => column.column_name === name))
  if (unknownColumn) {
    throw createError({ statusCode: 400, message: `La tabla '${foreignKey.table}' no tiene la columna '${unknownColumn}'.` })
  }
  const describeColumn = displayNames.length ? null : await pickDescriptionColumn(foreignKey, columns)
  const value = sql.identifier(foreignKey.column)
  // Varios campos: concat_ws salta los vacíos (NULL) y el separador va como parámetro, nunca dentro del SQL.
  const description = displayNames.length
    ? sql`NULLIF(concat_ws(${separator}::text, ${sql.join(displayNames.map(name => sql`${sql.identifier(name)}::text`), sql`, `)}), '')`
    : describeColumn ? sql`${sql.identifier(describeColumn)}::text` : sql`NULL`

  // Clientes: CLIENTE 03 solo ve los suyos también en los desplegables (server/utils/row-scope.ts).
  const nombres = new Set(columns.map(column => column.column_name))
  const scope = clientRowScope(user, nombres)
  // Lo marcado para borrar no se puede elegir.
  const vivos = soloVivos(nombres)
  const rows = await db.execute(sql`
    SELECT ${value} AS value, ${description} AS description
    FROM ${sql.identifier(foreignKey.table)}
    WHERE ${value} IS NOT NULL${scope ? sql` AND ${scope}` : sql``}${vivos ? sql` AND ${vivos}` : sql``}
    ORDER BY 2, 1
    LIMIT ${MAX_OPTIONS}
  `) as unknown as { value: unknown, description: string | null }[]

  const onlyDescription = displayNames.length > 0 || describeColumn === foreignKey.displayField
  return rows.map(row => ({
    value: row.value,
    // Texto del desplegable: con displayField o columna elegida, solo ese texto; si es automática, "código · texto".
    label: !row.description
      ? String(row.value)
      : onlyDescription ? row.description : `${row.value} · ${row.description}`,
    // Texto de la celda en las tablas dinámicas: la descripción, o el valor si no tiene.
    text: row.description || String(row.value)
  }))
})

type ColumnInfo = { column_name: string, data_type: string }

/** Columnas de la tabla referenciada (las del núcleo no llegan aquí). */
async function referencedColumns(tableName: string) {
  return await db.execute(sql`
    SELECT column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${tableName}
    ORDER BY ordinal_position
  `) as unknown as ColumnInfo[]
}

const NAME_COLUMNS = ['nombre', 'name', 'titulo', 'title', 'etiqueta', 'label', 'descripcion', 'description', 'email']
const TEXT_TYPES = new Set(['text', 'character varying', 'character'])

/**
 * Columna con el texto que acompaña al valor en el desplegable:
 * 1. el displayField definido al crear la tabla (comentario de la columna), si es una columna real;
 * 2. si no, una columna con nombre descriptivo (nombre, titulo, descripcion…);
 * 3. si no, la primera columna de texto que no sea la propia clave ni otra clave foránea.
 */
async function pickDescriptionColumn(foreignKey: ForeignKeyInfo, columns: ColumnInfo[]) {
  const names = columns.map(column => column.column_name)

  if (foreignKey.displayField !== foreignKey.column && names.includes(foreignKey.displayField)) {
    return foreignKey.displayField
  }

  const byName = names.find(name => NAME_COLUMNS.includes(name.toLowerCase()))
  if (byName) return byName

  const ownKeys = new Set(Object.keys(await getForeignKeys(foreignKey.table)))
  return columns.find(column => TEXT_TYPES.has(column.data_type)
    && column.column_name !== foreignKey.column
    && !ownKeys.has(column.column_name))?.column_name ?? null
}
