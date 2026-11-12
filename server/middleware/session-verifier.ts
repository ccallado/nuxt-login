import { and, eq, gt, sql } from 'drizzle-orm'
import { userSessions } from '#server/db/schema'

const publicAuthPaths = new Set([
  '/login',
  '/register',
  '/api/user/login',
  '/api/user/register',
  '/api/user/forgot-password',
  '/api/user/verify-email',
  '/api/user/verify-token',
  '/api/user/update-new-password',
  '/api/auth/google',
  '/api/auth/github',
  '/api/auth/sync-check',
  '/api/_auth/session',
  '/api/admin/sessions-count',
  '/api/send-mail-ethereal'
])

export default defineEventHandler(async (event) => {
  const isPublicAuthPath = publicAuthPaths.has(event.path) || event.path.startsWith('/auth/')
  const config = useRuntimeConfig(event)

  const session = await getUserSession(event)

  if (session?.user?.sessionId) {
    // Una sesión solo sigue activa si hubo actividad real dentro del intervalo permitido.
    const activeSession = await db
      .select({ id: userSessions.id })
      .from(userSessions)
      .where(and(
        eq(userSessions.id, session.user.sessionId),
        gt(
          userSessions.modifiedAt,
          sql`NOW() - CAST(${config.public.intervaloSesionesInactivas} AS interval)`
        )
      ))
      .limit(1)

    // Si no aparece, fue revocada o superó el tiempo de inactividad permitido.
    if (activeSession.length === 0) {
      await db.delete(userSessions).where(eq(userSessions.id, session.user.sessionId))
      await clearUserSession(event)

      if (isPublicAuthPath) return

      throw createError({
        statusCode: 401,
        statusMessage: 'Tu sesión fue cerrada. Inicia sesión de nuevo.'
      })
    }
  }
})
