import { eq, sql } from 'drizzle-orm'
import { userSessions, users } from '#server/db/schema'
import { cleanupInactiveSessions } from '~~/server/utils/cleanup-inactive-sessions'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)

  try {
    await cleanupInactiveSessions(config.public.intervaloSesionesInactivas)

    const [result] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))

    if (!result) {
      throw new Error('La consulta de sesiones no devolvió resultados')
    }

    return { total: result.total }
  } catch (error) {
    console.error('❌ Error en conteo rápido de sesiones:', error)
    throw createError({
      statusCode: 500,
      statusMessage: 'No se pudo actualizar el conteo de sesiones',
      cause: error
    })
  }
})
