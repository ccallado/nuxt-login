// server/api/clientes/asignaciones.put.ts
// Sustituye los clientes asignados a un usuario (usuarios_clientes) por los de la lista enviada.
import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { clientes, users, usuariosClientes } from '#server/db/schema'

const bodySchema = z.object({
  userId: z.number().int().positive(),
  clientes: z.array(z.string().min(1).max(20)).max(1000)
})

export default defineEventHandler(async (event) => {
  await requireAuthority(event, 'CLIENTE', '01', 'No tienes permiso para asignar clientes.')

  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: 'Datos no válidos: indica el usuario y la lista de clientes.' })
  }
  const userId = parsed.data.userId
  const clientIds = [...new Set(parsed.data.clientes)]

  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1)
  if (!user) {
    throw createError({ statusCode: 404, message: 'El usuario no existe.' })
  }

  if (clientIds.length > 0) {
    const existing = await db.select({ idCliente: clientes.idCliente }).from(clientes).where(inArray(clientes.idCliente, clientIds))
    const missing = clientIds.filter(id => !existing.some(row => row.idCliente === id))
    if (missing.length > 0) {
      throw createError({ statusCode: 400, message: `No existen los clientes: ${missing.join(', ')}.` })
    }
  }

  // Bloqueo de todas las asignaciones del usuario (clave user_id|id_cliente → 'userId|*').
  const { user: actor } = await requireUserSession(event)
  await conBloqueo(actor, 'usuarios_clientes', claveRegistro(userId, '*'), trx => trx.transaction(async (tx) => {
    await tx.delete(usuariosClientes).where(eq(usuariosClientes.userId, userId))
    if (clientIds.length > 0) {
      await tx.insert(usuariosClientes).values(clientIds.map(idCliente => ({ userId, idCliente })))
    }
  }), 'Asignación de clientes')

  return { userId, clientes: clientIds }
})
