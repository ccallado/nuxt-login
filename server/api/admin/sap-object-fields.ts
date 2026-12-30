import { eq, and } from 'drizzle-orm'
// import { db } from '../../utils/db'
import { sapObjectFields } from '#server/db/schema'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { user } = await requireUserSession(event)

  const method = event.method

  // 1. LISTAR TODOS LOS CAMPOS (GET)
  if (method === 'GET') {
    try {
      return await db.select().from(sapObjectFields)
    } catch (error) {
      const err = errorInfo(error)
      if (err.statusCode && err.statusCode < 500) throw error
      throw createError({ statusCode: 500, message: err.message })
    }
  }

  // 2. REGISTRAR NUEVO CAMPO (POST)
  if (method === 'POST') {
    try {
      const body = await readBody(event)

      // Validación básica
      if (!body.objectName || !body.fieldName || !body.description) {
        throw createError({ statusCode: 400, message: 'Todos los campos son obligatorios' })
      }

      const objectName = body.objectName.toUpperCase()
      const fieldName = body.fieldName.toUpperCase()
      await conBloqueos(user, [
        { tabla: 'sap_objects_master', claves: objectName },
        { tabla: 'sap_object_fields', claves: claveRegistro(objectName, fieldName) }
      ], tx => tx.insert(sapObjectFields).values({ objectName, fieldName, description: body.description }))

      return { success: true }
    } catch (error) {
      const err = errorInfo(error)
      if (err.statusCode && err.statusCode < 500) throw error
      // Control de duplicados en clave primaria compuesta
      if (err.code === '23505') {
        throw createError({ statusCode: 400, message: 'Ese campo ya existe en este objeto SAP.' })
      }
      throw createError({ statusCode: 500, message: err.message })
    }
  }

  // 3. ELIMINAR CAMPO (DELETE)
  if (method === 'DELETE') {
    try {
      const query = getQuery(event)
      const objectName = query.objectName as string
      const fieldName = query.fieldName as string

      if (!objectName || !fieldName) {
        throw createError({ statusCode: 400, message: 'Faltan parámetros identificadores' })
      }

      // Al ser clave compuesta, filtramos por ambos campos obligatoriamente
      await conBloqueos(user, [
        { tabla: 'sap_objects_master', claves: objectName },
        { tabla: 'sap_object_fields', claves: claveRegistro(objectName, fieldName) }
      ], tx => tx.delete(sapObjectFields).where(
        and(
          eq(sapObjectFields.objectName, objectName),
          eq(sapObjectFields.fieldName, fieldName)
        )
      ))

      return { success: true }
    } catch (error) {
      const err = errorInfo(error)
      if (err.statusCode && err.statusCode < 500) throw error
      throw createError({ statusCode: 500, message: err.message })
    }
  }
})
