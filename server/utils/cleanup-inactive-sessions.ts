import { gt, lt, sql } from 'drizzle-orm'
import { userSessions } from '#server/db/schema'

export async function cleanupInactiveSessions(inactivityInterval: string) {
  await db.update(userSessions)
    .set({ modifiedAt: sql`NOW()` })
    .where(gt(userSessions.modifiedAt, sql`NOW()`))

  await db.delete(userSessions)
    .where(
      lt(
        userSessions.modifiedAt,
        sql`NOW() - CAST(${inactivityInterval} AS interval)`
      )
    )
}
