import { loginSchema } from '#shared/zod/login.schema'
import { eq } from 'drizzle-orm'
import { users, userSessions } from '#server/db/schema'
import bcrypt from 'bcryptjs'
import { actualizaSession } from '~~/server/utils/actualiza-session'
import z from 'zod'
import { sendVerificationEmail } from '~~/server/utils/send-verification-email'

export default defineEventHandler(async (event) => {
  const { email, password } = await readValidatedBody(event, loginSchema.parse)

  const matchingUsers = await db
    .select()
    .from(users)
    .where(eq(email === 'ADMIN' ? users.name : users.email, email))
    .limit(2)

  if (matchingUsers.length > 1) {
    throw createError({
      statusCode: 409,
      message: 'Hay varias cuentas llamadas ADMIN. Inicia sesión con tu correo.'
    })
  }

  const [user] = matchingUsers

  if (!user) {
    throw createError({
      statusCode: 404,
      message: 'No existe el usuario'
    })
  }

  const isAdminWithoutEmail = user.name === 'ADMIN'
    && !z.email().safeParse(user.email).success

  if (!user.emailVerified && !isAdminWithoutEmail) {
    try {
      await sendVerificationEmail(event, user.email)
    } catch (error) {
      throw createError({
        statusCode: 502,
        message: 'No se pudo enviar el correo de verificación. Inténtalo de nuevo más tarde.',
        cause: error
      })
    }

    throw createError({
      statusCode: 401,
      message: 'Tu correo aún no está verificado. Hemos enviado un enlace para confirmarlo.'
    })
  }

  const isPasswordValid = user.password ? await bcrypt.compare(password, user.password) : false

  if (!isPasswordValid) {
    throw createError({
      statusCode: 401,
      message: 'Invalid password'
    })
  }

  const sessionId = crypto.randomUUID()
  const userAgent = getHeader(event, 'user-agent') || 'Dispositivo Desconocido'
  const ip = getHeader(event, 'x-forwarded-for') || event.node.req.socket.remoteAddress || '127.0.0.1'

  await db.insert(userSessions).values({
    id: sessionId,
    userId: user.id,
    device: userAgent,
    ipAddress: ip
  })

  await setUserSession(event, {
    user: {
      id: user.id,
      sessionId,
      name: user.name || user.email.split('@')[0] || 'usuario',
      email: user.email,
      nombre: user.nombre,
      avatar: user.avatar ?? '',
      bio: user.bio ?? '',
      authorizations: [],
      sessionCreatedAt: new Date()
    },
    loggedInAt: Date.now()
  })

  await actualizaSession(event)

  return {
    message: 'Login correcto'
  }
})
