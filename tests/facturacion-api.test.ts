// API de facturación (/api/facturacion/*) contra PostgreSQL en memoria (PGlite) con las migraciones reales:
// recálculo, emisión de facturas con numeración correlativa (todas las líneas o las elegidas), anulación,
// líneas no facturables y pagos a prescriptores.
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import * as facturacion from '../server/utils/facturacion'
import recalcular from '../server/api/facturacion/recalcular.post'
import listarComisiones from '../server/api/facturacion/comisiones.get'
import listarFacturas from '../server/api/facturacion/facturas.get'
import emitirFactura from '../server/api/facturacion/facturas.post'
import cambiarFactura from '../server/api/facturacion/facturas/[id].patch'
import verFactura from '../server/api/facturacion/facturas/[id].get'
import prescriptoresResumen from '../server/api/facturacion/prescriptores.get'
import anotarPago from '../server/api/facturacion/pagos-prescriptor.post'
import excluirComisiones from '../server/api/facturacion/comisiones/excluir.post'
import { auth, loginAs, setDb, setRequest, statusOf } from './helpers'

const client = new PGlite()
const event = {} as H3Event
let routerId = ''

const call = async <T>(handler: (event: H3Event) => Promise<unknown>, values: Parameters<typeof setRequest>[0] = {}) => {
  setRequest(values)
  return await handler(event) as T
}

beforeAll(async () => {
  const dir = new URL('../server/db/migrations/postgresql/', import.meta.url)
  for (const file of readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
    await client.exec(readFileSync(new URL(file, dir), 'utf8').replaceAll('--> statement-breakpoint', ''))
  }
  setDb(drizzle(client))
  Object.assign(globalThis, facturacion, { getRouterParam: () => routerId })

  // Hoy es posterior a todo: todas las líneas quedan devengadas.
  await client.exec(`
    INSERT INTO users (id, name, email) VALUES (1, 'admin', 'admin@demo.test');
    INSERT INTO companhia (id, nombrecompanhia, comisiona) VALUES (1, 'Inversus Capital', true), (2, 'Make & Mark', true), (5, 'Safe Company', false);
    INSERT INTO productos (id, "nombreProducto", comanhia) VALUES (2, 'Renta 12', 1), (3, 'Marketing', 2), (6, 'Depósito', 5);
    INSERT INTO prescriptores (id, nombre) VALUES (1, 'César');
    INSERT INTO reglas_comision (id_producto, concepto, periodicidad, base, porcentaje, retencion_pct, vigente_desde) VALUES
      (3, 'produccion', 'inicio', 'importe', 0.04, 0.15, '2000-01-01'),
      (2, 'produccion', 'inicio', 'importe', 0.10, 0, '2000-01-01');
    INSERT INTO parametros_facturacion (clave, valor) VALUES ('horizonte_proyeccion', '2025-03-31'), ('serie_factura', 'F');
    INSERT INTO clientes (id_cliente, titular_1, fecha_corte, id_prescriptor) VALUES ('C1', 'Cliente Uno', '2025-01-01', 1), ('C2', 'Cliente Dos', '2025-01-01', NULL);
    INSERT INTO contratos_inversion (id_contrato, id_cliente, codigo_ref, fecha_inicio, cobro_fiscal, capital_inicial, id_producto, con_termino) VALUES
      ('K1', 'C1', 'MM', '2025-01-10', '', 25000, 3, true),
      ('K2', 'C2', 'MM', '2025-01-20', '', 10000, 3, true),
      ('K3', 'C2', 'IC', '2025-02-01', '', 30000, 2, true),
      ('K4', 'C2', 'SC', '2025-02-01', '', 30000, 6, true),
      ('K5', 'C2', 'OT', '2025-02-01', '', 30000, NULL, true);
  `)
})

afterAll(async () => {
  await client.close()
})

describe('API de facturación', () => {
  it('solo ADMIN 01', async () => {
    loginAs(auth('CLIENTE', '01'))
    expect(await statusOf(call(recalcular, { method: 'POST' }))).toBe(403)
    loginAs(null)
    expect(await statusOf(call(listarFacturas))).toBe(401)
  })

  it('recalcula: producción de los contratos que comisionan y avisos de los datos que faltan', async () => {
    loginAs(auth('ADMIN', '01'))
    const result = await call<{ guardadas: number, avisos: string[] }>(recalcular, { method: 'POST' })
    expect(result.guardadas).toBe(3)
    expect(result.avisos).toEqual([expect.stringContaining('K5')])

    const { lineas } = await call<{ lineas: Array<{ idContrato: string, bruto: string, pagoPrescriptor: string, estado: string }> }>(
      listarComisiones, { query: { mes: '2025-01' } })
    expect(lineas.map(linea => [linea.idContrato, linea.bruto, linea.pagoPrescriptor, linea.estado])).toEqual([
      ['K1', '1000.00', '250.00', 'Devengada'],
      ['K2', '400.00', '0.00', 'Devengada']
    ])
  })

  it('emite la factura de una compañía y un mes, con número correlativo', async () => {
    const { pendientes } = await call<{ pendientes: Array<{ idCompanhia: number, mes: string, bruto: number }> }>(listarFacturas)
    expect(pendientes).toEqual([
      expect.objectContaining({ idCompanhia: 2, mes: '2025-01', bruto: 1400 }),
      expect.objectContaining({ idCompanhia: 1, mes: '2025-02', bruto: 3000 })
    ])

    const year = facturacion.hoyMadrid().slice(0, 4)
    const primera = await call<{ numero: string, bruto: string, retencion: string, neto: string, lineas: number }>(
      emitirFactura, { method: 'POST', body: { idCompanhia: 2, mes: '2025-01' } })
    expect(primera).toMatchObject({ numero: `F-${year}-0001`, bruto: '1400.00', retencion: '210.00', neto: '1190.00', lineas: 2 })

    // Ya no queda nada de esa compañía y ese mes.
    expect(await statusOf(call(emitirFactura, { method: 'POST', body: { idCompanhia: 2, mes: '2025-01' } }))).toBe(409)
    // Una compañía que no comisiona no se factura.
    expect(await statusOf(call(emitirFactura, { method: 'POST', body: { idCompanhia: 5, mes: '2025-02' } }))).toBe(400)

    const segunda = await call<{ numero: string }>(emitirFactura, { method: 'POST', body: { idCompanhia: 1, mes: '2025-02' } })
    expect(segunda.numero).toBe(`F-${year}-0002`)
  })

  it('recalcular no toca lo facturado', async () => {
    const result = await call<{ guardadas: number, yaFacturadas: number }>(recalcular, { method: 'POST' })
    expect(result).toMatchObject({ guardadas: 0, yaFacturadas: 3 })
  })

  it('anular una factura deja sus líneas otra vez por facturar; anulada ya no cambia', async () => {
    const { facturas } = await call<{ facturas: Array<{ id: number, numero: string }> }>(listarFacturas)
    const primera = facturas.find(factura => factura.numero.endsWith('0001'))!
    routerId = String(primera.id)

    expect(await call<{ estado: string }>(cambiarFactura, { method: 'PATCH', body: { estado: 'anulada' } })).toMatchObject({ estado: 'anulada' })
    expect(await statusOf(call(cambiarFactura, { method: 'PATCH', body: { estado: 'cobrada' } }))).toBe(409)

    const { pendientes } = await call<{ pendientes: Array<{ idCompanhia: number, mes: string }> }>(listarFacturas)
    expect(pendientes).toEqual([expect.objectContaining({ idCompanhia: 2, mes: '2025-01' })])

    const nueva = await call<{ numero: string }>(emitirFactura, { method: 'POST', body: { idCompanhia: 2, mes: '2025-01' } })
    expect(nueva.numero.endsWith('0003')).toBe(true)
  })

  it('prescriptores: devengado, pagado y pendiente', async () => {
    await call(anotarPago, { method: 'POST', body: { idPrescriptor: 1, fecha: '2025-02-15', importe: 100 } })
    expect(await statusOf(call(anotarPago, { method: 'POST', body: { idPrescriptor: 1, fecha: '2025-02-15', importe: -5 } }))).toBe(400)

    const { prescriptores } = await call<{ prescriptores: Array<{ nombre: string, devengado: number, pagado: number, pendiente: number, ultimoPago: string }> }>(prescriptoresResumen)
    expect(prescriptores).toEqual([
      expect.objectContaining({ nombre: 'César', devengado: 250, pagado: 100, pendiente: 150, ultimoPago: '2025-02-15' })
    ])
  })

  it('los movimientos previstos y los contratos previstos no se facturan', async () => {
    // K6: contrato cuya entrada solo está prevista. K2: ampliación prevista (no realizada).
    await client.exec(`
      INSERT INTO contratos_inversion (id_contrato, id_cliente, codigo_ref, fecha_inicio, cobro_fiscal, capital_inicial, id_producto, con_termino)
        VALUES ('K6', 'C1', 'MM', '2025-03-01', '', 40000, 3, true);
      INSERT INTO movimientos_liquidaciones (id_mov, id_contrato, id_cliente, fecha_mov, periodo, capital_base, interes_bruto, tipo_movimiento, importe_rescate_bruto, retencion_practicada, impuesto_declarar, neto_estimado, importe_nuevo, importe_reinvertido, estado_movimiento) VALUES
        ('P1', 'K6', 'C1', '2025-03-01', 0, 40000, 0, 'contrato', 0, 0, 0, 0, 40000, 0, 'previsto'),
        ('P2', 'K2', 'C2', '2025-03-05', 0, 0, 0, 'ampliacion', 0, 0, 0, 0, 5000, 0, 'previsto');
    `)
    const result = await call<{ guardadas: number }>(recalcular, { method: 'POST' })
    expect(result.guardadas).toBe(0)
    const { lineas } = await call<{ lineas: Array<{ idContrato: string }> }>(listarComisiones, { query: { mes: '2025-03' } })
    expect(lineas).toEqual([])

    // Al pasar la ampliación a realizada, sí se factura.
    await client.exec(`UPDATE movimientos_liquidaciones SET estado_movimiento = 'realizado' WHERE id_mov = 'P2'`)
    expect((await call<{ guardadas: number }>(recalcular, { method: 'POST' })).guardadas).toBe(1)
  })
  it('emite solo las líneas elegidas y excluye las que no se facturan', async () => {
    await client.exec(`
      INSERT INTO contratos_inversion (id_contrato, id_cliente, codigo_ref, fecha_inicio, cobro_fiscal, capital_inicial, id_producto, con_termino)
        VALUES ('K7', 'C1', 'MM', '2025-03-10', '', 10000, 3, true);
    `)
    await call(recalcular, { method: 'POST' })
    type LineaApi = { id: number, idContrato: string, bruto: string, factura: string | null, excluida: boolean, motivoExclusion: string | null }
    const marzo = async () => (await call<{ lineas: LineaApi[] }>(listarComisiones, { query: { mes: '2025-03' } })).lineas
    const k2 = (await marzo()).find(linea => linea.idContrato === 'K2')!
    const k7 = (await marzo()).find(linea => linea.idContrato === 'K7')!

    // Solo K7: K2 queda por facturar.
    const factura = await call<{ bruto: string, lineas: number }>(emitirFactura, { method: 'POST', body: { idCompanhia: 2, mes: '2025-03', ids: [k7.id] } })
    expect(factura).toMatchObject({ bruto: '400.00', lineas: 1 })
    // Una línea ya facturada no puede entrar en otra factura.
    expect(await statusOf(call(emitirFactura, { method: 'POST', body: { idCompanhia: 2, mes: '2025-03', ids: [k2.id, k7.id] } }))).toBe(409)

    // K2 no se factura: desaparece de «por facturar» y se conserva al recalcular.
    expect(await call(excluirComisiones, { method: 'POST', body: { ids: [k2.id], excluida: true, motivo: 'Acuerdo con la compañía' } })).toEqual({ cambiadas: 1 })
    const pendientes = async () => (await call<{ pendientes: Array<{ mes: string }> }>(listarFacturas)).pendientes
    expect((await pendientes()).some(pendiente => pendiente.mes === '2025-03')).toBe(false)
    expect(await statusOf(call(emitirFactura, { method: 'POST', body: { idCompanhia: 2, mes: '2025-03', ids: [k2.id] } }))).toBe(409)
    await call(recalcular, { method: 'POST' })
    expect((await marzo()).find(linea => linea.idContrato === 'K2')).toMatchObject({ excluida: true, motivoExclusion: 'Acuerdo con la compañía' })

    // Lo facturado no se excluye; lo excluido se puede volver a facturar.
    expect(await statusOf(call(excluirComisiones, { method: 'POST', body: { ids: [k7.id], excluida: true } }))).toBe(409)
    await call(excluirComisiones, { method: 'POST', body: { ids: [k2.id], excluida: false } })
    expect((await pendientes()).some(pendiente => pendiente.mes === '2025-03')).toBe(true)
  })
  it('la factura lleva los datos de la empresa emisora y de la destinataria', async () => {
    await client.exec(`
      INSERT INTO empresas (nombre, nif, iban, es_emisora) VALUES ('Emisora Demo', '00000000T', 'ES00 0000', true);
      INSERT INTO empresas (nombre, nif, id_companhia) VALUES ('Make Mark S.L.', 'B00000000', 2);
      UPDATE contratos_inversion SET referencia_compania = 'REF-K2' WHERE id_contrato = 'K2';
    `)
    // K2 (excluida y vuelta a facturar en el test anterior) sale ahora en una factura de marzo.
    const emitida = await call<{ id: number }>(emitirFactura, { method: 'POST', body: { idCompanhia: 2, mes: '2025-03' } })
    routerId = String(emitida.id)
    const factura = await call<{
      idEmpresa: number
      emisor: { nombre: string, iban: string }
      destinatario: { nombre: string, nif: string }
      clientes: string[]
      lineas: Array<{ referencia: string | null, ordinalCartera: number | null, concepto: string }>
    }>(verFactura)
    expect(factura.emisor).toMatchObject({ nombre: 'Emisora Demo', iban: 'ES00 0000' })
    expect(factura.idEmpresa).toBeTruthy()
    expect(factura.destinatario).toMatchObject({ nombre: 'Make Mark S.L.', nif: 'B00000000' })
    expect(factura.clientes).toEqual(['Cliente Dos'])
    // Producción: no es una factura de cartera; la referencia es la del contrato en la compañía.
    expect(factura.lineas).toEqual([expect.objectContaining({ referencia: 'REF-K2', ordinalCartera: null })])
  })
  it('una factura cobrada puede volver a pendiente de cobro; una no facturable se desmarca', async () => {
    // routerId: la factura emitida en el test anterior.
    expect(await call<{ estado: string }>(cambiarFactura, { method: 'PATCH', body: { estado: 'cobrada' } })).toMatchObject({ estado: 'cobrada' })
    expect(await call<{ estado: string }>(cambiarFactura, { method: 'PATCH', body: { estado: 'emitida' } })).toMatchObject({ estado: 'emitida' })

    await client.exec(`
      INSERT INTO contratos_inversion (id_contrato, id_cliente, codigo_ref, fecha_inicio, cobro_fiscal, capital_inicial, id_producto, con_termino)
        VALUES ('K8', 'C1', 'MM', '2025-03-20', '', 5000, 3, true);
    `)
    await call(recalcular, { method: 'POST' })
    const { lineas } = await call<{ lineas: Array<{ id: number, idContrato: string }> }>(listarComisiones, { query: { mes: '2025-03' } })
    const k8 = lineas.find(linea => linea.idContrato === 'K8')!
    await call(excluirComisiones, { method: 'POST', body: { ids: [k8.id], excluida: true, motivo: 'Prueba' } })
    const k8de = async () => (await call<{ lineas: Array<{ id: number, excluida: boolean, motivoExclusion: string | null }> }>(
      listarComisiones, { query: { mes: '2025-03' } })).lineas.find(linea => linea.id === k8.id)
    expect(await k8de()).toMatchObject({ excluida: true, motivoExclusion: 'Prueba' })
    await call(excluirComisiones, { method: 'POST', body: { ids: [k8.id], excluida: false } })
    expect(await k8de()).toMatchObject({ excluida: false, motivoExclusion: null })
  })
})
