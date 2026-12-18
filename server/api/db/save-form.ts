// server/api/db/save-form.ts
import { sql, type SQL } from 'drizzle-orm'
import { FORM_ACTIVITY } from '#shared/utils/form-permissions'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Content-Type', 'application/json')

  const query = getQuery(event)
  const method = getMethod(event)
  const body = await readBody(event)

  // MODO ELIMINACIÓN (DELETE): va primero porque su cuerpo solo trae { id, table }
  // y no debe pasar por la validación de campos del INSERT/UPDATE.
  if (method === 'DELETE') {
    const deleteId = body?.id ?? query.id
    // La tabla sale del apiPut del formulario (?table=); body.table se mantiene por compatibilidad.
    const deleteTable = String(query.table || body?.table || 'propiedades')
    if (deleteId === undefined || deleteId === null || deleteId === '') {
      throw createError({ statusCode: 400, message: 'ID requerido para eliminar.' })
    }

    // Borrar exige la actividad 04 (o '*') en el objeto de la página del formulario.
    await requireTableAccess(event, deleteTable, { activity: FORM_ACTIVITY.delete })

    try {
      const deleteResult = await db.execute(
        sql`DELETE FROM ${sql.identifier(deleteTable)} WHERE "id"::text = ${String(deleteId)} RETURNING *`
      )
      return {
        success: true,
        message: 'Registro eliminado con éxito.',
        data: deleteResult
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error al eliminar el registro.'
      console.error('❌ Error al eliminar el registro:', message)
      throw createError({ statusCode: 500, message })
    }
  }

  const targetTable = String(query.table || 'propiedades')
  // 👑 CORRECCIÓN 1: Conservamos el ID como STRING para soportar UUIDs nativos de Postgres sin romperlos
  const targetId = query.id ? String(query.id) : null

  const isUpdate = method === 'PUT'
  if (isUpdate && !targetId) {
    throw createError({ statusCode: 400, message: 'ID requerido para modificar.' })
  }

  // Crear exige la actividad 01 y modificar la 02 (o '*') en el objeto de la página del formulario.
  // Nunca se escriben tablas del núcleo.
  await requireTableAccess(event, targetTable, {
    activity: isUpdate ? FORM_ACTIVITY.update : FORM_ACTIVITY.create
  })

  if (!body || Object.keys(body).length === 0) {
    throw createError({ statusCode: 400, message: 'El formulario envió datos vacíos.' })
  }

  try {
    // 1. CONSULTA DE COLUMNAS REALES (Catálogo de Postgres)
    const columnLookup = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${targetTable}
    `)

    const dbColumns = columnLookup.map(c => String(c.column_name))

    // Filtramos los valores nulos o vacíos que nos mande el frontend
    const activeEntries = Object.entries(body).filter(([key, val]) => {
      // 👑 CORRECCIÓN 2: Excluimos la columna clave primaria 'id' de la inserción o actualización directa.
      // Así evitamos violaciones de unicidad accidentales en Postgres.
      if (key === 'id' || key === 'createdAt' || key === 'modifiedAt' || key === 'modified_at' || key === 'datos_dinamicos') return false
      return val !== '' && val !== null && val !== undefined
    })

    if (activeEntries.length === 0 && !isUpdate) {
      throw createError({ statusCode: 400, message: 'No hay campos válidos para procesar.' })
    }

    // Contenedores para separar los datos fijos de los datos dinámicos JSONB
    const registroEstatico: Record<string, unknown> = {}
    const sacoJsonb: Record<string, unknown> = {}
    const tieneColumnaJsonb = dbColumns.includes('datos_dinamicos')

    // Clasificador en caliente
    activeEntries.forEach(([key, val]) => {
      if (dbColumns.includes(key)) {
        registroEstatico[key] = val
      } else if (tieneColumnaJsonb) {
        sacoJsonb[key] = val
      }
    })

    if (tieneColumnaJsonb && Object.keys(sacoJsonb).length > 0) {
      registroEstatico['datos_dinamicos'] = JSON.stringify(sacoJsonb)
    }

    const finalEntries = Object.entries(registroEstatico)
    const modifiedAtColumn = ['modifiedAt', 'modified_at'].find(column => dbColumns.includes(column))

    // Cada valor viaja como parámetro ($1, $2…): nunca se concatena en el texto SQL.
    // Los nombres de columna ya están filtrados contra el catálogo y se escapan con sql.identifier.
    const toSqlValue = (key: string, val: unknown): SQL => {
      if (key === 'datos_dinamicos') return sql`${String(val)}::jsonb`
      if (typeof val === 'number' || typeof val === 'boolean') return sql`${val}`
      // Misma heurística de fechas que antes: se normaliza a ISO y se castea a timestamp.
      if (!isNaN(Date.parse(String(val))) && String(val).includes('-') && String(val).length > 8) {
        return sql`${new Date(String(val)).toISOString()}::timestamp`
      }
      if (typeof val === 'object') return sql`${JSON.stringify(val)}`
      return sql`${String(val)}`
    }

    let query: SQL

    // 👑 CORRECCIÓN 3: El conmutador ahora evalúa el string targetId de forma alfanumérica impecable
    if (isUpdate && targetId) {
      // MODO EDICIÓN: actualizamos los campos recibidos y modifiedAt si la tabla lo define.
      const setParts = finalEntries.map(([key, val]) => sql`${sql.identifier(key)} = ${toSqlValue(key, val)}`)
      if (modifiedAtColumn) {
        setParts.push(sql`${sql.identifier(modifiedAtColumn)} = NOW()`)
      }

      if (setParts.length === 0) {
        throw createError({ statusCode: 400, message: 'No hay columnas válidas para actualizar.' })
      }

      query = sql`UPDATE ${sql.identifier(targetTable)} SET ${sql.join(setParts, sql`, `)} WHERE "id" = ${targetId} RETURNING *`
      console.log(`📝 [SQL UPDATE] Modificando fila [${targetId}] en la tabla ${targetTable}`)
    } else {
      // MODO INSERCIÓN LIMPIO
      if (finalEntries.length === 0) throw createError({ statusCode: 400, message: 'No hay columnas válidas para insertar.' })

      const columns = sql.join(finalEntries.map(([key]) => sql.identifier(key)), sql`, `)
      const values = sql.join(finalEntries.map(([key, val]) => toSqlValue(key, val)), sql`, `)
      query = sql`INSERT INTO ${sql.identifier(targetTable)} (${columns}) VALUES (${values}) RETURNING *`
      console.log(`📝 [SQL INSERT] Creando nuevo registro UUID en la tabla ${targetTable}`)
    }

    // 4. EJECUCIÓN PARAMETRIZADA EN POSTGRESQL
    const insertedResult = await db.execute(query)

    return {
      success: true,
      message: isUpdate ? '¡Registro actualizado con éxito!' : '¡Registro insertado con éxito!',
      data: insertedResult
    }
  } catch (error) {
    const statusCode = (error as { statusCode?: number })?.statusCode
    if (statusCode && statusCode < 500) throw error
    const message = error instanceof Error ? error.message : ''
    console.error('❌ Error crítico en Drizzle POST/PUT Form Inteligente:', message)
    throw createError({
      statusCode: 500,
      message: message || 'Error interno al procesar los datos en PostgreSQL.'
    })
  }
})
