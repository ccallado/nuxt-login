import { and, asc, eq } from 'drizzle-orm'
import {
  clientes,
  contratosInversion,
  movimientosLiquidaciones,
  usuariosClientes
} from '#server/db/schema'

export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const userId = session?.user?.id

  if (!userId) {
    throw createError({ statusCode: 401, message: 'Debes iniciar sesión para consultar el informe.' })
  }

  const query = getQuery(event)
  const selectedClientId = query.clienteId

  if (selectedClientId !== undefined && typeof selectedClientId !== 'string') {
    throw createError({ statusCode: 400, message: 'El identificador del cliente no es válido.' })
  }

  const clientLinks = await db
    .select({ cliente: clientes })
    .from(usuariosClientes)
    .innerJoin(clientes, eq(usuariosClientes.idCliente, clientes.idCliente))
    .where(selectedClientId
      ? and(
          eq(usuariosClientes.userId, userId),
          eq(usuariosClientes.idCliente, selectedClientId)
        )
      : eq(usuariosClientes.userId, userId)
    )
    .orderBy(asc(clientes.titular1))

  if (clientLinks.length === 0) {
    throw createError({
      statusCode: 404,
      message: selectedClientId
        ? 'No tienes acceso a ese cliente.'
        : 'Tu usuario no tiene ningún cliente asociado para generar el informe.'
    })
  }

  const reports = await Promise.all(clientLinks.map(async ({ cliente }) => {
    const [contratos, movimientos] = await Promise.all([
      db
        .select()
        .from(contratosInversion)
        .where(eq(contratosInversion.idCliente, cliente.idCliente))
        .orderBy(asc(contratosInversion.fechaInicio)),
      db
        .select()
        .from(movimientosLiquidaciones)
        .where(eq(movimientosLiquidaciones.idCliente, cliente.idCliente))
        .orderBy(asc(movimientosLiquidaciones.fechaMov))
    ])

    return { cliente, contratos, movimientos }
  }))

  return { reports }
})
