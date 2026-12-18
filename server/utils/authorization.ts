import type { H3Event } from 'h3'
import type { User } from '#auth-utils'
import { matchesAuthority } from '#shared/utils/form-permissions'

/**
 * Misma regla que `useSAPAuth().checkAuthority` en el cliente, evaluada en el servidor
 * con las autorizaciones guardadas en la sesión cifrada.
 */
export function hasAuthority(
  user: Pick<User, 'authorizations'> | null | undefined,
  objectName: string,
  activity: string,
  orgFilters?: Record<string, string>
): boolean {
  return matchesAuthority(user?.authorizations, objectName, activity, orgFilters)
}

export async function requireSessionUser(event: H3Event): Promise<User> {
  const session = await getUserSession(event)
  if (!session.user) {
    throw createError({ statusCode: 401, message: 'No autenticado.' })
  }
  return session.user
}

export async function requireAuthority(
  event: H3Event,
  objectName: string,
  activity: string,
  message = 'No tienes permiso para realizar esta acción.'
): Promise<User> {
  const user = await requireSessionUser(event)
  if (!hasAuthority(user, objectName, activity)) {
    throw createError({ statusCode: 403, message })
  }
  return user
}

/** Administración: objeto ADMIN con actividad 01 (o '*'), como ya exigían menú y tablas. */
export function requireAdmin(event: H3Event, message?: string) {
  return requireAuthority(event, 'ADMIN', '01', message)
}
