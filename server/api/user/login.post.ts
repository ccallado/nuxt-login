import { loginSchema } from '#shared/zod/login.schema'
import { eq } from 'drizzle-orm'
import { users, userSessions } from '#server/db/schema'
import bcrypt from 'bcryptjs'
import { actualizaSession } from '~~/server/utils/actualiza-session'
import z from 'zod'
import { sendVerificationEmail } from '~~/server/utils/send-verification-email'

// Hash bcrypt de una contraseña aleatoria que nadie conoce: solo sirve para igualar tiempos.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomUUID(), 10)

// Mismo mensaje para "no existe" y "contraseña incorrecta": no revela qué correos están registrados.
const INVALID_CREDENTIALS = 'Usuario o contraseña incorrectos.'
const LOGIN_WINDOW = 15 * MINUTE

export default defineEventHandler(async (event) => {
  hitRateLimit(event, `login:ip:${clientIp(event)}`, 30, LOGIN_WINDOW)

  const { email, password } = await readValidatedBody(event, loginSchema.parse)

  // Fallos por cuenta: tras 5 seguidos se bloquea 15 minutos (exista la cuenta o no).
  const accountKey = `login:account:${email.toLowerCase()}`
  checkRateLimit(event, accountKey, 5, LOGIN_WINDOW)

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

  // La contraseña se comprueba antes que nada más. Si no hay usuario se compara igualmente
  // contra un hash ficticio para que la respuesta tarde lo mismo.
  const isPasswordValid = await bcrypt.compare(password, user?.password ?? DUMMY_PASSWORD_HASH)

  if (!user || !user.password || !isPasswordValid) {
    recordRateLimitFailure(accountKey, LOGIN_WINDOW)
    throw createError({ statusCode: 401, message: INVALID_CREDENTIALS })
  }

  clearRateLimit(accountKey)

  const isAdminWithoutEmail = user.name === 'ADMIN'
    && !z.email().safeParse(user.email).success

  // Solo con la contraseña correcta se reenvía la verificación: nadie puede provocar correos a cuentas ajenas.
  if (!user.emailVerified && !isAdminWithoutEmail) {
    hitRateLimit(event, `verification-mail:${user.email.toLowerCase()}`, 3, HOUR)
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
