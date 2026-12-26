import { and, asc, eq } from 'drizzle-orm'
import {
  clientes,
  contratosInversion,
  movimientosLiquidaciones,
  usuariosClientes
} from '#server/db/schema'

export default defineEventHandler(async (event) => {
  const user = await requireSessionUser(event)

  // CLIENTE 01 (o '*'): informe de todos los clientes. CLIENTE 03: solo los asociados al usuario
  // (usuarios_clientes). Sin ninguna de las dos, nada: la página exige lo mismo en el navegador.
  const seeAllClients = hasAuthority(user, 'CLIENTE', '01')
  if (!seeAllClients && !hasAuthority(user, 'CLIENTE', '03')) {
    throw createError({ statusCode: 403, message: 'No tienes permiso para consultar el informe de inversiones.' })
  }

  const query = getQuery(event)
  const selectedClientId = query.clienteId

  if (selectedClientId !== undefined && typeof selectedClientId !== 'string') {
    throw createError({ statusCode: 400, message: 'El identificador del cliente no es válido.' })
  }

  const clientLinks = seeAllClients
    ? await db
        .select({ cliente: clientes })
        .from(clientes)
        .where(selectedClientId ? eq(clientes.idCliente, selectedClientId) : undefined)
        .orderBy(asc(clientes.titular1))
    : await db
        .select({ cliente: clientes })
        .from(usuariosClientes)
        .innerJoin(clientes, eq(usuariosClientes.idCliente, clientes.idCliente))
        .where(selectedClientId
          ? and(
              eq(usuariosClientes.userId, user.id),
              eq(usuariosClientes.idCliente, selectedClientId)
            )
          : eq(usuariosClientes.userId, user.id)
        )
        .orderBy(asc(clientes.titular1))

  if (clientLinks.length === 0) {
    throw createError({
      statusCode: 404,
      message: selectedClientId
        ? (seeAllClients ? 'Ese cliente no existe.' : 'No tienes acceso a ese cliente.')
        : (seeAllClients ? 'No hay clientes para generar el informe.' : 'Tu usuario no tiene ningún cliente asociado para generar el informe.')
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
