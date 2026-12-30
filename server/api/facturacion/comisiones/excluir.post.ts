// Marca líneas de comisión como no facturables (o las vuelve a dejar facturables).
// Una línea excluida no sale en «Por facturar», no genera pago al prescriptor y se conserva al recalcular.
// Solo líneas sin factura: lo ya facturado se corrige anulando la factura.
import { z } from 'zod'
import { and, inArray, isNull } from 'drizzle-orm'
import { comisiones } from '#server/db/schema'

const bodySchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(5000),
  excluida: z.boolean(),
  motivo: z.string().trim().max(200).optional()
})

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const body = bodySchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, message: 'Indica las líneas y si se excluyen.' })
  const { ids, excluida, motivo } = body.data

  const { user } = await requireUserSession(event)
  return await conBloqueo(user, 'comisiones', '*', async (tx) => {
    const cambiadas = await tx.update(comisiones)
      .set({ excluida, motivoExclusion: excluida ? (motivo || null) : null })
      .where(and(inArray(comisiones.id, ids), isNull(comisiones.idFactura)))
      .returning({ id: comisiones.id })
    if (cambiadas.length !== new Set(ids).size) {
      throw createError({ statusCode: 409, message: 'Alguna línea ya está facturada: anula su factura para cambiarla.' })
    }
    return { cambiadas: cambiadas.length }
  }, excluida ? 'Excluir comisiones de la facturación' : 'Volver a facturar comisiones')
})
