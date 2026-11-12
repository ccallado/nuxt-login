import { eq } from 'drizzle-orm'
// import { db } from '../db'
import { propiedades } from '#server/db/schema'

export default defineEventHandler(async (event) => {
  const method = event.method
  const session = await getUserSession(event)
  const actorId = session.user?.id

  if (!actorId) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }

  // 1. LISTAR (GET)
  if (method === 'GET') {
    return await db.select().from(propiedades)
  }

  // 2. CREAR (POST)
  if (method === 'POST') {
    const body = await readBody(event)

    // El id se omite porque PostgreSQL lo autogenera con defaultRandom()
    await db.insert(propiedades).values({
      calle: body.calle,
      numero: body.numero,
      escalera: body.escalera,
      planta: body.planta,
      letra: body.letra,
      descripcion: body.descripcion,
      propietarioId: body.propietarioId,
      creadaPorId: actorId,
      modificadoPorId: actorId
    })

    return { success: true }
  }

  // 3. ACTUALIZAR (PUT)
  if (method === 'PUT') {
    const body = await readBody(event)

    await db.update(propiedades)
      .set({
        calle: body.calle,
        numero: body.numero,
        escalera: body.escalera,
        planta: body.planta,
        letra: body.letra,
        descripcion: body.descripcion,
        propietarioId: body.propietarioId,
        modificadoPorId: actorId
      })
      .where(eq(propiedades.id, body.id))

    return { success: true }
  }

  // 4. ELIMINAR (DELETE)
  if (method === 'DELETE') {
    const query = getQuery(event)
    const idEliminar = query.id as string

    await db.delete(propiedades).where(eq(propiedades.id, idEliminar))

    return { success: true }
  }
})
