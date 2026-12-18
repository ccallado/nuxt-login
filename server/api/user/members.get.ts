import { users } from '#server/db/schema'
import { asc } from 'drizzle-orm'

export default eventHandler(async (event) => {
  // Listado de todos los miembros: pantalla de administración (Usuarios), solo ADMIN 01.
  await requireAdmin(event)

  const userss = await db.select().from(users).orderBy(asc(users.nombre))

  if (userss.length === 0) {
    throw createError({
      statusCode: 400,
      message: 'No existe el usuario'
    })
  }

  // console.log({ userss })
  return userss.map(user => ({
    name: user.name,
    username: user.nombre,
    role: 'member' as const,
    avatar: user.avatar
  }))
})
