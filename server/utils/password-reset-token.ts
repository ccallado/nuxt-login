import type { H3Event } from 'h3'
import jwt from 'jsonwebtoken'

/**
 * Valida el JWT del enlace de "recuperar contraseña" y devuelve el id del usuario.
 * Solo acepta tokens emitidos por forgot-password (purpose = 'password-reset'),
 * no los de verificación de correo, que se firman con la misma clave.
 */
export function verifyPasswordResetToken(event: H3Event, rawToken: string): number {
  const token = rawToken.replace(/^"|"$/g, '')
  const { secretJwtKey } = useRuntimeConfig(event)

  try {
    const decoded = jwt.verify(token, secretJwtKey)
    if (
      typeof decoded !== 'string'
      && decoded.purpose === 'password-reset'
      && typeof decoded.userId === 'number'
    ) {
      return decoded.userId
    }
  } catch {
    // Firma inválida o token caducado: mismo error que un token mal formado.
  }

  throw createError({ statusCode: 400, message: 'Invalid or expired token' })
}
