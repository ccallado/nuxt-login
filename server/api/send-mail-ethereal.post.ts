// server/api/send-mail-ethereal.post.ts
// Envío manual de correo (pruebas SMTP). Solo administradores: el resto del servidor
// usa directamente la utilidad sendMail().
export default defineEventHandler(async (event) => {
  await requireAdmin(event, 'No tienes permiso para enviar correos.')

  const { to, subject, text, html } = await readBody(event)

  try {
    const data = await sendMail(event, { to, subject, text, html })
    return { success: true, data }
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const err = error as any
    throw createError({
      statusCode: err.statusCode || 500,
      message: err.message || 'Error al procesar el envío de correo.'
    })
  }
})
