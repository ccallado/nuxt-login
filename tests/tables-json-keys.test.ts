// /api/db/tables devuelve las claves del JSON datos_dinamicos para ofrecerlas en el creador de páginas.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import type { SQL } from 'drizzle-orm'
import tablesHandler from '../server/api/db/tables'
import { auth, loginAs, setDb, setRequest } from './helpers'

const client = new PGlite()
const pg = drizzle(client)

beforeAll(async () => {
  setDb({ execute: async (query: SQL) => (await pg.execute(query)).rows })
  await client.exec(`
    CREATE TABLE fichas (id serial PRIMARY KEY, calle text, datos_dinamicos jsonb);
    INSERT INTO fichas (calle, datos_dinamicos) VALUES
      ('a', '{"metros": 80, "ascensor": true, "nota": "x"}'),
      ('b', '{"metros": "noventa", "calle": "duplicada"}'),
      ('c', '{"metros": 70}'),
      ('d', NULL),
      ('e', '[1, 2]');
    CREATE TABLE sin_json (id serial PRIMARY KEY, nombre text);
  `)
})
afterAll(() => client.close())

describe('GET /api/db/tables: claves JSON', () => {
  it('devuelve las claves de datos_dinamicos con su tipo más frecuente, sin repetir columnas reales', async () => {
    setRequest({ method: 'GET' })
    loginAs(auth('ADMIN', '*'))
    const tables = await tablesHandler({ method: 'GET' } as H3Event) as { tableName: string, jsonKeys: unknown[] }[]

    const fichas = tables.find(table => table.tableName === 'fichas')
    expect(fichas?.jsonKeys).toEqual([
      { name: 'ascensor', dataType: 'boolean' },
      { name: 'metros', dataType: 'numeric' },
      { name: 'nota', dataType: 'text' }
    ])
    expect(tables.find(table => table.tableName === 'sin_json')?.jsonKeys).toEqual([])
  })
})
