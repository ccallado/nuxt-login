// Bloqueos vigentes con su usuario, sesión y desde cuándo (página de administración de bloqueos).
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return await listarBloqueos()
})
