/**
 * Lee de forma segura los datos habituales de un error capturado (catch recibe `unknown`):
 * mensaje, statusCode de h3 y código de PostgreSQL (por ejemplo '23505', clave duplicada), también si viene en `cause`.
 */
export function errorInfo(error: unknown): { message: string, statusCode?: number, code?: string } {
  const value = (error && typeof error === 'object' ? error : {}) as Record<string, unknown>
  return {
    message: error instanceof Error ? error.message : typeof value.message === 'string' ? value.message : String(error ?? ''),
    statusCode: typeof value.statusCode === 'number' ? value.statusCode : undefined,
    // Drizzle envuelve el error de PostgreSQL: el código puede venir en `cause`.
    code: typeof value.code === 'string' ? value.code : value.cause ? errorInfo(value.cause).code : undefined
  }
}
