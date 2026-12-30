// Libera un bloqueo. Cada sesión libera los suyos; un administrador (ADMIN 01) puede borrar cualquiera.
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) throw createError({ statusCode: 400, message: 'Bloqueo no válido.' })

  if (getQuery(event).admin !== undefined) {
    await requireAdmin(event, 'Solo un administrador puede borrar bloqueos de otros usuarios.')
    return { borrado: await desbloquear(id) }
  }
  return { borrado: await desbloquear(id, propietarioDe(user)) }
})
