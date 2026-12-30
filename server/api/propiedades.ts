import { eq, isNull, sql } from 'drizzle-orm'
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
    // Lo marcado para borrar no se lista.
    return await db.select().from(propiedades).where(isNull(propiedades.fechaBorrado))
  }

  // 2. CREAR (POST)
  if (method === 'POST') {
    const body = await readBody(event)

    // El id se omite porque PostgreSQL lo autogenera con defaultRandom()
    await conBloqueo(session.user!, 'propiedades', null, tx => tx.insert(propiedades).values({
      calle: body.calle,
      numero: body.numero,
      escalera: body.escalera,
      planta: body.planta,
      letra: body.letra,
      descripcion: body.descripcion,
      propietarioId: body.propietarioId
    }))

    return { success: true }
  }

  // 3. ACTUALIZAR (PUT)
  if (method === 'PUT') {
    const body = await readBody(event)

    await conBloqueo(session.user!, 'propiedades', String(body.id), tx => tx.update(propiedades)
      .set({
        calle: body.calle,
        numero: body.numero,
        escalera: body.escalera,
        planta: body.planta,
        letra: body.letra,
        descripcion: body.descripcion,
        propietarioId: body.propietarioId
      })
      .where(eq(propiedades.id, body.id)))

    return { success: true }
  }

  // 4. ELIMINAR (DELETE)
  if (method === 'DELETE') {
    const query = getQuery(event)
    const idEliminar = query.id as string

    // Borrado lógico: se marca para borrar (server/utils/borrado-logico.ts).
    await conBloqueo(session.user!, 'propiedades', String(idEliminar), tx =>
      marcarParaBorrar(tx, 'propiedades', sql`id::text = ${String(idEliminar)}`, actorId))

    return { success: true }
  }
})
