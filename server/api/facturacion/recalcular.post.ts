// Vuelve a calcular las líneas de comisión que no están facturadas (server/utils/facturacion.ts).
export default defineEventHandler(async (event) => {
  await requireFacturacion(event)
  const { user } = await requireUserSession(event)
  // Recalcular rehace todas las líneas sin facturar: se bloquea la tabla de comisiones entera.
  return await conBloqueo(user, 'comisiones', '*', tx => recalcularComisiones(tx), 'Recalcular comisiones')
})
