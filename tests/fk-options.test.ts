// /api/db/fk-options: opciones de los desplegables de claves foráneas, contra PostgreSQL en memoria (PGlite).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import type { SQL } from 'drizzle-orm'
import fkOptions from '../server/api/db/fk-options.get'
import { getForeignKeys } from '../server/utils/table-access'
import { auth, setDb, setRequest } from './helpers'

const client = new PGlite()
const pg = drizzle(client)
// Usuario con CLIENTE 01: ve todos los clientes (el filtro por cliente se prueba en data-view.test.ts).
const requireTableAccess = vi.fn(async () => ({ id: 1, authorizations: auth('CLIENTE', '01') }))

async function options(table: string, field: string, display?: string, sep?: string) {
  const query: Record<string, string> = { table, field }
  if (display !== undefined) query.display = display
  if (sep !== undefined) query.sep = sep
  setRequest({ query })
  try {
    return await fkOptions({} as H3Event)
  } catch (error) {
    return (error as { statusCode?: number }).statusCode
  }
}

beforeAll(async () => {
  setDb({ execute: async (query: SQL) => (await pg.execute(query)).rows })
  Object.assign(globalThis, { requireTableAccess })
  await client.exec(`
    CREATE TABLE users (id serial PRIMARY KEY, email text);
    CREATE TABLE clientes (id_cliente varchar PRIMARY KEY, titular text, alta date);
    CREATE TABLE categorias (id serial PRIMARY KEY, codigo text, nombre text);
    CREATE TABLE zonas (id serial PRIMARY KEY, descripcion_larga text);
    COMMENT ON COLUMN zonas.id IS 'descripcion_larga';
    CREATE TABLE contratos (
      id_contrato varchar PRIMARY KEY,
      id_cliente varchar REFERENCES clientes(id_cliente),
      id_categoria integer REFERENCES categorias(id),
      id_zona integer REFERENCES zonas(id),
      propietario integer REFERENCES users(id),
      producto text
    );
    INSERT INTO clientes VALUES ('CLI-2', 'Beatriz', '2026-01-01'), ('CLI-1', 'Ana', NULL);
    INSERT INTO categorias (codigo, nombre) VALUES ('A', 'Alta'), ('B', 'Baja');
    INSERT INTO zonas (descripcion_larga) VALUES ('Norte');
  `)
})
afterAll(() => client.close())

describe('claves foráneas en los formularios', () => {
  it('getForeignKeys detecta todas las claves foráneas y el displayField del comentario', async () => {
    const fks = await getForeignKeys('contratos')
    expect(fks).toEqual({
      id_cliente: { table: 'clientes', column: 'id_cliente', displayField: 'id_cliente' },
      id_categoria: { table: 'categorias', column: 'id', displayField: 'id' },
      id_zona: { table: 'zonas', column: 'id', displayField: 'descripcion_larga' },
      propietario: { table: 'users', column: 'id', displayField: 'id' }
    })
  })

  it('sin displayField: código y la primera columna de texto, ordenado por texto', async () => {
    expect(await options('contratos', 'id_cliente')).toEqual([
      { value: 'CLI-1', label: 'CLI-1 · Ana', text: 'Ana' },
      { value: 'CLI-2', label: 'CLI-2 · Beatriz', text: 'Beatriz' }
    ])
  })

  it('prefiere una columna con nombre descriptivo (nombre, titulo…)', async () => {
    expect(await options('contratos', 'id_categoria')).toEqual([
      { value: 1, label: '1 · Alta', text: 'Alta' },
      { value: 2, label: '2 · Baja', text: 'Baja' }
    ])
  })

  it('con displayField muestra solo ese texto', async () => {
    expect(await options('contratos', 'id_zona')).toEqual([{ value: 1, label: 'Norte', text: 'Norte' }])
  })

  it('con ?display usa esa columna de la tabla relacionada (tablas dinámicas)', async () => {
    expect(await options('contratos', 'id_categoria', 'codigo')).toEqual([
      { value: 1, label: 'A', text: 'A' },
      { value: 2, label: 'B', text: 'B' }
    ])
    // Una columna que no existe en la tabla relacionada se rechaza (nunca llega al SQL).
    expect(await options('contratos', 'id_categoria', 'no_existe')).toBe(400)
    expect(await options('contratos', 'id_categoria', 'nombre; DROP TABLE x')).toBe(400)
  })

  it('varios campos se unen con el separador, en el orden pedido y saltando los vacíos', async () => {
    expect(await options('contratos', 'id_categoria', 'codigo,nombre', ', ')).toEqual([
      { value: 1, label: 'A, Alta', text: 'A, Alta' },
      { value: 2, label: 'B, Baja', text: 'B, Baja' }
    ])
    // Sin ?sep, un espacio; el orden de los campos es el pedido.
    expect(await options('contratos', 'id_categoria', 'nombre,codigo')).toEqual([
      { value: 1, label: 'Alta A', text: 'Alta A' },
      { value: 2, label: 'Baja B', text: 'Baja B' }
    ])
    await client.exec(`INSERT INTO categorias (id, codigo, nombre) VALUES (3, 'C', NULL)`)
    const result = await options('contratos', 'id_categoria', 'codigo,nombre', ' - ') as { value: number, text: string }[]
    expect(result.find(option => option.value === 3)?.text).toBe('C')
    await client.exec(`DELETE FROM categorias WHERE id = 3`)
  })

  it('el separador va como dato: comillas o SQL no rompen la consulta', async () => {
    const result = await options('contratos', 'id_categoria', 'codigo,nombre', `'); --`) as { text: string }[]
    expect(result[0]?.text).toBe(`A'); --Alta`)
    expect(await options('contratos', 'id_categoria', 'codigo,nombre', 'x'.repeat(11))).toBe(400)
    expect(await options('contratos', 'id_categoria', 'codigo,nombre,codigo,nombre,codigo,nombre')).toBe(400)
    expect(await options('contratos', 'id_categoria', 'codigo,no_existe')).toBe(400)
  })

  it('sin texto en el registro relacionado, la celda muestra el valor', async () => {
    await client.exec(`INSERT INTO categorias (id, codigo, nombre) VALUES (3, 'C', NULL)`)
    const result = await options('contratos', 'id_categoria') as { value: number, text: string }[]
    expect(result.find(option => option.value === 3)?.text).toBe('3')
    await client.exec(`DELETE FROM categorias WHERE id = 3`)
  })

  it('users y otras tablas del núcleo no se listan; un campo que no es clave foránea, 404', async () => {
    expect(await options('contratos', 'propietario')).toBe(403)
    expect(await options('contratos', 'producto')).toBe(404)
    expect(await options('contratos', '')).toBe(400)
  })

  it('exige el permiso de lectura de la tabla del formulario', async () => {
    requireTableAccess.mockClear()
    await options('contratos', 'id_cliente')
    expect(requireTableAccess).toHaveBeenCalledWith(expect.anything(), 'contratos')
  })
})
