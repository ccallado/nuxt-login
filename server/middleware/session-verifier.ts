import { and, eq, gt, sql } from 'drizzle-orm'
import { userSessions } from '#server/db/schema'

// Endpoints de /api que se pueden llamar sin sesión iniciada.
// Las rutas /api/_* son internas de módulos (nuxt-auth-utils, @nuxt/icon, NuxtHub) y también quedan fuera.
const publicApiPaths = new Set([
  '/api/user/login',
  '/api/user/register',
  '/api/user/forgot-password',
  '/api/user/verify-email',
  '/api/user/verify-token',
  '/api/user/update-new-password',
  '/api/auth/google',
  '/api/auth/github',
  '/api/auth/sync-check',
  '/api/auth/session-activity',
  // Menú lateral: sin sesión solo devuelve los elementos sin objeto de autorización.
  '/api/admin/menu-items'
])

export default defineEventHandler(async (event) => {
  const pathname = getRequestURL(event).pathname
  const isApi = pathname.startsWith('/api/')
  const isPublicPath = !isApi
    || pathname.startsWith('/api/_')
    || publicApiPaths.has(pathname)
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

      if (isPublicPath) return

      throw createError({
        statusCode: 401,
        statusMessage: 'Tu sesión fue cerrada. Inicia sesión de nuevo.'
      })
    }

    return
  }

  // Sin sesión: solo se permiten las páginas y los endpoints públicos.
  if (!isPublicPath) {
    throw createError({ statusCode: 401, statusMessage: 'Debes iniciar sesión.' })
  }
})
