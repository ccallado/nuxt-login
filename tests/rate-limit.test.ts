import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import { checkRateLimit, clearRateLimit, hitRateLimit, MINUTE, recordRateLimitFailure } from '../server/utils/rate-limit'
import { request, setRequest } from './helpers'

const event = {} as H3Event
const statusOfSync = (fn: () => void) => {
  try {
    fn()
    return 'ok'
  } catch (error) {
    return (error as { statusCode?: number }).statusCode
  }
}

describe('limitador de intentos', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setRequest({})
  })
  afterEach(() => vi.useRealTimers())

  it('hitRateLimit: responde 429 al superar el límite, con Retry-After', () => {
    for (let i = 0; i < 3; i++) expect(statusOfSync(() => hitRateLimit(event, 'hit', 3, 15 * MINUTE))).toBe('ok')
    expect(statusOfSync(() => hitRateLimit(event, 'hit', 3, 15 * MINUTE))).toBe(429)
    expect(request.responseHeaders['Retry-After']).toBe(900)
  })

  it('la ventana caduca y se vuelve a permitir', () => {
    for (let i = 0; i < 2; i++) hitRateLimit(event, 'ventana', 2, MINUTE)
    expect(statusOfSync(() => hitRateLimit(event, 'ventana', 2, MINUTE))).toBe(429)
    vi.advanceTimersByTime(MINUTE + 1)
    expect(statusOfSync(() => hitRateLimit(event, 'ventana', 2, MINUTE))).toBe('ok')
  })

  it('login: solo cuentan los fallos y un acierto reinicia la cuenta', () => {
    const key = 'login:account:demo'
    for (let i = 0; i < 5; i++) {
      expect(statusOfSync(() => checkRateLimit(event, key, 5, 15 * MINUTE))).toBe('ok')
      recordRateLimitFailure(key, 15 * MINUTE)
    }
    expect(statusOfSync(() => checkRateLimit(event, key, 5, 15 * MINUTE))).toBe(429)
    clearRateLimit(key)
    expect(statusOfSync(() => checkRateLimit(event, key, 5, 15 * MINUTE))).toBe('ok')
  })

  it('cada clave lleva su propia cuenta', () => {
    hitRateLimit(event, 'clave-a', 1, MINUTE)
    expect(statusOfSync(() => hitRateLimit(event, 'clave-a', 1, MINUTE))).toBe(429)
    expect(statusOfSync(() => hitRateLimit(event, 'clave-b', 1, MINUTE))).toBe('ok')
  })
})
