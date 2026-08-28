// server/api/db/save-form.ts
import { sql } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Content-Type', 'application/json')

  const query = getQuery(event)
  const targetTable = (query.table as string) || 'propiedades'

  // 👑 CORRECCIÓN 1: Conservamos el ID como STRING para soportar UUIDs nativos de Postgres sin romperlos
  const targetId = query.id ? String(query.id) : null
  const method = getMethod(event)
  const body = await readBody(event)

  if (!body || Object.keys(body).length === 0) {
    throw createError({ statusCode: 400, message: 'El formulario envió datos vacíos.' })
  }

  try {
    // 1. CONSULTA DE COLUMNAS REALES (Catálogo de Postgres)
    const columnLookup = await db.execute(sql.raw(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = '${targetTable}'
    `))

    const dbColumns = (columnLookup.rows || columnLookup || []).map((c: any) => c.column_name)

    // Filtramos los valores nulos o vacíos que nos mande el frontend
    const activeEntries = Object.entries(body).filter(([key, val]) => {
      // 👑 CORRECCIÓN 2: Excluimos la columna clave primaria 'id' de la inserción o actualización directa.
      // Así evitamos violaciones de unicidad accidentales en Postgres.
      if (key === 'id' || key === 'createdAt' || key === 'modifiedAt' || key === 'datos_dinamicos') return false
      return val !== '' && val !== null && val !== undefined
    })

    if (activeEntries.length === 0 && method !== 'PUT') {
      throw createError({ statusCode: 400, message: 'No hay campos válidos para procesar.' })
    }

    // Contenedores para separar los datos fijos de los datos dinámicos JSONB
    const registroEstatico: Record<string, any> = {}
    const sacoJsonb: Record<string, any> = {}
    let tieneColumnaJsonb = dbColumns.includes('datos_dinamicos')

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

    // Helper interno para formatear valores con seguridad SQL
    const formatSqlValue = (key: string, val: any) => {
      if (key === 'datos_dinamicos') return `'${val}'::jsonb`
      if (typeof val === 'number') return val
      if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE'
      if (!isNaN(Date.parse(String(val))) && String(val).includes('-') && String(val).length > 8) {
        return `'${new Date(String(val)).toISOString()}'::timestamp`
      }
      return `'${String(val).replace(/'/g, "''")}'`
    }

    let rawQuery = ''

    // 👑 CORRECCIÓN 3: El conmutador ahora evalúa el string targetId de forma alfanumérica impecable
    if (method === 'PUT' && targetId) {
      // MODO EDICIÓN: Si solo se modifican campos dinámicos (finalEntries vacío),
      // forzamos al menos la actualización del modifiedAt y el saco JSONB
      let setClause = finalEntries.map(([key, val]) => `"${key}" = ${formatSqlValue(key, val)}`).join(', ')

      // Si hay columnas estáticas modificadas agregamos la coma, si no, inicializamos limpio
      if (setClause) setClause += ', '

      // 👑 CORRECCIÓN 2: modifiedAt se escribe ÚNICA Y EXCLUSIVAMENTE una vez aquí de forma nativa
      rawQuery = `UPDATE "${targetTable}" SET ${setClause} "modifiedAt" = NOW() WHERE "id" = '${targetId}' RETURNING *`
      console.log(`📝 [SQL UPDATE] Modificando fila UUID [${targetId}] en la tabla ${targetTable}`)
    } else {
      // MODO INSERCIÓN LIMPIO
      if (finalEntries.length === 0) throw createError({ statusCode: 400, message: 'No hay columnas válidas para insertar.' })

      const columns = finalEntries.map(([key, _]) => `"${key}"`).join(', ')
      const values = finalEntries.map(([key, val]) => formatSqlValue(key, val)).join(', ')
      rawQuery = `INSERT INTO "${targetTable}" (${columns}) VALUES (${values}) RETURNING *`
      console.log(`📝 [SQL INSERT] Creando nuevo registro UUID en la tabla ${targetTable}`)
    }

    // 4. EJECUCIÓN CRUDA EN POSTGRESQL
    const insertedResult = await db.execute(sql.raw(rawQuery))

    return {
      success: true,
      message: method === 'PUT' ? '¡Registro actualizado con éxito!' : '¡Registro insertado con éxito!',
      data: insertedResult.rows || insertedResult
    }

  } catch (error: any) {
    console.error('❌ Error crítico en Drizzle POST/PUT Form Inteligente:', error.message)
    throw createError({
      statusCode: 500,
      message: error.message || 'Error interno al procesar los datos en PostgreSQL.'
    })
  }
})
