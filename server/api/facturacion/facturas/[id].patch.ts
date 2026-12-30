// Cambia el estado de una factura: emitida → cobrada, o anulada (sus líneas vuelven a quedar por facturar).
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { comisiones, facturas } from '#server/db/schema'

const bodySchema = z.object({ estado: z.enum(['emitida', 'cobrada', 'anulada']) })

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) throw createError({ statusCode: 400, message: 'Factura no válida.' })
  const body = bodySchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, message: 'Estado no válido.' })
  const { estado } = body.data

  // La factura y, si se anula, las comisiones (sus líneas vuelven a quedar por facturar).
  const { user } = await requireUserSession(event)
  return await conBloqueos(user, [
    { tabla: 'facturas', claves: String(id) },
    ...(estado === 'anulada' ? [{ tabla: 'comisiones', claves: '*' }] : [])
  ], trx => trx.transaction(async (tx) => {
    const [factura] = await tx.select().from(facturas).where(eq(facturas.id, id)).for('update')
    if (!factura) throw createError({ statusCode: 404, message: 'Esa factura no existe.' })
    if (factura.estado === 'anulada') throw createError({ statusCode: 409, message: 'Una factura anulada no se puede cambiar.' })

    if (estado === 'anulada') {
      await tx.update(comisiones).set({ idFactura: null }).where(eq(comisiones.idFactura, id))
    }
    const [actualizada] = await tx.update(facturas).set({ estado }).where(eq(facturas.id, id)).returning()
    return actualizada
  }), `Factura → ${estado}`)
})
