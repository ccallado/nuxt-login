import { passwordSchema } from '#shared/zod/password.schema'
import { eq } from 'drizzle-orm'
import { users } from '#server/db/schema'
import bcrypt from 'bcryptjs'
import z from 'zod'
import { sendVerificationEmail } from '~~/server/utils/send-verification-email'

export default eventHandler(async (event) => {
  const session = await getUserSession(event)

  if (!session?.user?.id) {
    throw createError({
      statusCode: 401,
      message: 'Unauthorized'
    })
  }

  const { current, new1, email } = await readValidatedBody(event, passwordSchema.parse)

  const user = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1)

  const currentUser = user[0]
  if (!currentUser) {
    throw createError({
      statusCode: 400,
      message: 'No existe el usuario'
    })
  }

  const isPasswordValid = currentUser.password
    ? await bcrypt.compare(current, currentUser.password)
    : false

  if (!isPasswordValid) {
    throw createError({
      statusCode: 401,
      message: 'Invalid password'
    })
  }

  const needsEmail = currentUser.name === 'ADMIN'
    && !z.email().safeParse(currentUser.email).success

  let emailToSave: string | undefined
  if (needsEmail) {
    if (!email) {
      throw createError({
        statusCode: 400,
        message: 'Introduce un correo para completar el cambio de contraseña'
      })
    }

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1)

    if (existingUser && existingUser.id !== currentUser.id) {
      throw createError({
        statusCode: 409,
        message: 'Ese correo ya está asociado a otra cuenta. Prueba con otra dirección; no se guardaron los cambios.'
      })
    }

    emailToSave = email
  } else if (email !== undefined) {
    throw createError({
      statusCode: 400,
      message: 'No se puede cambiar el correo de este usuario desde esta pantalla'
    })
  }

  const hashedNewPassword = await bcrypt.hash(new1, 10)

  if (emailToSave) {
    try {
      await sendVerificationEmail(event, emailToSave)
    } catch (error) {
      throw createError({
        statusCode: 502,
        message: 'No se pudo enviar el correo de verificación. No se guardaron los cambios; inténtalo de nuevo más tarde.',
        cause: error
      })
    }
  }

  const updateValues = emailToSave
    ? {
        password: hashedNewPassword,
        email: emailToSave,
        emailVerified: false
      }
    : { password: hashedNewPassword }

  await conBloqueo(session.user!, 'users', String(currentUser.id), tx => tx.update(users)
    .set(updateValues)
    .where(eq(users.id, currentUser.id)), 'Cambio de contraseña')

  return {}
})
