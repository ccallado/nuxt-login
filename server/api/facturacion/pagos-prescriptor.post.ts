// Anota un pago a un prescriptor.
import { z } from 'zod'
import { and, eq, isNull } from 'drizzle-orm'
import { pagosPrescriptor, prescriptores } from '#server/db/schema'

const bodySchema = z.object({
  idPrescriptor: z.number().int().positive(),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  importe: z.number().positive().max(10_000_000),
  notas: z.string().trim().max(500).optional()
})

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const body = bodySchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, message: 'Indica el prescriptor, la fecha y un importe mayor que cero.' })
  const { idPrescriptor, fecha, importe, notas } = body.data

  const [prescriptor] = await db.select({ id: prescriptores.id }).from(prescriptores).where(and(eq(prescriptores.id, idPrescriptor), isNull(prescriptores.fechaBorrado)))
  if (!prescriptor) throw createError({ statusCode: 404, message: 'Ese prescriptor no existe.' })

  const { user } = await requireUserSession(event)
  const [pago] = await conBloqueo(user, 'pagos_prescriptor', null, tx => tx.insert(pagosPrescriptor).values({ idPrescriptor, fecha, importe: importe.toFixed(2), notas: notas || null }).returning())
  return pago
})
