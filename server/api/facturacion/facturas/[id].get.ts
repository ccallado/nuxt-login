// Una factura con sus líneas, para verla e imprimirla con el formato de factura:
// empresa emisora y destinataria (tabla empresas), clientes finales y, en cada línea, la referencia
// del representado del contrato (la que da la compañía; nunca el id del contrato) y qué factura de cartera de ese contrato es (1.ª, 2.ª…): cuenta las líneas
// de cartera del contrato ya facturadas (en facturas no anuladas) hasta esta.
import { and, asc, eq, inArray, isNotNull, isNull, like, ne } from 'drizzle-orm'
import { clientes, comisiones, contratosInversion, empresas, facturas } from '#server/db/schema'
import { table_companhia as companhia } from '#server/db/schema/companhia'

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) throw createError({ statusCode: 400, message: 'Factura no válida.' })

  const [row] = await db.select({ factura: facturas, companhia: companhia.nombrecompanhia })
    .from(facturas).leftJoin(companhia, eq(facturas.idCompanhia, companhia.id)).where(eq(facturas.id, id))
  if (!row) throw createError({ statusCode: 404, message: 'Esa factura no existe.' })

  const lineas = await db.select({
    linea: comisiones,
    cliente: clientes.titular1,
    titular2: clientes.titular2,
    referencia: contratosInversion.referenciaCompania
  })
    .from(comisiones)
    .innerJoin(clientes, eq(comisiones.idCliente, clientes.idCliente))
    .leftJoin(contratosInversion, eq(comisiones.idContrato, contratosInversion.idContrato))
    .where(eq(comisiones.idFactura, id))
    .orderBy(asc(comisiones.fechaDevengo), asc(comisiones.idContrato))

  // Número de cada línea de cartera dentro de su contrato, entre las ya facturadas.
  const contratos = [...new Set(lineas.map(item => item.linea.idContrato))]
  const carteras = contratos.length
    ? await db.select({ id: comisiones.id, idContrato: comisiones.idContrato })
        .from(comisiones)
        .innerJoin(facturas, eq(comisiones.idFactura, facturas.id))
        .where(and(
          inArray(comisiones.idContrato, contratos),
          like(comisiones.concepto, 'Cartera%'),
          isNotNull(comisiones.idFactura),
          ne(facturas.estado, 'anulada')
        ))
        .orderBy(asc(comisiones.fechaDevengo), asc(comisiones.id))
    : []
  const ordinal = new Map<number, number>()
  const cuenta = new Map<string, number>()
  for (const cartera of carteras) {
    const n = (cuenta.get(cartera.idContrato) ?? 0) + 1
    cuenta.set(cartera.idContrato, n)
    ordinal.set(cartera.id, n)
  }

  // La emisora con la que se emitió; si no tenía (facturas anteriores), la emisora actual.
  const [emisor] = row.factura.idEmpresa
    ? await db.select().from(empresas).where(eq(empresas.id, row.factura.idEmpresa))
    : await db.select().from(empresas).where(and(eq(empresas.esEmisora, true), isNull(empresas.fechaBorrado))).orderBy(asc(empresas.id)).limit(1)
  const [destinatario] = await db.select().from(empresas).where(and(eq(empresas.idCompanhia, row.factura.idCompanhia), isNull(empresas.fechaBorrado)))

  // Clientes finales de las líneas, una vez cada uno: «Titular 1 - Titular 2 / Otro cliente».
  const nombresClientes = [...new Set(lineas.map(item => [item.cliente, item.titular2].filter(Boolean).join(' - ')))]

  return {
    ...row.factura,
    companhia: row.companhia,
    emisor: emisor ?? null,
    destinatario: destinatario ?? null,
    clientes: nombresClientes,
    lineas: lineas.map(item => ({
      ...item.linea,
      cliente: item.cliente,
      referencia: item.referencia || null,
      ordinalCartera: ordinal.get(item.linea.id) ?? null
    }))
  }
})
