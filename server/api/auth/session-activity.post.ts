import { eq, sql } from 'drizzle-orm'
import { userSessions } from '#server/db/schema'

export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const sessionId = session.user?.sessionId

  if (!sessionId) {
    throw createError({ statusCode: 401, message: 'No hay una sesión activa.' })
  }

  const [updatedSession] = await db.update(userSessions)
    .set({ modifiedAt: sql`NOW()` })
    .where(eq(userSessions.id, sessionId))
    .returning({ id: userSessions.id })

  if (!updatedSession) {
    throw createError({ statusCode: 401, message: 'La sesión ya no está activa.' })
  }

  return { success: true }
})
