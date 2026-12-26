// /api/informe: qué clientes ve cada usuario. PostgreSQL en memoria (PGlite) con las migraciones reales.
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import informe from '../server/api/informe.get'
import { auth, loginAs, request, setDb, setRequest, statusOf } from './helpers'

const MIGRATIONS = new URL('../server/db/migrations/postgresql/', import.meta.url)
const client = new PGlite()

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql')).sort()) {
    await client.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8').replaceAll('--> statement-breakpoint', ''))
  }
  await client.exec(`
    INSERT INTO users (id, name, email) VALUES (1, 'u1', 'u1@demo.test'), (2, 'u2', 'u2@demo.test');
    INSERT INTO clientes (id_cliente, titular_1, fecha_corte) VALUES ('CLI-1', 'Ana', '2026-12-31'), ('CLI-2', 'Beatriz', '2026-12-31'), ('CLI-3', 'Carlos', '2026-12-31');
    INSERT INTO usuarios_clientes (user_id, id_cliente) VALUES (1, 'CLI-2');
  `)
  setDb(drizzle(client))
})
afterAll(() => client.close())

async function clientesVistos(clienteId?: string) {
  setRequest({ query: clienteId ? { clienteId } : {} })
  const { reports } = await informe({} as H3Event)
  return reports.map(report => report.cliente.idCliente)
}

function loginComo(authorizations: ReturnType<typeof auth>) {
  loginAs(authorizations)
  request.user!.id = 1
}

describe('informe de inversiones', () => {
  it('CLIENTE 01 ve el informe de todos los clientes', async () => {
    loginComo(auth('CLIENTE', '01'))
    expect(await clientesVistos()).toEqual(['CLI-1', 'CLI-2', 'CLI-3'])
    expect(await clientesVistos('CLI-3')).toEqual(['CLI-3'])
    loginComo(auth('CLIENTE', '*'))
    expect(await clientesVistos()).toHaveLength(3)
  })

  it('CLIENTE 03 solo ve sus clientes asociados', async () => {
    loginComo(auth('CLIENTE', '03'))
    expect(await clientesVistos()).toEqual(['CLI-2'])
    setRequest({ query: { clienteId: 'CLI-1' } })
    expect(await statusOf(informe({} as H3Event))).toBe(404)
  })

  it('sin CLIENTE 01 ni 03, o sin sesión, no hay informe', async () => {
    loginComo(auth('CLIENTE', '02'))
    setRequest({})
    expect(await statusOf(informe({} as H3Event))).toBe(403)
    loginAs(null)
    expect(await statusOf(informe({} as H3Event))).toBe(401)
  })
})
