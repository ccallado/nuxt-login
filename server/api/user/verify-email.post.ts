import z from 'zod'
import jwt from 'jsonwebtoken'
import { eq } from 'drizzle-orm'
import { users, userSessions } from '#server/db/schema'
import { account } from 'hub:db:schema'

export default defineEventHandler(async (event) => {
  const bodySchema = z.object({
    token: z.string().min(1)
  })
  const body = await readValidatedBody(event, bodySchema.parse)
  const rawToken = String(body.token || '')
  const token = rawToken.replace(/^"|"$/g, '')
  const config = useRuntimeConfig()

  try {
    // Verificar y decodificar el token JWT
    const decoded = jwt.verify(token, config.secretJwtKey)
    if (typeof decoded === 'string' || typeof decoded.email !== 'string') {
      throw createError({ statusCode: 400, message: 'Invalid or expired token' })
    }

    // Modificación de usuario
    await db.update(users).set({
      emailVerified: true
    }).where(eq(users.email, decoded.email)).returning()
    // Modificación de account
    await db.update(account).set({
      emailVerified: true
    }).where(eq(account.providerAccountId, decoded.email)).returning()

    const user = await db.select().from(users).where(eq(users.email, decoded.email)).limit(1)

    const verifiedUser = user[0]
    if (!verifiedUser) {
      throw createError({
        statusCode: 400,
        message: 'No existe el usuario'
      })
    }

    // console.log({ user })

    const sessionId = crypto.randomUUID()
    await db.insert(userSessions).values({
      id: sessionId,
      userId: verifiedUser.id,
      device: getHeader(event, 'user-agent') || 'Dispositivo Desconocido',
      ipAddress: getHeader(event, 'x-forwarded-for') || event.node.req.socket.remoteAddress || '127.0.0.1'
    })

    await setUserSession(event, {
      user: {
        id: verifiedUser.id,
        sessionId,
        name: verifiedUser.name || verifiedUser.email.split('@')[0] || 'usuario',
        email: verifiedUser.email,
        nombre: verifiedUser.nombre,
        avatar: verifiedUser.avatar ?? '',
        bio: verifiedUser.bio || '',
        authorizations: [],
        sessionCreatedAt: new Date()
      },
      loggedInAt: Date.now()
    })

    // console.log({ sesion })
    return {
      mail: verifiedUser.email
    }
  } catch (error) {
    throw createError({
      statusCode: 400,
      message: 'Invalid or expired token'
    })
  }
})
