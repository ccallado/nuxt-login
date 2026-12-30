// Simula el entorno de Nitro: las funciones que en el servidor real llegan por auto-import.
// Cada test ajusta la petición, el usuario de la sesión y la base de datos con los helpers de ./helpers.
import * as authorization from '../server/utils/authorization'
import * as menuAccess from '../server/utils/menu-access'
import * as tableAccess from '../server/utils/table-access'
import * as rowScope from '../server/utils/row-scope'
import * as errorInfo from '../server/utils/error-info'
import * as bloqueos from '../server/utils/bloqueos'
import * as borradoLogico from '../server/utils/borrado-logico'
import { request } from './helpers'

class HttpError extends Error {
  constructor(public statusCode: number, message: string, public data?: unknown) {
    super(message)
  }
}

Object.assign(globalThis, {
  defineEventHandler: <T>(handler: T) => handler,
  createError: ({ statusCode, message, data }: { statusCode: number, message: string, data?: unknown }) => new HttpError(statusCode, message, data),
  getUserSession: async () => ({ user: request.user }),
  requireUserSession: async () => {
    if (!request.user) throw new HttpError(401, 'Debes iniciar sesión.')
    return { user: request.user }
  },
  getQuery: () => request.query,
  getMethod: () => request.method,
  readBody: async () => request.body,
  getRequestIP: () => request.ip,
  setHeader: () => {},
  setResponseHeader: (_event: unknown, name: string, value: unknown) => {
    request.responseHeaders[name] = value
  },
  useRuntimeConfig: () => ({ secretJwtKey: 'clave-de-prueba' }),
  ...authorization,
  ...menuAccess,
  ...tableAccess,
  ...rowScope,
  ...errorInfo,
  ...bloqueos,
  ...borradoLogico
})
