import { newpasswordSchema } from '#shared/zod/new-password.schema'
import { and, eq, isNull } from 'drizzle-orm'
import { users } from '#server/db/schema'
import bcrypt from 'bcryptjs'

export default eventHandler(async (event) => {
  hitRateLimit(event, `reset-password:ip:${clientIp(event)}`, 20, 15 * MINUTE)

  const { token, new1 } = await readValidatedBody(event, newpasswordSchema.parse)

  // El usuario sale del token firmado, nunca de un id enviado por el cliente.
  const user = await verifyPasswordResetToken(event, token)

  const hashedNewPassword = await bcrypt.hash(new1, 10)

  // Solo se actualiza si la contraseña sigue siendo la del momento de validar el token:
  // si dos peticiones usan el mismo enlace a la vez, solo una lo consigue.
  const updated = await db.update(users)
    .set({ password: hashedNewPassword, modifiedAt: new Date() })
    .where(and(
      eq(users.id, user.id),
      user.password === null ? isNull(users.password) : eq(users.password, user.password)
    ))
    .returning({ id: users.id })

  if (updated.length === 0) {
    throw createError({ statusCode: 400, message: 'Invalid or expired token' })
  }

  return {}
})
