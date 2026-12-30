import { eq } from 'drizzle-orm'
import { users } from '#server/db/schema'
import { profileSchema } from '#shared/zod/profile.schema'

export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)

  if (!session?.user?.id) {
    throw createError({
      statusCode: 401,
      message: 'Unauthorized'
    })
  }

  const { email, name, username, avatar, bio } = await readValidatedBody(event, profileSchema.parse)

  const user = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1)

  if (user.length === 0) {
    throw createError({
      statusCode: 400,
      message: 'No existe el usuario'
    })
  }

  // Modificación de usuario
  const sessionUser = session.user
  const updateUser = await conBloqueo(sessionUser, 'users', String(sessionUser.id), tx => tx.update(users).set({
    nombre: name,
    email: email,
    name: username,
    avatar: avatar,
    bio: bio
    // createdAt: new Date().getTime()
  }).where(eq(users.id, sessionUser.id)).returning(), 'Perfil')

  const updatedUser = updateUser[0]
  if (!updatedUser) {
    throw createError({ statusCode: 500, message: 'No se pudo actualizar el usuario' })
  }

  await setUserSession(event, {
    user: {
      ...session.user,
      name: updatedUser.name,
      email: updatedUser.email,
      nombre: updatedUser.nombre,
      avatar: updatedUser.avatar,
      bio: updatedUser.bio ?? ''
    },
    loggedInAt: Date.now()
  })

  return {
  }
})
