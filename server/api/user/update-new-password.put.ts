import { newpasswordSchema } from '#shared/zod/new-password.schema'
import { eq } from 'drizzle-orm'
import { users } from '#server/db/schema'
import bcrypt from 'bcryptjs'

export default eventHandler(async (event) => {
  const { token, new1 } = await readValidatedBody(event, newpasswordSchema.parse)

  // El usuario sale del token firmado, nunca de un id enviado por el cliente.
  const userId = verifyPasswordResetToken(event, token)

  const hashedNewPassword = await bcrypt.hash(new1, 10)

  const updated = await db.update(users)
    .set({ password: hashedNewPassword, modifiedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id })

  if (updated.length === 0) {
    throw createError({ statusCode: 400, message: 'Invalid or expired token' })
  }

  return {}
})
