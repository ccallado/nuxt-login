// Borrado lógico (migración 0017, server/utils/borrado-logico.ts): borrar marca el registro y sus hijos en
// cascada, los listados no lo enseñan salvo con ?borrados=1, se recupera y solo ADMIN lo borra del todo.
// PGlite con las migraciones reales.
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import type { SQL } from 'drizzle-orm'
import saveForm from '../server/api/db/save-form'
import query from '../server/api/db/query.get'
import fkOptions from '../server/api/db/fk-options.get'
import { auth, request, setDb, setRequest } from './helpers'

const MIGRATIONS = new URL('../server/db/migrations/postgresql/', import.meta.url)
const client = new PGlite()
const pg = drizzle(client)
// En producción (postgres.js) db.execute devuelve las filas como array; PGlite las devuelve en .rows.
const db = { execute: async (consulta: SQL) => (await pg.execute(consulta)).rows }
const consulta = async <T = Record<string, unknown>>(texto: string) => (await client.query<T>(texto)).rows

const ADMIN = auth('ADMIN', '01')
// Con CLIENTE 01 se ven todos los clientes (sin él, solo los asignados: server/utils/row-scope.ts).
const EDITOR = [...auth('Z_DATOS', '*'), ...auth('CLIENTE', '01')]

type Respuesta = { ok?: Record<string, unknown>, status?: number, message?: string }
async function llamar(handler: (event: H3Event) => unknown, valores: Partial<typeof request>): Promise<Respuesta> {
  setRequest(valores)
  try {
    return { ok: await handler({} as H3Event) as Record<string, unknown> }
  } catch (error) {
    const { statusCode, message } = error as { statusCode?: number, message: string }
    return { status: statusCode, message }
  }
}
const borrar = (table: string, id: string, extra: Record<string, unknown> = {}) =>
  llamar(saveForm, { method: 'DELETE', query: { table }, body: { id, ...extra } })
const recuperar = (table: string, id: string) => llamar(saveForm, { method: 'PATCH', query: { table, id } })
const marca = async (tabla: string, columna: string, id: string) =>
  (await consulta<{ fecha_borrado: Date | null }>(`SELECT fecha_borrado FROM ${tabla} WHERE ${columna} = '${id}'`))[0]?.fecha_borrado ?? null

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql')).sort()) {
    await client.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8').replaceAll('--> statement-breakpoint', ''))
  }
  setDb(db)
  Object.assign(globalThis, {
    requireTableAccess: async () => request.user,
    conBloqueo: async (_user: unknown, _tabla: string, _clave: unknown, modificacion: (tx: unknown) => Promise<unknown>) => await modificacion(db)
  })
})
afterAll(() => client.close())
beforeEach(async () => {
  request.user = { id: 1, authorizations: EDITOR }
  await client.exec(`
    TRUNCATE comisiones, movimientos_liquidaciones, contratos_inversion, usuarios_clientes, clientes, pagos_prescriptor,
      prescriptores, reglas_comision, empresas, productos, companhia, historial_cambios RESTART IDENTITY CASCADE;
    INSERT INTO users (id, name, email) VALUES (1, 'admin', 'admin@demo.test') ON CONFLICT DO NOTHING;
    INSERT INTO companhia (id, nombrecompanhia) VALUES (1, 'Inversus'), (2, 'Make & Mark');
    INSERT INTO productos (id, "nombreProducto", comanhia) VALUES (3, 'Marketing', 2);
    INSERT INTO clientes (id_cliente, titular_1, fecha_corte) VALUES ('C1', 'Cliente Uno', '2026-12-31'), ('C2', 'Cliente Dos', '2026-12-31');
    INSERT INTO contratos_inversion (id_contrato, id_cliente, codigo_ref, fecha_inicio, cobro_fiscal, capital_inicial, id_producto, con_termino) VALUES
      ('K1', 'C1', 'MM', '2025-01-10', '', 25000, 3, true),
      ('K2', 'C2', 'MM', '2025-01-20', '', 10000, 3, true);
    INSERT INTO movimientos_liquidaciones (id_mov, id_contrato, id_cliente, fecha_mov, periodo, capital_base, interes_bruto, tipo_movimiento, importe_rescate_bruto, retencion_practicada, impuesto_declarar, neto_estimado, importe_nuevo, importe_reinvertido, estado_movimiento) VALUES
      ('M1', 'K1', 'C1', '2025-01-10', 0, 25000, 0, 'contrato', 0, 0, 0, 0, 25000, 0, 'confirmado'),
      ('M2', 'K1', 'C1', '2025-06-10', 0, 25000, 500, 'capitalizacion', 0, 0, 0, 0, 0, 0, 'confirmado'),
      ('M3', 'K2', 'C2', '2025-01-20', 0, 10000, 0, 'contrato', 0, 0, 0, 0, 10000, 0, 'confirmado');
  `)
})

describe('marcar para borrar', () => {
  it('marca el registro y sus hijos en cascada con la misma fecha; no se elimina nada', async () => {
    const res = await borrar('clientes', 'C1')
    expect(res.ok).toMatchObject({ success: true, marcados: 4 }) // C1, K1, M1 y M2

    const fecha = await marca('clientes', 'id_cliente', 'C1')
    expect(fecha).toBeInstanceOf(Date)
    expect(await marca('contratos_inversion', 'id_contrato', 'K1')).toEqual(fecha)
    expect(await marca('movimientos_liquidaciones', 'id_mov', 'M2')).toEqual(fecha)
    expect(await marca('clientes', 'id_cliente', 'C2')).toBeNull()
    expect(await consulta(`SELECT borrado_por FROM clientes WHERE id_cliente = 'C1'`)).toEqual([{ borrado_por: 1 }])
    expect(await consulta(`SELECT count(*)::int AS n FROM movimientos_liquidaciones`)).toEqual([{ n: 3 }])
  })

  it('con hijos vivos por una clave que no borra en cascada, no deja marcarlo', async () => {
    const res = await borrar('companhia', '2')
    expect(res.status).toBe(409)
    expect(res.message).toContain('productos')
    expect(await marca('companhia', 'id', '2')).toBeNull()

    // Marcado antes el producto (y con él sus reglas), la compañía ya se puede marcar.
    expect((await borrar('productos', '3')).ok).toBeTruthy()
    expect((await borrar('companhia', '2')).ok).toBeTruthy()
  })

  it('un registro marcado no se modifica, ni se vuelve a marcar; el histórico lo apunta como baja', async () => {
    await borrar('contratos_inversion', 'K2')
    const modificar = await llamar(saveForm, { method: 'PUT', query: { table: 'contratos_inversion', id: 'K2' }, body: { codigo_ref: 'XX' } })
    expect(modificar.status).toBe(409)
    expect((await borrar('contratos_inversion', 'K2')).status).toBe(409)

    const historial = await consulta(`SELECT operacion, campo FROM historial_cambios WHERE tabla = 'contratos_inversion' AND clave = 'K2' AND operacion <> 'alta'`)
    expect(historial).toEqual([{ operacion: 'baja', campo: 'fecha_borrado' }])
  })

  it('dar de alta con la clave de un registro marcado avisa de que hay que recuperarlo', async () => {
    await borrar('clientes', 'C2')
    const alta = await llamar(saveForm, { method: 'POST', query: { table: 'clientes' }, body: { id_cliente: 'C2', titular_1: 'Otro', fecha_corte: '2026-12-31' } })
    expect(alta.status).toBe(409)
    expect(alta.message).toContain('recupéralo')
  })
})

describe('listados', () => {
  it('lo marcado no sale en las tablas ni en los desplegables; con ?borrados=1 sí, para recuperarlo', async () => {
    await borrar('clientes', 'C1')

    const normal = await llamar(query, { query: { table: 'clientes' } })
    expect((normal.ok!.rows as Array<{ id_cliente: string }>).map(fila => fila.id_cliente)).toEqual(['C2'])
    expect(normal.ok!.borradoLogico).toBe(true)

    const conMarcados = await llamar(query, { query: { table: 'clientes', borrados: '1' } })
    expect((conMarcados.ok!.rows as Array<{ id_cliente: string }>).map(fila => fila.id_cliente).sort()).toEqual(['C1', 'C2'])

    const opciones = await llamar(fkOptions, { query: { table: 'contratos_inversion', field: 'id_cliente' } })
    expect((opciones.ok as unknown as Array<{ value: string }>).map(opcion => opcion.value)).toEqual(['C2'])
  })

  it('el informe no cuenta los contratos ni los movimientos marcados', async () => {
    const capital = async () => (await consulta<{ capital_vivo: string }>(`SELECT capital_vivo FROM v_informe_clientes WHERE id_cliente = 'C1'`))[0]?.capital_vivo
    expect(Number(await capital())).toBe(25500)
    await borrar('movimientos_liquidaciones', 'M2')
    expect(Number(await capital())).toBe(25000)
    await borrar('clientes', 'C1')
    expect(await capital()).toBeUndefined()
  })
})

describe('recuperar y borrar del todo', () => {
  it('recuperar quita la marca al registro y a lo que se marcó con él, no a lo marcado antes', async () => {
    await borrar('movimientos_liquidaciones', 'M2')
    await new Promise(resolve => setTimeout(resolve, 5))
    await borrar('clientes', 'C1')

    const res = await recuperar('clientes', 'C1')
    expect(res.ok).toMatchObject({ success: true, recuperados: 3 }) // C1, K1 y M1
    expect(await marca('clientes', 'id_cliente', 'C1')).toBeNull()
    expect(await marca('movimientos_liquidaciones', 'id_mov', 'M1')).toBeNull()
    expect(await marca('movimientos_liquidaciones', 'id_mov', 'M2')).not.toBeNull()

    const historial = await consulta(`SELECT operacion FROM historial_cambios WHERE tabla = 'clientes' AND clave = 'C1' AND operacion <> 'alta' ORDER BY id`)
    expect(historial.map(fila => fila.operacion)).toEqual(['baja', 'recuperacion'])
  })

  it('no se recupera un hijo mientras su padre siga marcado', async () => {
    await borrar('clientes', 'C1')
    const res = await recuperar('contratos_inversion', 'K1')
    expect(res.status).toBe(409)
    expect(res.message).toContain('clientes')
  })

  it('borrar del todo: solo ADMIN y solo un registro ya marcado', async () => {
    expect((await borrar('contratos_inversion', 'K2', { definitivo: true })).status).toBe(403)

    request.user = { id: 1, authorizations: [...ADMIN, ...EDITOR] }
    expect((await borrar('contratos_inversion', 'K2', { definitivo: true })).status).toBe(409)

    await borrar('contratos_inversion', 'K2')
    const res = await borrar('contratos_inversion', 'K2', { definitivo: true })
    expect(res.ok).toMatchObject({ success: true })
    expect(await consulta(`SELECT id_mov FROM movimientos_liquidaciones WHERE id_contrato = 'K2'`)).toEqual([])
    expect(await consulta(`SELECT operacion FROM historial_cambios WHERE tabla = 'contratos_inversion' AND clave = 'K2' AND operacion = 'eliminacion' LIMIT 1`))
      .toEqual([{ operacion: 'eliminacion' }])
  })

  it('las tablas sin borrado lógico siguen borrando de verdad', async () => {
    await client.exec(`INSERT INTO parametros_facturacion (clave, valor) VALUES ('prueba', 'x')`)
    const res = await borrar('parametros_facturacion', 'prueba')
    expect(res.ok).toMatchObject({ success: true })
    expect(await consulta(`SELECT 1 FROM parametros_facturacion WHERE clave = 'prueba'`)).toEqual([])
    expect((await recuperar('parametros_facturacion', 'prueba')).status).toBe(400)
  })
})
