// server/api/db/save-form.ts
// Alta (POST), modificación (PUT ?id=) y borrado (DELETE) de registros desde los formularios dinámicos.
// El registro se identifica por la clave primaria real de la tabla (id, id_cliente, id_contrato…).
// Tablas con borrado lógico (fecha_borrado, server/utils/borrado-logico.ts): DELETE marca para borrar (con
// sus hijos en cascada), PATCH recupera y DELETE con { definitivo: true } borra del todo un registro ya
// marcado (solo ADMIN). Un registro marcado no se puede modificar hasta recuperarlo.
import { sql, type SQL } from 'drizzle-orm'
import { FORM_ACTIVITY } from '#shared/utils/form-permissions'

// Columnas que gestiona la propia base de datos: no se escriben desde el formulario.
// creado_por, fecha_creacion, modificado_por y fecha_modificacion los rellenan los triggers de auditoría.
const MANAGED_COLUMNS = new Set(['createdAt', 'created_at', 'modifiedAt', 'modified_at', 'updated_at', 'datos_dinamicos',
  'creado_por', 'fecha_creacion', 'modificado_por', 'fecha_modificacion', 'fecha_borrado', 'borrado_por'])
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
  const isRestore = method === 'PATCH'
  const definitivo = isDelete && body?.definitivo === true

  // La tabla sale del apiPut del formulario (?table=); body.table se mantiene por compatibilidad al borrar.
  const targetTable = String(query.table || (isDelete ? body?.table : '') || 'propiedades')
  // Valor de la clave primaria del registro a modificar o borrar.
  const targetId = isDelete ? (body?.id ?? query.id) : query.id
  const porClave = isDelete || isUpdate || isRestore

  if (porClave && isEmpty(targetId)) {
    throw createError({ statusCode: 400, message: isUpdate ? 'ID requerido para modificar.' : isRestore ? 'ID requerido para recuperar.' : 'ID requerido para eliminar.' })
  }

  // Crear exige ACTVT 01, modificar 02 y borrar o recuperar 04 (o '*') en el objeto de la página del formulario.
  // Nunca se escriben tablas del núcleo.
  await requireTableAccess(event, targetTable, {
    activity: isDelete || isRestore ? FORM_ACTIVITY.delete : isUpdate ? FORM_ACTIVITY.update : FORM_ACTIVITY.create
  })
  // Borrar del todo un registro marcado: solo administración.
  if (definitivo) await requireAdmin(event, 'Solo un administrador puede borrar del todo un registro.')

  const { columns, primaryKey } = await getTableColumns(targetTable)
  if (columns.size === 0) {
    throw createError({ statusCode: 404, message: `La tabla '${targetTable}' no existe.` })
  }
  if (porClave && !primaryKey) {
    throw createError({ statusCode: 400, message: `La tabla '${targetTable}' necesita una clave primaria de una sola columna.` })
  }
  const logico = columns.has(COLUMNA_BORRADO)
  if ((isRestore || definitivo) && !logico) {
    throw createError({ statusCode: 400, message: `La tabla '${targetTable}' no marca registros para borrar.` })
  }

  // Se compara como texto para aceptar cualquier tipo de clave (entero, uuid, varchar) sin errores de conversión.
  const wherePk = primaryKey ? sql`${sql.identifier(primaryKey)}::text = ${String(targetId)}` : sql``

  // Clave del bloqueo: la del registro que se modifica o borra; al crear, la que escribió el usuario
  // (si la clave es autonumérica solo se comprueba que nadie tiene bloqueada toda la tabla).
  const { user } = await requireUserSession(event)
  const claveBloqueo = porClave
    ? String(targetId)
    : primaryKey && !isEmpty(body?.[primaryKey]) ? String(body[primaryKey]) : null

  try {
    return await conBloqueo(user, targetTable, claveBloqueo, async (tx) => {
      // Estado del registro en las tablas con borrado lógico: si existe y si está marcado.
      const marcado = async () => {
        const [fila] = await tx.execute(sql`SELECT fecha_borrado FROM ${sql.identifier(targetTable)} WHERE ${wherePk}`) as unknown as { fecha_borrado: unknown }[]
        if (!fila) throw createError({ statusCode: 404, message: 'El registro ya no existe.' })
        return fila.fecha_borrado !== null && fila.fecha_borrado !== undefined
      }

      if (isRestore) {
        if (!await marcado()) throw createError({ statusCode: 409, message: 'El registro no está marcado para borrar.' })
        const total = await recuperar(tx, targetTable, wherePk)
        return { success: true, message: total > 1 ? `Registro recuperado, con ${total - 1} registro(s) que dependían de él.` : 'Registro recuperado.', recuperados: total }
      }

      if (isDelete && logico && !definitivo) {
        if (await marcado()) throw createError({ statusCode: 409, message: 'El registro ya está marcado para borrar.' })
        const total = await marcarParaBorrar(tx, targetTable, wherePk, user.id ?? null)
        return { success: true, message: total > 1 ? `Registro marcado para borrar, con ${total - 1} registro(s) que dependían de él.` : 'Registro marcado para borrar.', marcados: total }
      }

      if (definitivo) {
        if (!await marcado()) throw createError({ statusCode: 409, message: 'Solo se puede borrar del todo un registro marcado para borrar.' })
        const deleted = await borrarDelTodo(tx, targetTable, wherePk)
        return { success: true, message: 'Registro borrado del todo.', data: deleted }
      }

      if (isDelete) {
        const deleted = await tx.execute(sql`DELETE FROM ${sql.identifier(targetTable)} WHERE ${wherePk} RETURNING *`)
        if (deleted.length === 0) {
          throw createError({ statusCode: 404, message: 'El registro ya no existe.' })
        }
        return { success: true, message: 'Registro eliminado con éxito.', data: deleted }
      }

      if (isUpdate && logico && await marcado()) {
        throw createError({ statusCode: 409, message: 'El registro está marcado para borrar: recupéralo antes de modificarlo.' })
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

      let result
      try {
        result = await tx.execute(statement)
      } catch (error) {
        // Alta con la clave de un registro marcado para borrar: se avisa para recuperarlo en vez de crearlo.
        const clave = primaryKey ? body[primaryKey] : undefined
        if (!isUpdate && logico && !isEmpty(clave)) {
          const [existente] = await db.execute(sql`SELECT 1 FROM ${sql.identifier(targetTable)}
            WHERE ${sql.identifier(primaryKey!)}::text = ${String(clave)} AND fecha_borrado IS NOT NULL`) as unknown as unknown[]
          if (existente) throw createError({ statusCode: 409, message: 'Ya existe un registro con esa clave marcado para borrar: recupéralo desde el listado con el pin «Marcados para borrar».' })
        }
        throw error
      }
      if (isUpdate && result.length === 0) {
        throw createError({ statusCode: 404, message: 'El registro ya no existe.' })
      }

      return {
        success: true,
        message: isUpdate ? '¡Registro actualizado con éxito!' : '¡Registro insertado con éxito!',
        data: result
      }
    }, definitivo ? 'Borrado definitivo desde formulario' : isRestore ? 'Recuperación desde formulario' : isDelete ? 'Borrado desde formulario' : isUpdate ? 'Modificación desde formulario' : 'Alta desde formulario')
  } catch (error) {
    const { statusCode, message } = errorInfo(error)
    if (statusCode && statusCode < 500) throw error
    console.error('❌ Error al guardar el formulario:', message)
    throw createError({ statusCode: 500, message: message || 'Error interno al procesar los datos en PostgreSQL.' })
  }
})
