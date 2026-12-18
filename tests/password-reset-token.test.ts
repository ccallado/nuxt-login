import { beforeEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import jwt from 'jsonwebtoken'
import { signPasswordResetToken, verifyPasswordResetToken } from '../server/utils/password-reset-token'
import { setDb, statusOf } from './helpers'

const event = {} as H3Event
const SECRET = 'clave-de-prueba' // la de useRuntimeConfig en tests/setup.ts

describe('token de recuperación de contraseña', () => {
  const user = { id: 7, password: '$2b$10$hashOriginal' as string | null }

  beforeEach(() => {
    user.password = '$2b$10$hashOriginal'
    setDb({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ ...user }] }) }) }) })
  })

  it('es válido mientras la contraseña no cambie', async () => {
    const token = signPasswordResetToken(event, user)
    expect((await verifyPasswordResetToken(event, token)).id).toBe(7)
    expect((await verifyPasswordResetToken(event, `"${token}"`)).id).toBe(7)
  })

  it('deja de servir en cuanto se cambia la contraseña (un solo uso)', async () => {
    const token = signPasswordResetToken(event, user)
    user.password = '$2b$10$hashNuevo'
    expect(await statusOf(verifyPasswordResetToken(event, token))).toBe(400)
  })

  it('rechaza tokens de otro tipo, manipulados o caducados', async () => {
    const tokens = [
      jwt.sign({ userId: 7, purpose: 'password-reset' }, SECRET), // formato antiguo, sin huella
      jwt.sign({ email: 'a@b.c' }, SECRET), // verificación de correo
      jwt.sign({ userId: 7, purpose: 'password-reset', pwd: 'x' }, SECRET), // huella falsa
      jwt.sign({ userId: 7, purpose: 'password-reset', pwd: 'x' }, 'otra-clave'),
      jwt.sign({ userId: 7, purpose: 'password-reset', pwd: 'x', exp: Math.floor(Date.now() / 1000) - 60 }, SECRET),
      'no-es-un-token'
    ]
    for (const token of tokens) {
      expect(await statusOf(verifyPasswordResetToken(event, token))).toBe(400)
    }
  })

  it('rechaza el token si el usuario ya no existe', async () => {
    const token = signPasswordResetToken(event, user)
    setDb({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) })
    expect(await statusOf(verifyPasswordResetToken(event, token))).toBe(400)
  })
})
