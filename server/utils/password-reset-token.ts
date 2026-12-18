import { createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import jwt from 'jsonwebtoken'
import { eq } from 'drizzle-orm'
import { users } from '#server/db/schema'

const INVALID = 'Invalid or expired token'

/**
 * Huella de la contraseña actual del usuario (HMAC del hash guardado).
 * Va dentro del token: en cuanto la contraseña cambia, la huella deja de coincidir
 * y el enlace ya no sirve. Así cada enlace se puede usar una sola vez, sin tablas nuevas.
 */
function passwordFingerprint(event: H3Event, passwordHash: string | null) {
  const { secretJwtKey } = useRuntimeConfig(event)
  return createHmac('sha256', secretJwtKey)
    .update(`password-reset:${passwordHash ?? ''}`)
    .digest('base64url')
}

/** Enlace de "recuperar contraseña": caduca a los 15 minutos y se invalida al cambiar la contraseña. */
export function signPasswordResetToken(event: H3Event, user: { id: number, password: string | null }) {
  const { secretJwtKey } = useRuntimeConfig(event)
  return jwt.sign(
    { userId: user.id, purpose: 'password-reset', pwd: passwordFingerprint(event, user.password) },
    secretJwtKey,
    { expiresIn: '15m' }
  )
}

/**
 * Valida el token del enlace y devuelve el usuario. Solo acepta tokens de forgot-password
 * (purpose = 'password-reset'), no los de verificación de correo, que usan la misma clave.
 */
export async function verifyPasswordResetToken(event: H3Event, rawToken: string): Promise<{ id: number, password: string | null }> {
  const token = rawToken.replace(/^"|"$/g, '')
  const { secretJwtKey } = useRuntimeConfig(event)

  let decoded: string | jwt.JwtPayload
  try {
    decoded = jwt.verify(token, secretJwtKey)
  } catch {
    // Firma inválida o token caducado: mismo error que un token mal formado.
    throw createError({ statusCode: 400, message: INVALID })
  }

  if (
    typeof decoded === 'string'
    || decoded.purpose !== 'password-reset'
    || typeof decoded.userId !== 'number'
    || typeof decoded.pwd !== 'string'
  ) {
    throw createError({ statusCode: 400, message: INVALID })
  }

  const [user] = await db
    .select({ id: users.id, password: users.password })
    .from(users)
    .where(eq(users.id, decoded.userId))
    .limit(1)

  const expected = Buffer.from(passwordFingerprint(event, user?.password ?? null))
  const received = Buffer.from(decoded.pwd)
  if (!user || expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw createError({ statusCode: 400, message: INVALID })
  }

  return user
}
