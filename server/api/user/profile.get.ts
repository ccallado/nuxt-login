import { eq } from 'drizzle-orm'
import { users } from '#server/db/schema'

export default eventHandler(async (event) => {
  const session = await getUserSession(event)

  if (!session?.user?.id) {
    throw createError({
      statusCode: 401,
      message: 'Unauthorized'
    })
  }

  const user = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1)

  const currentUser = user[0]
  if (!currentUser) {
    throw createError({
      statusCode: 400,
      message: 'No existe el usuario'
    })
  }

  return {
    name: currentUser.name,
    email: currentUser.email,
    nombre: currentUser.nombre,
    avatar: currentUser.avatar,
    bio: currentUser.bio
  }
})
