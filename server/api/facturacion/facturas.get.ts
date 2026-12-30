// Facturas emitidas y lo pendiente de facturar (líneas devengadas sin factura ni excluidas) por compañía y mes.
import { and, desc, eq, isNull, lte, sql } from 'drizzle-orm'
import { comisiones, facturas } from '#server/db/schema'
import { table_companhia as companhia } from '#server/db/schema/companhia'

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const hoy = hoyMadrid()

  const [emitidas, pendientes] = await Promise.all([
    db.select({
      factura: facturas,
      companhia: companhia.nombrecompanhia,
      lineas: sql<number>`(SELECT count(*)::int FROM ${comisiones} WHERE ${comisiones.idFactura} = ${facturas.id})`
    })
      .from(facturas)
      .leftJoin(companhia, eq(facturas.idCompanhia, companhia.id))
      .orderBy(desc(facturas.fechaEmision), desc(facturas.id))
      .limit(1000),
    db.select({
      idCompanhia: comisiones.idCompanhia,
      companhia: companhia.nombrecompanhia,
      mes: comisiones.mesFacturacion,
      lineas: sql<number>`count(*)::int`,
      bruto: sql<string>`sum(${comisiones.bruto})`,
      retencion: sql<string>`sum(${comisiones.retencion})`,
      neto: sql<string>`sum(${comisiones.neto})`
    })
      .from(comisiones)
      .leftJoin(companhia, eq(comisiones.idCompanhia, companhia.id))
      .where(and(isNull(comisiones.idFactura), eq(comisiones.excluida, false), lte(comisiones.fechaDevengo, hoy)))
      .groupBy(comisiones.idCompanhia, companhia.nombrecompanhia, comisiones.mesFacturacion)
      .orderBy(comisiones.mesFacturacion, companhia.nombrecompanhia)
  ])

  return {
    hoy,
    facturas: emitidas.map(row => ({ ...row.factura, companhia: row.companhia, lineas: row.lineas })),
    pendientes: pendientes.map(row => ({
      ...row,
      bruto: Number(row.bruto),
      retencion: Number(row.retencion),
      neto: Number(row.neto)
    }))
  }
})
