// Líneas de comisión con cliente, compañía y factura, filtradas por mes de facturación y compañía.
import { z } from 'zod'
import { and, asc, eq, gte, lte, type SQL } from 'drizzle-orm'
import { clientes, comisiones, facturas } from '#server/db/schema'
import { table_companhia as companhia } from '#server/db/schema/companhia'
import { estadoLinea } from '#shared/utils/facturacion'

const querySchema = z.object({
  mes: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  anio: z.string().regex(/^\d{4}$/).optional(),
  companhia: z.coerce.number().int().positive().optional(),
  cliente: z.string().max(20).optional()
})

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const query = querySchema.safeParse(getQuery(event))
  if (!query.success) throw createError({ statusCode: 400, message: 'Filtro no válido.' })
  const { mes, anio, companhia: idCompanhia, cliente } = query.data

  const filters: SQL[] = []
  if (mes) filters.push(eq(comisiones.mesFacturacion, mes))
  if (anio) filters.push(gte(comisiones.mesFacturacion, `${anio}-01`), lte(comisiones.mesFacturacion, `${anio}-12`))
  if (idCompanhia) filters.push(eq(comisiones.idCompanhia, idCompanhia))
  if (cliente) filters.push(eq(comisiones.idCliente, cliente))

  const rows = await db
    .select({
      linea: comisiones,
      cliente: clientes.titular1,
      companhia: companhia.nombrecompanhia,
      factura: facturas.numero
    })
    .from(comisiones)
    .innerJoin(clientes, eq(comisiones.idCliente, clientes.idCliente))
    .leftJoin(companhia, eq(comisiones.idCompanhia, companhia.id))
    .leftJoin(facturas, eq(comisiones.idFactura, facturas.id))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(asc(comisiones.fechaDevengo), asc(comisiones.idContrato))
    .limit(5000)

  const hoy = hoyMadrid()
  return {
    hoy,
    lineas: rows.map(row => ({
      ...row.linea,
      cliente: row.cliente,
      companhia: row.companhia,
      factura: row.factura,
      estado: estadoLinea(String(row.linea.fechaDevengo), hoy)
    }))
  }
})
