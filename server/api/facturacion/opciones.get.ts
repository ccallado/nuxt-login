// Compañías que comisionan y meses con comisiones, para los filtros de la página.
import { asc, eq, sql } from 'drizzle-orm'
import { comisiones } from '#server/db/schema'
import { table_companhia as companhia } from '#server/db/schema/companhia'

export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const [companhias, meses, parametros] = await Promise.all([
    db.select({ id: companhia.id, nombre: companhia.nombrecompanhia }).from(companhia)
      .where(eq(companhia.comisiona, true)).orderBy(asc(companhia.nombrecompanhia)),
    db.selectDistinct({ mes: comisiones.mesFacturacion }).from(comisiones).orderBy(sql`1`),
    leerParametrosFacturacion()
  ])
  return { hoy: hoyMadrid(), companhias, meses: meses.map(row => row.mes), parametros }
})
