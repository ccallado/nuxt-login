// /api/db/data-view (bloques genéricos de datos) y el filtro por cliente de las tablas con id_cliente,
// contra PostgreSQL en memoria (PGlite).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import type { SQL } from 'drizzle-orm'
import dataView from '../server/api/db/data-view.post'
import query from '../server/api/db/query.get'
import { auth, loginAs, request, setDb, setRequest } from './helpers'

const client = new PGlite()
const pg = drizzle(client)

// La regla de lectura de tablas se prueba en table-access.test.ts: aquí se deja pasar con el usuario de la sesión.
const requireTableAccess = async () => request.user

async function view(body: Record<string, unknown>) {
  setRequest({ method: 'POST', body })
  try {
    return ((await dataView({} as H3Event)) as { rows: Record<string, unknown>[] }).rows
  } catch (error) {
    return (error as { statusCode?: number }).statusCode
  }
}

beforeAll(async () => {
  setDb({ execute: async (sqlQuery: SQL) => (await pg.execute(sqlQuery)).rows })
  Object.assign(globalThis, { requireTableAccess })
  await client.exec(`
    CREATE TABLE users (id serial PRIMARY KEY, email text, password text);
    CREATE TABLE clientes (id_cliente varchar PRIMARY KEY, titular_1 text, titular_2 text);
    CREATE TABLE usuarios_clientes (user_id integer, id_cliente varchar REFERENCES clientes(id_cliente));
    CREATE TABLE contratos (
      id_contrato varchar PRIMARY KEY,
      id_cliente varchar REFERENCES clientes(id_cliente),
      producto text,
      entidad text,
      capital numeric(12, 2)
    );
    CREATE TABLE movimientos (
      id_mov varchar PRIMARY KEY,
      id_contrato varchar REFERENCES contratos(id_contrato),
      id_cliente varchar REFERENCES clientes(id_cliente),
      fecha date,
      interes numeric(12, 2),
      retencion numeric(12, 2)
    );
    INSERT INTO users (email, password) VALUES ('ana@example.com', 'hash');
    INSERT INTO clientes VALUES ('CLI-1', 'Ana', 'Luis'), ('CLI-2', 'Beatriz', NULL);
    INSERT INTO usuarios_clientes VALUES (1, 'CLI-1');
    INSERT INTO contratos VALUES
      ('C1', 'CLI-1', 'Renta 12', 'Inversus', 1000),
      ('C2', 'CLI-1', 'Mintech', 'Mintech', 500),
      ('C3', 'CLI-2', 'Marketing', 'Make & Mark', 9000);
    INSERT INTO movimientos VALUES
      ('M1', 'C1', 'CLI-1', '2025-12-31', 10.10, 1.00),
      ('M2', 'C1', 'CLI-1', '2026-01-31', 20.20, 2.00),
      ('M3', 'C2', 'CLI-1', '2026-01-15', 5.05, 0.50),
      ('M4', 'C2', 'CLI-1', '2026-03-31', 7.00, 0.70),
      ('M5', 'C3', 'CLI-2', '2026-01-31', 900.00, 90.00);
  `)
})
afterAll(() => client.close())

describe('filas', () => {
  it('devuelve solo las columnas pedidas, filtradas y ordenadas', async () => {
    loginAs(auth('CLIENTE', '01'))
    expect(await view({
      tableName: 'contratos', mode: 'rows', columns: ['producto', 'capital'],
      filter: { column: 'id_cliente', value: 'CLI-1' }, orderBy: 'capital', orderDir: 'desc'
    })).toEqual([{ producto: 'Renta 12', capital: '1000.00' }, { producto: 'Mintech', capital: '500.00' }])
  })

  it('filterIn trae las filas de varios registros (detalle de varias fichas)', async () => {
    loginAs(auth('CLIENTE', '01'))
    const rows = await view({ tableName: 'movimientos', mode: 'rows', columns: ['id_mov'], filterIn: { column: 'id_contrato', values: ['C2', 'C3'] }, orderBy: 'id_mov' })
    expect(rows).toEqual([{ id_mov: 'M3' }, { id_mov: 'M4' }, { id_mov: 'M5' }])
    expect(await view({ tableName: 'movimientos', mode: 'rows', columns: ['id_mov'], filterIn: { column: 'id_contrato', values: [] } })).toEqual([])
  })

  it('el valor del filtro es un dato, nunca SQL', async () => {
    loginAs(auth('CLIENTE', '01'))
    expect(await view({ tableName: 'clientes', mode: 'rows', columns: ['id_cliente'], filter: { column: 'id_cliente', value: '\' OR \'1\'=\'1' } })).toEqual([])
  })
})

describe('agrupado', () => {
  it('suma por año', async () => {
    loginAs(auth('CLIENTE', '01'))
    expect(await view({
      tableName: 'movimientos', mode: 'aggregate', sums: ['interes', 'retencion'],
      filter: { column: 'id_cliente', value: 'CLI-1' }, groupBy: { column: 'fecha', mode: 'year' }
    })).toEqual([
      { __group: 2025, __label: null, interes: '10.10', retencion: '1.00' },
      { __group: 2026, __label: null, interes: '32.25', retencion: '3.20' }
    ])
  })

  it('suma por mes de un año', async () => {
    loginAs(auth('CLIENTE', '01'))
    const rows = await view({
      tableName: 'movimientos', mode: 'aggregate', sums: ['interes'],
      filter: { column: 'id_cliente', value: 'CLI-1' }, year: { column: 'fecha', value: 2026 }, groupBy: { column: 'fecha', mode: 'month' }
    })
    expect(rows).toEqual([
      { __group: 1, __label: null, interes: '25.25' },
      { __group: 3, __label: null, interes: '7.00' }
    ])
  })

  it('por clave foránea, con la etiqueta formada por columnas de la tabla relacionada', async () => {
    loginAs(auth('CLIENTE', '01'))
    const rows = await view({
      tableName: 'movimientos', mode: 'aggregate', sums: ['interes'],
      filter: { column: 'id_cliente', value: 'CLI-1' },
      groupBy: { column: 'id_contrato', mode: 'value', labelColumns: ['producto', 'entidad'], labelSeparator: ' · ' }
    })
    expect(rows).toEqual([
      { __group: 'C2', __label: 'Mintech · Mintech', interes: '12.05' },
      { __group: 'C1', __label: 'Renta 12 · Inversus', interes: '30.30' }
    ])
  })
})

describe('validación', () => {
  it('rechaza columnas que no existen, sensibles o del tipo equivocado', async () => {
    loginAs(auth('ADMIN', '01'))
    expect(await view({ tableName: 'contratos', mode: 'rows', columns: ['no_existe'] })).toBe(400)
    expect(await view({ tableName: 'users', mode: 'rows', columns: ['email', 'password'] })).toBe(400)
    expect(await view({ tableName: 'contratos', mode: 'aggregate', sums: ['producto'], groupBy: { column: 'id_cliente', mode: 'value' } })).toBe(400)
    expect(await view({ tableName: 'contratos', mode: 'rows', columns: ['producto'], year: { column: 'producto', value: 2026 } })).toBe(400)
    expect(await view({ tableName: 'contratos', mode: 'rows', columns: ['producto; DROP TABLE contratos'] })).toBe(400)
  })

  it('la etiqueta solo sale de claves foráneas y nunca de tablas del núcleo', async () => {
    loginAs(auth('CLIENTE', '01'))
    expect(await view({ tableName: 'contratos', mode: 'aggregate', sums: ['capital'], groupBy: { column: 'producto', mode: 'value', labelColumns: ['entidad'] } })).toBe(400)
  })
})

describe('filtro por cliente (tablas con id_cliente)', () => {
  it('CLIENTE 03 solo ve sus clientes, aunque pida otro', async () => {
    loginAs(auth('CLIENTE', '03'))
    expect(await view({ tableName: 'clientes', mode: 'rows', columns: ['id_cliente'] })).toEqual([{ id_cliente: 'CLI-1' }])
    expect(await view({ tableName: 'contratos', mode: 'rows', columns: ['id_contrato'], filter: { column: 'id_cliente', value: 'CLI-2' } })).toEqual([])
    const totals = await view({ tableName: 'movimientos', mode: 'aggregate', sums: ['interes'], groupBy: { column: 'id_cliente', mode: 'value' } })
    expect(totals).toEqual([{ __group: 'CLI-1', __label: null, interes: '42.35' }])
  })

  it('CLIENTE 01 ve todos', async () => {
    loginAs(auth('CLIENTE', '01'))
    expect(await view({ tableName: 'clientes', mode: 'rows', columns: ['id_cliente'], orderBy: 'id_cliente' })).toEqual([{ id_cliente: 'CLI-1' }, { id_cliente: 'CLI-2' }])
  })

  it('/api/db/query aplica el mismo filtro', async () => {
    loginAs(auth('CLIENTE', '03'))
    setRequest({ query: { table: 'contratos' } })
    const result = await query({} as H3Event) as { rows: Array<{ id_contrato: string }> }
    expect(result.rows.map(row => row.id_contrato).sort()).toEqual(['C1', 'C2'])
  })
})
