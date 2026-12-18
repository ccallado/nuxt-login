import type { H3Event } from 'h3'

// Limitador de intentos en memoria (ventana fija). Vale para una sola instancia del servidor:
// si se despliegan varias, cada una lleva su propia cuenta y habría que pasarlo a Redis o a la base de datos.

interface Bucket {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()
let lastCleanup = 0

function currentBucket(key: string, windowMs: number): Bucket {
  const now = Date.now()

  // Limpieza ocasional para que el mapa no crezca sin límite.
  if (now - lastCleanup > 60_000) {
    lastCleanup = now
    for (const [k, b] of buckets) {
      if (b.resetAt <= now) buckets.delete(k)
    }
  }

  let bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs }
    buckets.set(key, bucket)
  }
  return bucket
}

function tooManyRequests(event: H3Event, bucket: Bucket): never {
  const seconds = Math.max(1, Math.ceil((bucket.resetAt - Date.now()) / 1000))
  setResponseHeader(event, 'Retry-After', seconds)
  const minutes = Math.ceil(seconds / 60)
  throw createError({
    statusCode: 429,
    message: `Demasiados intentos. Inténtalo de nuevo en ${minutes} minuto${minutes === 1 ? '' : 's'}.`
  })
}

/** Cuenta un intento y lanza 429 si se supera el límite en la ventana. */
export function hitRateLimit(event: H3Event, key: string, limit: number, windowMs: number) {
  const bucket = currentBucket(key, windowMs)
  bucket.count++
  if (bucket.count > limit) tooManyRequests(event, bucket)
}

/** Lanza 429 si ya se alcanzó el límite, sin contar este intento (para contar solo los fallos). */
export function checkRateLimit(event: H3Event, key: string, limit: number, windowMs: number) {
  const bucket = currentBucket(key, windowMs)
  if (bucket.count >= limit) tooManyRequests(event, bucket)
}

/** Cuenta un fallo sin lanzar error (se lanzará en el siguiente checkRateLimit). */
export function recordRateLimitFailure(key: string, windowMs: number) {
  currentBucket(key, windowMs).count++
}

export function clearRateLimit(key: string) {
  buckets.delete(key)
}

/** IP del cliente según la conexión. No se confía en X-Forwarded-For, que el cliente puede falsear. */
export function clientIp(event: H3Event) {
  return getRequestIP(event) ?? 'desconocida'
}

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
