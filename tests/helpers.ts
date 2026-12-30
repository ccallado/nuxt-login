import type { SAPAuthorization } from '#shared/utils/sap-schema'

type Authorizations = SAPAuthorization[]

/** Estado de la petición simulada que leen los globales de tests/setup.ts. */
export const request = {
  method: 'GET',
  query: {} as Record<string, unknown>,
  body: undefined as unknown,
  ip: '127.0.0.1',
  user: null as { id: number, authorizations: Authorizations, name?: string, email?: string, sessionId?: string } | null,
  responseHeaders: {} as Record<string, unknown>
}

export function setRequest(values: Partial<typeof request>) {
  Object.assign(request, { method: 'GET', query: {}, body: undefined, responseHeaders: {} }, values)
}

export function loginAs(authorizations: Authorizations | null) {
  request.user = authorizations ? { id: 1, authorizations } : null
}

/** Rol con una actividad sobre un objeto (por ejemplo auth('CLIENTE', '01', '03')). */
export function auth(object: string, ...activities: string[]): Authorizations {
  return [{ object, fields: { ACTVT: activities } }]
}

export function setDb(db: unknown) {
  (globalThis as Record<string, unknown>).db = db
}

/** Ejecuta la promesa y devuelve el statusCode del error, o 'ok'. */
export async function statusOf(promise: Promise<unknown>) {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return (error as { statusCode?: number }).statusCode ?? error
  }
}
