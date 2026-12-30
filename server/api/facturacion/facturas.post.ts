// Emite la factura de una compañía y un mes con sus líneas devengadas sin facturar (y no excluidas).
// Con ids, solo esas líneas (vista previa de la factura: agrupación y líneas elegidas en la página).
// Número: SERIE-AAAA-NNNN, correlativo por año de emisión.
import { z } from 'zod'
import { and, asc, eq, inArray, isNull, like, lte, sql } from 'drizzle-orm'
import { comisiones, empresas, facturas } from '#server/db/schema'
import { table_companhia as companhia } from '#server/db/schema/companhia'

const bodySchema = z.object({
  idCompanhia: z.number().int().positive(),
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  notas: z.string().trim().max(500).optional(),
  ids: z.array(z.number().int().positive()).min(1).max(5000).optional()
})

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const body = bodySchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, message: 'Indica la compañía y el mes (AAAA-MM).' })
  const { idCompanhia, mes, notas, ids } = body.data

  const [empresa] = await db.select().from(companhia).where(eq(companhia.id, idCompanhia))
  if (!empresa) throw createError({ statusCode: 404, message: 'Esa compañía no existe.' })
  if (!empresa.comisiona) throw createError({ statusCode: 400, message: `${empresa.nombrecompanhia} no genera comisiones.` })

  const hoy = hoyMadrid()
  const { serieFactura } = await leerParametrosFacturacion()

  // Las líneas pendientes de la compañía pasan a la factura: nadie puede recalcular comisiones mientras tanto.
  const { user } = await requireUserSession(event)
  return await conBloqueo(user, 'comisiones', '*', trx => trx.transaction(async (tx) => {
    // Un solo emisor a la vez: el número es correlativo y las líneas no pueden ir a dos facturas.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('facturas'))`)

    const pendientes = and(
      eq(comisiones.idCompanhia, idCompanhia),
      eq(comisiones.mesFacturacion, mes),
      isNull(comisiones.idFactura),
      eq(comisiones.excluida, false),
      lte(comisiones.fechaDevengo, hoy),
      ids ? inArray(comisiones.id, ids) : undefined
    )
    const [totales] = await tx.select({
      lineas: sql<number>`count(*)::int`,
      bruto: sql<string>`coalesce(sum(${comisiones.bruto}), 0)`,
      retencion: sql<string>`coalesce(sum(${comisiones.retencion}), 0)`,
      neto: sql<string>`coalesce(sum(${comisiones.neto}), 0)`
    }).from(comisiones).where(pendientes)
    if (!totales || totales.lineas === 0) {
      throw createError({ statusCode: 409, message: 'No hay comisiones devengadas sin facturar para esa compañía y ese mes.' })
    }
    // Las líneas elegidas tienen que seguir todas por facturar (otra persona pudo facturarlas o excluirlas).
    if (ids && totales.lineas !== new Set(ids).size) {
      throw createError({ statusCode: 409, message: 'Alguna de las líneas elegidas ya no está por facturar. Vuelve a abrir la vista previa.' })
    }

    const prefijo = `${serieFactura}-${hoy.slice(0, 4)}-`
    const [ultima] = await tx.select({ numero: sql<string | null>`max(${facturas.numero})` })
      .from(facturas).where(like(facturas.numero, `${prefijo}%`))
    const siguiente = (ultima?.numero ? Number(ultima.numero.slice(prefijo.length)) : 0) + 1
    const numero = `${prefijo}${String(siguiente).padStart(4, '0')}`

    // Empresa emisora (Facturación › Datos de la empresa); sin ella la factura se emite igual y lo avisa.
    const [emisora] = await tx.select({ id: empresas.id }).from(empresas)
      .where(and(eq(empresas.esEmisora, true), isNull(empresas.fechaBorrado))).orderBy(asc(empresas.id)).limit(1)

    const [factura] = await tx.insert(facturas).values({
      numero,
      idEmpresa: emisora?.id ?? null,
      idCompanhia,
      mesFacturacion: mes,
      fechaEmision: hoy,
      bruto: totales.bruto,
      retencion: totales.retencion,
      neto: totales.neto,
      notas: notas || null
    }).returning()

    await tx.update(comisiones).set({ idFactura: factura!.id }).where(pendientes)
    return { ...factura!, lineas: totales.lineas, companhia: empresa.nombrecompanhia }
  }), `Emisión de factura de ${empresa.nombrecompanhia} (${mes})`)
})
