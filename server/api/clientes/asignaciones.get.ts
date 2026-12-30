// server/api/clientes/asignaciones.get.ts
// Usuarios con los clientes que tienen asignados (usuarios_clientes) y la lista de clientes,
// para la pantalla "Asignar clientes". Solo CLIENTE 01 (o '*'), quien ve el informe de todos los clientes.
import { asc, isNull } from 'drizzle-orm'
import { clientes, users, usuariosClientes } from '#server/db/schema'

export default defineEventHandler(async (event) => {
  await requireAuthority(event, 'CLIENTE', '01', 'No tienes permiso para asignar clientes.')

  const [userRows, clientRows, links] = await Promise.all([
    db.select({ id: users.id, email: users.email, nombre: users.nombre }).from(users).orderBy(asc(users.email)),
    db.select({ idCliente: clientes.idCliente, titular1: clientes.titular1, titular2: clientes.titular2 })
      .from(clientes)
      .where(isNull(clientes.fechaBorrado))
      .orderBy(asc(clientes.titular1)),
    db.select().from(usuariosClientes)
  ])

  return {
    users: userRows.map(user => ({
      ...user,
      clientes: links.filter(link => link.userId === user.id).map(link => link.idCliente)
    })),
    clientes: clientRows.map(cliente => ({
      idCliente: cliente.idCliente,
      label: `${cliente.idCliente} · ${cliente.titular1}${cliente.titular2 ? ` y ${cliente.titular2}` : ''}`
    }))
  }
})
