import { beforeEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { requireAdmin, requireAuthority, requireSessionUser } from '../server/utils/authorization'
import { auth, loginAs, statusOf } from './helpers'

const event = {} as H3Event

describe('autorización en el servidor', () => {
  beforeEach(() => loginAs(null))

  it('sin sesión responde 401', async () => {
    expect(await statusOf(requireSessionUser(event))).toBe(401)
    expect(await statusOf(requireAdmin(event))).toBe(401)
  })

  it('con sesión pero sin la autorización responde 403', async () => {
    loginAs(auth('CLIENTE', '03'))
    expect(await statusOf(requireSessionUser(event))).toBe('ok')
    expect(await statusOf(requireAuthority(event, 'CLIENTE', '02'))).toBe(403)
    expect(await statusOf(requireAdmin(event))).toBe(403)
  })

  it('administrador: ADMIN con 01 o *', async () => {
    loginAs(auth('ADMIN', '01'))
    expect(await statusOf(requireAdmin(event))).toBe('ok')
    loginAs(auth('ADMIN', '*'))
    expect(await statusOf(requireAdmin(event))).toBe('ok')
    loginAs(auth('ADMIN', '03'))
    expect(await statusOf(requireAdmin(event))).toBe(403)
  })
})
