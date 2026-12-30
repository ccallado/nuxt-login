// save-form contra un PostgreSQL real en memoria (PGlite), sin depender de la base de datos local.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { sql, type SQL } from 'drizzle-orm'
import saveForm from '../server/api/db/save-form'
import { loginAs, setDb, setRequest } from './helpers'

const client = new PGlite()
const pg = drizzle(client)
// En producción (postgres.js) db.execute devuelve las filas como array; PGlite las devuelve en .rows.
const db = { execute: async (query: SQL) => (await pg.execute(query)).rows }
const rows = (query: SQL) => db.execute(query) as Promise<Record<string, unknown>[]>

const requireTableAccess = vi.fn(async () => ({}))
// El bloqueo de registros se prueba en bloqueos.test.ts: aquí solo se comprueba qué clave bloquea cada operación.
const conBloqueo = vi.fn(async (_user: unknown, _tabla: string, _clave: unknown, modificacion: (tx: unknown) => Promise<unknown>) => await modificacion(db))

type Result = { data: Record<string, unknown>[] }
async function call(method: string, query: Record<string, unknown>, body?: unknown) {
  setRequest({ method, query, body })
  try {
    return { ok: (await saveForm({} as H3Event)) as Result }
  } catch (error) {
    const { statusCode, message } = error as { statusCode?: number, message: string }
    return { status: statusCode, message }
  }
}

beforeAll(async () => {
  setDb(db)
  loginAs([])
  Object.assign(globalThis, { requireTableAccess, conBloqueo })
  await client.exec(`
    CREATE TABLE clientes_prueba (id_cliente varchar(20) PRIMARY KEY, nombre text NOT NULL, ref text, alta date, cita timestamp, "modifiedAt" timestamp);
    CREATE TABLE fichas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), calle text, metros integer, datos_dinamicos jsonb DEFAULT '{}'::jsonb);
    CREATE TABLE sin_clave (a text);
  `)
})
afterAll(() => client.close())
beforeEach(async () => {
  requireTableAccess.mockClear()
  conBloqueo.mockClear()
  await client.exec('TRUNCATE clientes_prueba, fichas, sin_clave')
})

describe('save-form', () => {
  it('pide la actividad correcta para cada operación', async () => {
    await call('POST', { table: 'clientes_prueba' }, { id_cliente: 'C1', nombre: 'Ana' })
    await call('PUT', { table: 'clientes_prueba', id: 'C1' }, { nombre: 'Eva' })
    await call('DELETE', { table: 'clientes_prueba' }, { id: 'C1' })
    expect(requireTableAccess.mock.calls.map(args => (args as unknown[])[2])).toEqual([{ activity: '01' }, { activity: '02' }, { activity: '04' }])
  })

  it('bloquea el registro que modifica o borra; al crear, la clave escrita (o ninguna si es autonumérica)', async () => {
    await call('POST', { table: 'clientes_prueba' }, { id_cliente: 'C1', nombre: 'Ana' })
    await call('PUT', { table: 'clientes_prueba', id: 'C1' }, { nombre: 'Eva' })
    await call('DELETE', { table: 'clientes_prueba' }, { id: 'C1' })
    await call('POST', { table: 'fichas' }, { calle: 'Mayor' })
    expect(conBloqueo.mock.calls.map(args => [args[1], args[2]])).toEqual([
      ['clientes_prueba', 'C1'], ['clientes_prueba', 'C1'], ['clientes_prueba', 'C1'], ['fichas', null]
    ])
  })

  it('alta con clave natural; cada valor se guarda con el tipo de su columna', async () => {
    const res = await call('POST', { table: 'clientes_prueba' }, {
      id_cliente: 'CLI-9', nombre: 'Ana', ref: '1-2-2026', alta: '2026-12-18', cita: '2026-12-18T10:30', id: null, createdAt: 'x'
    })
    expect(res.ok?.data[0]?.id_cliente).toBe('CLI-9')
    const [fila] = await rows(sql`SELECT ref, alta::text AS alta, cita::text AS cita FROM clientes_prueba`)
    // El texto con guiones no se convierte en fecha y la hora no se desplaza a UTC.
    expect(fila).toEqual({ ref: '1-2-2026', alta: '2026-12-18', cita: '2026-12-18 10:30:00' })
  })

  it('modificar usa la clave del registro cargado, no la del formulario, y actualiza modifiedAt', async () => {
    await call('POST', { table: 'clientes_prueba' }, { id_cliente: 'CLI-9', nombre: 'Ana' })
    const res = await call('PUT', { table: 'clientes_prueba', id: 'CLI-9' }, { id_cliente: 'OTRO', nombre: 'Ana María' })
    expect(res.ok?.data[0]).toMatchObject({ id_cliente: 'CLI-9', nombre: 'Ana María' })
    expect(res.ok?.data[0]?.modifiedAt).toBeTruthy()
    expect(await rows(sql`SELECT id_cliente FROM clientes_prueba`)).toEqual([{ id_cliente: 'CLI-9' }])
  })

  it('modificar o borrar sin id responde 400; un registro que no existe, 404', async () => {
    expect((await call('PUT', { table: 'clientes_prueba' }, { nombre: 'x' })).status).toBe(400)
    expect((await call('DELETE', { table: 'clientes_prueba' }, {})).status).toBe(400)
    expect((await call('PUT', { table: 'clientes_prueba', id: 'NO' }, { nombre: 'x' })).status).toBe(404)
    expect((await call('DELETE', { table: 'clientes_prueba' }, { id: 'NO' })).status).toBe(404)
  })

  it('un id con inyección SQL no borra nada', async () => {
    await call('POST', { table: 'clientes_prueba' }, { id_cliente: 'C1', nombre: 'Ana' })
    expect((await call('DELETE', { table: 'clientes_prueba' }, { id: 'x\' OR \'1\'=\'1' })).status).toBe(404)
    expect(await rows(sql`SELECT count(*)::int AS n FROM clientes_prueba`)).toEqual([{ n: 1 }])
  })

  it('tabla con uuid: los campos que no son columnas van a datos_dinamicos', async () => {
    const alta = await call('POST', { table: 'fichas' }, { calle: 'Mayor', metros: '80', ascensor: true, planta: 3 })
    const ficha = alta.ok!.data[0]!
    expect(ficha).toMatchObject({ calle: 'Mayor', metros: 80, datos_dinamicos: { ascensor: true, planta: 3 } })

    const cambio = await call('PUT', { table: 'fichas', id: ficha.id }, { calle: 'Menor' })
    expect(cambio.ok?.data[0]).toMatchObject({ id: ficha.id, calle: 'Menor' })

    // Modificar solo una clave JSON conserva las demás.
    const soloPlanta = await call('PUT', { table: 'fichas', id: ficha.id }, { planta: 4, trastero: 'sí' })
    expect(soloPlanta.ok?.data[0]?.datos_dinamicos).toEqual({ ascensor: true, planta: 4, trastero: 'sí' })

    // Un uuid mal formado no provoca un error 500.
    expect((await call('DELETE', { table: 'fichas' }, { id: 'no-es-uuid' })).status).toBe(404)
    expect((await call('DELETE', { table: 'fichas' }, { id: ficha.id })).ok?.data[0]?.id).toBe(ficha.id)
  })

  it('tabla sin clave primaria: se puede crear, pero no modificar ni borrar', async () => {
    expect((await call('POST', { table: 'sin_clave' }, { a: 'x' })).ok).toBeTruthy()
    expect((await call('PUT', { table: 'sin_clave', id: '1' }, { a: 'y' })).status).toBe(400)
    expect((await call('DELETE', { table: 'sin_clave' }, { id: '1' })).status).toBe(400)
  })

  it('tabla inexistente 404; formulario vacío 400; un error de PostgreSQL, 500', async () => {
    expect((await call('POST', { table: 'no_existe' }, { a: 'x' })).status).toBe(404)
    expect((await call('POST', { table: 'clientes_prueba' }, {})).status).toBe(400)
    expect((await call('POST', { table: 'clientes_prueba' }, { columna_inventada: 'x' })).status).toBe(400)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // Falta nombre (NOT NULL).
    expect((await call('POST', { table: 'clientes_prueba' }, { id_cliente: 'C2' })).status).toBe(500)
  })
})
