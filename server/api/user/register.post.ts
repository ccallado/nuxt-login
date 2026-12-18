import { eq } from 'drizzle-orm'
import { users, account } from '#server/db/schema'
import bcrypt from 'bcryptjs'
import { z } from 'zod'

// El registro solo admite correos (el esquema del login admite además 'ADMIN').
const registerSchema = z.object({
  email: z.email('Introduce un correo válido'),
  password: z.string('Password is required').min(6, 'Must be at least 6 characters')
})

// Misma respuesta exista o no el correo: el registro no revela qué cuentas hay.
const RESPONSE = { message: 'Si el correo es válido, recibirás un enlace para verificarlo.' }

/** Nombre de usuario a partir del correo, sin permitir 'ADMIN' (el login por nombre lo reserva al administrador). */
function usernameFromEmail(email: string) {
  const base = email.split('@')[0] || 'usuario'
  return base.toUpperCase() === 'ADMIN' ? `${base}_usuario` : base
}

export default eventHandler(async (event) => {
  hitRateLimit(event, `register:ip:${clientIp(event)}`, 5, HOUR)

  const { email, password } = await readValidatedBody(event, registerSchema.parse)

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  if (existing) {
    // No se envía nada: así nadie puede usar el registro para mandar correos a cuentas ajenas.
    // Si la cuenta no está verificada, su dueño recibe el enlace al iniciar sesión con su contraseña.
    return RESPONSE
  }

  const hashedPassword = await bcrypt.hash(password, 10)
  const username = usernameFromEmail(email)

  try {
    // Usuario y cuenta en la misma transacción: si falla una inserción, no queda nada a medias.
    await db.transaction(async (tx) => {
      const [newUser] = await tx.insert(users).values({
        name: username,
        email,
        emailVerified: false,
        password: hashedPassword,
        avatar: '',
        bio: '',
        nombre: username
      }).returning({ insertedId: users.id })

      if (!newUser) {
        throw createError({ statusCode: 500, message: 'No se pudo crear el usuario.' })
      }

      await tx.insert(account).values({
        userId: newUser.insertedId,
        provider: 'email',
        providerAccountId: email,
        emailVerified: false
      })
    })
  } catch (error) {
    // Dos registros simultáneos con el mismo correo: el segundo choca con la restricción única.
    if (errorInfo(error).code === '23505') return RESPONSE
    console.error('Error al guardar el usuario:', errorInfo(error).message)
    throw createError({ statusCode: 500, message: 'No se pudo completar el registro.' })
  }

  try {
    hitRateLimit(event, `verification-mail:${email.toLowerCase()}`, 3, HOUR)
    await sendVerificationEmail(event, email)
  } catch (error) {
    // El usuario ya existe: podrá pedir otro enlace iniciando sesión.
    console.error('No se pudo enviar el correo de verificación:', errorInfo(error).message)
  }

  return RESPONSE
})
