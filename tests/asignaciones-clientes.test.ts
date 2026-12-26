// /api/clientes/asignaciones: asignar clientes a usuarios (usuarios_clientes). PGlite con las migraciones reales.
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import listar from '../server/api/clientes/asignaciones.get'
import guardar from '../server/api/clientes/asignaciones.put'
import { auth, loginAs, setDb, setRequest, statusOf } from './helpers'

const MIGRATIONS = new URL('../server/db/migrations/postgresql/', import.meta.url)
const client = new PGlite()

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql')).sort()) {
    await client.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8').replaceAll('--> statement-breakpoint', ''))
  }
  await client.exec(`
    INSERT INTO users (id, name, email) VALUES (1, 'u1', 'ana@demo.test'), (2, 'u2', 'beto@demo.test');
    INSERT INTO clientes (id_cliente, titular_1, fecha_corte) VALUES ('CLI-1', 'Ana', '2026-12-31'), ('CLI-2', 'Beatriz', '2026-12-31');
    INSERT INTO usuarios_clientes (user_id, id_cliente) VALUES (1, 'CLI-1');
  `)
  setDb(drizzle(client))
})
afterAll(() => client.close())

const asignados = async (userId: number) => {
  setRequest({})
  return (await listar({} as H3Event)).users.find(user => user.id === userId)?.clientes
}
const put = (body: unknown) => {
  setRequest({ method: 'PUT', body })
  return guardar({} as H3Event)
}

describe('asignar clientes a usuarios', () => {
  it('lista usuarios con sus clientes y los clientes disponibles', async () => {
    loginAs(auth('CLIENTE', '01'))
    setRequest({})
    const data = await listar({} as H3Event)
    expect(data.users).toEqual([
      { id: 1, email: 'ana@demo.test', nombre: 'vacío', clientes: ['CLI-1'] },
      { id: 2, email: 'beto@demo.test', nombre: 'vacío', clientes: [] }
    ])
    expect(data.clientes).toEqual([
      { idCliente: 'CLI-1', label: 'CLI-1 · Ana' },
      { idCliente: 'CLI-2', label: 'CLI-2 · Beatriz' }
    ])
  })

  it('sustituye las asignaciones del usuario', async () => {
    loginAs(auth('CLIENTE', '01'))
    await put({ userId: 2, clientes: ['CLI-1', 'CLI-2', 'CLI-2'] })
    expect(await asignados(2)).toEqual(['CLI-1', 'CLI-2'])
    await put({ userId: 2, clientes: [] })
    expect(await asignados(2)).toEqual([])
    expect(await asignados(1)).toEqual(['CLI-1'])
  })

  it('rechaza usuarios o clientes que no existen y datos mal formados', async () => {
    loginAs(auth('CLIENTE', '01'))
    expect(await statusOf(put({ userId: 99, clientes: [] }))).toBe(404)
    expect(await statusOf(put({ userId: 1, clientes: ['NO-EXISTE'] }))).toBe(400)
    expect(await statusOf(put({ userId: 'uno', clientes: [] }))).toBe(400)
    expect(await asignados(1)).toEqual(['CLI-1'])
  })

  it('exige CLIENTE 01', async () => {
    loginAs(auth('CLIENTE', '03'))
    setRequest({})
    expect(await statusOf(listar({} as H3Event))).toBe(403)
    expect(await statusOf(put({ userId: 1, clientes: [] }))).toBe(403)
    loginAs(null)
    expect(await statusOf(listar({} as H3Event))).toBe(401)
  })
})
