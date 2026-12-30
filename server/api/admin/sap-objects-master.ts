import { eq } from 'drizzle-orm'
// import { db } from '../../utils/db'
import { sapObjectsMaster, sapObjectFields } from '#server/db/schema'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { user } = await requireUserSession(event)

  const method = event.method

  // 1. LISTAR OBJETOS CON SUS CAMPOS ASOCIADOS (GET)
  if (method === 'GET') {
    try {
      const objetos = await db.select().from(sapObjectsMaster)
      const campos = await db.select().from(sapObjectFields)

      // Retornamos los objetos inyectando de forma nativa sus campos hijos
      return objetos.map(obj => ({
        ...obj,
        campos: campos.filter(c => c.objectName === obj.objectName)
      }))
    } catch (error) {
      const err = errorInfo(error)
      if (err.statusCode && err.statusCode < 500) throw error
      throw createError({ statusCode: 500, message: err.message })
    }
  }

  // 2. CREAR O ACTUALIZAR (POST)
  if (method === 'POST') {
    try {
      const body = await readBody(event)
      const { objectName, description, isEditing } = body

      if (!objectName || !description) {
        throw createError({ statusCode: 400, message: 'Datos incompletos.' })
      }

      const upperName = objectName.toUpperCase()

      await conBloqueo(user, 'sap_objects_master', upperName, async (tx) => {
        if (isEditing) {
        // ACTUALIZAR DESCRIPCIÓN
          await tx.update(sapObjectsMaster)
            .set({ description })
            .where(eq(sapObjectsMaster.objectName, upperName))
        } else {
        // CREAR NUEVO OBJETO
          await tx.insert(sapObjectsMaster).values({
            objectName: upperName,
            description
          })
          // Regla SAP obligatoria: autocrear el campo ACTVT al inicializar el objeto
          await tx.insert(sapObjectFields).values({
            objectName: upperName,
            fieldName: 'ACTVT',
            description: 'Actividades de Autorización'
          })
        }
      })

      return { success: true }
    } catch (error) {
      const err = errorInfo(error)
      if (err.statusCode && err.statusCode < 500) throw error
      if (err.code === '23505') {
        throw createError({ statusCode: 400, message: 'El objeto ya existe en el catálogo.' })
      }
      throw createError({ statusCode: 500, message: err.message })
    }
  }

  // 3. ELIMINAR OBJETO SUPERIOR (DELETE)
  if (method === 'DELETE') {
    try {
      const query = getQuery(event)
      const name = query.objectName as string

      if (!name) throw createError({ statusCode: 400, message: 'ID requerido.' })

      // Al tener ON DELETE CASCADE configurado en Drizzle, se borrarán sus campos automáticamente en Postgres
      // También se borran sus campos (clave compuesta objeto|campo → 'objeto|*').
      await conBloqueos(user, [
        { tabla: 'sap_objects_master', claves: name },
        { tabla: 'sap_object_fields', claves: claveRegistro(name, '*') }
      ], tx => tx.delete(sapObjectsMaster).where(eq(sapObjectsMaster.objectName, name)))

      return { success: true }
    } catch (error) {
      const err = errorInfo(error)
      if (err.statusCode && err.statusCode < 500) throw error
      throw createError({ statusCode: 500, message: err.message })
    }
  }
})
