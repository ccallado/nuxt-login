// Lo que corresponde a cada prescriptor (devengado hasta hoy), lo pagado y lo pendiente.
import { and, asc, desc, eq, isNull, lte, sql } from 'drizzle-orm'
import { comisiones, pagosPrescriptor, prescriptores } from '#server/db/schema'

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const hoy = hoyMadrid()

  const [lista, devengado, previsto, pagado, pagos] = await Promise.all([
    db.select().from(prescriptores).where(isNull(prescriptores.fechaBorrado)).orderBy(asc(prescriptores.nombre)),
    db.select({ id: comisiones.idPrescriptor, total: sql<string>`sum(${comisiones.pagoPrescriptor})` })
      .from(comisiones).where(and(lte(comisiones.fechaDevengo, hoy), eq(comisiones.excluida, false))).groupBy(comisiones.idPrescriptor),
    db.select({ id: comisiones.idPrescriptor, total: sql<string>`sum(${comisiones.pagoPrescriptor})` })
      .from(comisiones).where(and(sql`${comisiones.fechaDevengo} > ${hoy}`, eq(comisiones.excluida, false))).groupBy(comisiones.idPrescriptor),
    db.select({ id: pagosPrescriptor.idPrescriptor, total: sql<string>`sum(${pagosPrescriptor.importe})`, ultimo: sql<string | null>`max(${pagosPrescriptor.fecha})` })
      .from(pagosPrescriptor).where(isNull(pagosPrescriptor.fechaBorrado)).groupBy(pagosPrescriptor.idPrescriptor),
    db.select({ pago: pagosPrescriptor, nombre: prescriptores.nombre })
      .from(pagosPrescriptor)
      .innerJoin(prescriptores, eq(pagosPrescriptor.idPrescriptor, prescriptores.id))
      .where(and(isNull(pagosPrescriptor.fechaBorrado), isNull(prescriptores.fechaBorrado)))
      .orderBy(desc(pagosPrescriptor.fecha), desc(pagosPrescriptor.id))
      .limit(500)
  ])

  const total = (rows: Array<{ id: number | null, total: string }>, id: number) => Number(rows.find(row => row.id === id)?.total ?? 0)
  const round2 = (value: number) => Math.round(value * 100) / 100

  return {
    hoy,
    prescriptores: lista.map((item) => {
      const devengadoTotal = total(devengado, item.id)
      const pagadoTotal = total(pagado, item.id)
      return {
        ...item,
        devengado: devengadoTotal,
        previsto: total(previsto, item.id),
        pagado: pagadoTotal,
        pendiente: round2(devengadoTotal - pagadoTotal),
        ultimoPago: pagado.find(row => row.id === item.id)?.ultimo ?? null
      }
    }),
    pagos: pagos.map(row => ({ ...row.pago, nombre: row.nombre }))
  }
})
