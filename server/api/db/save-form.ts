// server/api/db/save-form.ts
// Alta (POST), modificación (PUT ?id=) y borrado (DELETE) de registros desde los formularios dinámicos.
// El registro se identifica por la clave primaria real de la tabla (id, id_cliente, id_contrato…).
import { sql, type SQL } from 'drizzle-orm'
import { FORM_ACTIVITY } from '#shared/utils/form-permissions'

// Columnas que gestiona la propia base de datos: no se escriben desde el formulario.
const MANAGED_COLUMNS = new Set(['createdAt', 'created_at', 'modifiedAt', 'modified_at', 'updated_at', 'datos_dinamicos'])
const JSON_TYPES = new Set(['json', 'jsonb'])

function isEmpty(value: unknown) {
  return value === undefined || value === null || value === ''
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'Content-Type', 'application/json')

  const query = getQuery(event)
  const method = getMethod(event)
  const body = await readBody(event)
  const isDelete = method === 'DELETE'
  const isUpdate = method === 'PUT'

  // La tabla sale del apiPut del formulario (?table=); body.table se mantiene por compatibilidad al borrar.
  const targetTable = String(query.table || (isDelete ? body?.table : '') || 'propiedades')
  // Valor de la clave primaria del registro a modificar o borrar.
  const targetId = isDelete ? (body?.id ?? query.id) : query.id

  if ((isDelete || isUpdate) && isEmpty(targetId)) {
    throw createError({ statusCode: 400, message: isDelete ? 'ID requerido para eliminar.' : 'ID requerido para modificar.' })
  }

  // Crear exige ACTVT 01, modificar 02 y borrar 04 (o '*') en el objeto de la página del formulario.
  // Nunca se escriben tablas del núcleo.
  await requireTableAccess(event, targetTable, {
    activity: isDelete ? FORM_ACTIVITY.delete : isUpdate ? FORM_ACTIVITY.update : FORM_ACTIVITY.create
  })

  const { columns, primaryKey } = await getTableColumns(targetTable)
  if (columns.size === 0) {
    throw createError({ statusCode: 404, message: `La tabla '${targetTable}' no existe.` })
  }
  if ((isDelete || isUpdate) && !primaryKey) {
    throw createError({ statusCode: 400, message: `La tabla '${targetTable}' necesita una clave primaria de una sola columna.` })
  }

  // Se compara como texto para aceptar cualquier tipo de clave (entero, uuid, varchar) sin errores de conversión.
  const wherePk = primaryKey ? sql`${sql.identifier(primaryKey)}::text = ${String(targetId)}` : sql``

  try {
    if (isDelete) {
      const deleted = await db.execute(sql`DELETE FROM ${sql.identifier(targetTable)} WHERE ${wherePk} RETURNING *`)
      if (deleted.length === 0) {
        throw createError({ statusCode: 404, message: 'El registro ya no existe.' })
      }
      return { success: true, message: 'Registro eliminado con éxito.', data: deleted }
    }

    if (!body || typeof body !== 'object' || Object.keys(body).length === 0) {
      throw createError({ statusCode: 400, message: 'El formulario envió datos vacíos.' })
    }

    // Campos con valor. Al modificar no se cambia la clave primaria (identifica el registro);
    // al crear sí se envía si el usuario la escribió (claves naturales como id_cliente).
    const entries = Object.entries(body as Record<string, unknown>).filter(([key, value]) => {
      if (MANAGED_COLUMNS.has(key) || isEmpty(value)) return false
      if (isUpdate && key === primaryKey) return false
      return true
    })

    // Lo que no es una columna real va al JSONB datos_dinamicos, si la tabla lo tiene.
    const record: [string, unknown][] = []
    const extra: Record<string, unknown> = {}
    for (const [key, value] of entries) {
      if (columns.has(key)) record.push([key, value])
      else if (columns.has('datos_dinamicos')) extra[key] = value
    }
    if (Object.keys(extra).length > 0) record.push(['datos_dinamicos', extra])

    // Cada valor viaja como parámetro ($1, $2…). PostgreSQL lo convierte al tipo de la columna
    // (fecha, número, texto…), así que un texto con guiones en una columna de texto se queda como texto.
    const toSqlValue = (column: string, value: unknown): SQL => {
      if (JSON_TYPES.has(columns.get(column) ?? '')) {
        return sql`${typeof value === 'string' ? value : JSON.stringify(value)}::jsonb`
      }
      if (typeof value === 'number' || typeof value === 'boolean') return sql`${value}`
      if (typeof value === 'object') return sql`${JSON.stringify(value)}`
      return sql`${String(value)}`
    }

    const modifiedAtColumn = ['modifiedAt', 'modified_at', 'updated_at'].find(column => columns.has(column))
    let statement: SQL

    if (isUpdate) {
      const setParts = record.map(([key, value]) => {
        // datos_dinamicos se mezcla con lo que ya tenía: un formulario con solo algunos campos JSON
        // no borra las demás claves guardadas en la fila.
        if (key === 'datos_dinamicos' && JSON_TYPES.has(columns.get(key) ?? '')) {
          const column = sql.identifier(key)
          return sql`${column} = (COALESCE(${column}::jsonb, '{}'::jsonb) || ${toSqlValue(key, value)})::${sql.raw(columns.get(key)!)}`
        }
        return sql`${sql.identifier(key)} = ${toSqlValue(key, value)}`
      })
      if (modifiedAtColumn) setParts.push(sql`${sql.identifier(modifiedAtColumn)} = NOW()`)
      if (setParts.length === 0) {
        throw createError({ statusCode: 400, message: 'No hay columnas válidas para actualizar.' })
      }
      statement = sql`UPDATE ${sql.identifier(targetTable)} SET ${sql.join(setParts, sql`, `)} WHERE ${wherePk} RETURNING *`
    } else {
      if (record.length === 0) {
        throw createError({ statusCode: 400, message: 'No hay columnas válidas para insertar.' })
      }
      const columnList = sql.join(record.map(([key]) => sql.identifier(key)), sql`, `)
      const valueList = sql.join(record.map(([key, value]) => toSqlValue(key, value)), sql`, `)
      statement = sql`INSERT INTO ${sql.identifier(targetTable)} (${columnList}) VALUES (${valueList}) RETURNING *`
    }

    const result = await db.execute(statement)
    if (isUpdate && result.length === 0) {
      throw createError({ statusCode: 404, message: 'El registro ya no existe.' })
    }

    return {
      success: true,
      message: isUpdate ? '¡Registro actualizado con éxito!' : '¡Registro insertado con éxito!',
      data: result
    }
  } catch (error) {
    const { statusCode, message } = errorInfo(error)
    if (statusCode && statusCode < 500) throw error
    console.error('❌ Error al guardar el formulario:', message)
    throw createError({ statusCode: 500, message: message || 'Error interno al procesar los datos en PostgreSQL.' })
  }
})
