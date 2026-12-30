// Renueva un bloqueo de edición de la propia sesión (el formulario lo hace mientras sigue en modo edición).
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) throw createError({ statusCode: 400, message: 'Bloqueo no válido.' })
  const bloqueo = await renovarBloqueo(id, propietarioDe(user))
  if (!bloqueo) throw createError({ statusCode: 404, message: 'El bloqueo ya no existe: vuelve a entrar en modo edición.' })
  return { id: bloqueo.id, expira: bloqueo.expiraAt }
})
