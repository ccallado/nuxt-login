import z from 'zod'

const bodySchema = z.object({
  token: z.string().min(1)
})

// Comprueba el enlace de recuperación antes de mostrar el formulario.
// No devuelve el id del usuario: el cambio de contraseña vuelve a validar el token.
export default eventHandler(async (event) => {
  const { token } = await readValidatedBody(event, bodySchema.parse)
  verifyPasswordResetToken(event, token)
  return { valid: true }
})
