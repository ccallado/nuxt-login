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
    -- CLI-3: un contrato rescatado y reinvertido en otro, con capitalizaciones y rescates (como CLI-001)
    INSERT INTO companhia (id, nombrecompanhia) VALUES (1, 'Inversus'), (2, 'Make & Mark');
    INSERT INTO productos (id, "nombreProducto", comanhia) VALUES (1, 'Renta 12', 1), (2, 'Marketing', 2);
    INSERT INTO contratos_inversion (id_contrato, id_cliente, id_producto, codigo_ref, fecha_inicio, cobro_fiscal, capital_inicial, nombre_inversion, tasa_interes, periodo_interes) VALUES
      ('K1', 'CLI-3', 1, 'IC', '2024-04-19', '', 35000, NULL, 0.1, 'anual'),
      ('K2', 'CLI-3', 2, 'MM', '2025-06-11', 'Neto', 63000, 'Marketing (desde junio 2025)', NULL, NULL),
      ('K3', 'CLI-3', 2, 'MM', '2099-01-01', '', 1000, NULL, NULL, NULL),
      ('K4', 'CLI-3', 2, 'MM', '2026-12-01', '', 5000, NULL, NULL, NULL);
    INSERT INTO movimientos_liquidaciones (id_mov, id_contrato, id_cliente, fecha_mov, periodo, capital_base, interes_bruto, tipo_movimiento, importe_rescate_bruto, retencion_practicada, neto_estimado, importe_nuevo, importe_reinvertido, estado_movimiento) VALUES
      ('M1', 'K1', 'CLI-3', '2025-04-19', 1, 35000, 3500, 'rescate_total', 38500, 0, 3500, 0, 0, 'realizado'),
      ('M2', 'K2', 'CLI-3', '2025-06-11', 0, 63000, 0, 'contrato', 0, 0, 0, 24500, 38500, 'realizado'),
      ('M3', 'K2', 'CLI-3', '2025-07-26', 1, 63000, 1890, 'capitalizacion', 0, 359.10, 1530.90, 0, 0, 'realizado'),
      ('M4', 'K2', 'CLI-3', '2025-09-09', 2, 64890, 1946.70, 'rescate_intereses', 1946.70, 369.87, 1576.83, 0, 0, 'realizado'),
      ('M5', 'K2', 'CLI-3', '2025-10-24', 3, 64890, 1946.70, 'rescate_capital', 10000, 369.87, 1576.83, 0, 0, 'realizado'),
      ('M6', 'K2', 'CLI-3', '2099-01-01', 4, 0, 500, 'capitalizacion', 0, 0, 500, 0, 0, 'realizado'),
      -- Previstos: no cuentan (una capitalización prevista y un contrato cuya entrada solo está prevista).
      ('M7', 'K2', 'CLI-3', '2026-11-01', 5, 0, 999, 'capitalizacion', 0, 0, 999, 0, 0, 'previsto'),
      ('M8', 'K4', 'CLI-3', '2026-12-01', 0, 5000, 0, 'contrato', 0, 0, 0, 5000, 0, 'previsto');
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

  it('la situación sale de los movimientos hasta la fecha de corte, no de las columnas de resumen', async () => {
    loginComo(auth('CLIENTE', '01'))
    setRequest({ query: { clienteId: 'CLI-3' } })
    const [report] = (await informe({} as H3Event)).reports
    // K1 rescatado; K2: 63.000 + 1.890 capitalizados + 1.946,70 del periodo del rescate − 10.000 rescatados. K3 empieza después del corte.
    expect(report!.contratos.map(c => [c.idContrato, c.producto, c.estado, Number(c.capitalHoy), Number(c.interesBrutoAcum)])).toEqual([
      ['K1', 'Renta 12', 'Finalizado', 0, 3500],
      ['K2', 'Marketing (desde junio 2025)', 'Activo', 56836.7, 5783.4]
    ])
    // K4 es un contrato previsto (su entrada solo está prevista): no sale. M7 (prevista) no suma intereses.
    // Producto y entidad salen del catálogo; interés y periodicidad, de tasa_interes y periodo_interes.
    expect(report!.contratos.map(c => [c.entidad, c.tipoInteres, c.periodicidad])).toEqual([
      ['Inversus', '10,00 %', 'Anual'],
      ['Make & Mark', '', '']
    ])
    // La entrada inicial sin intereses (M2) no sale en la lista y M6 es posterior al corte.
    expect(report!.movimientos.map(m => [m.idMov, m.tipoOperacion])).toEqual([
      ['M1', 'Rescate total'], ['M3', 'Capitalización'], ['M4', 'Rescate intereses'], ['M5', 'Rescate capital']
    ])
    expect(report!.cliente.fechaCorte).toBe('2026-12-31')
    // Aportado: partida + ampliaciones de K1 y K2.
    expect(Number(report!.cliente.capitalAportadoHist)).toBe(98000)
    expect(Number(report!.cliente.capitalVivoHoy)).toBe(56836.7)
  })

  it('sin CLIENTE 01 ni 03, o sin sesión, no hay informe', async () => {
    loginComo(auth('CLIENTE', '02'))
    setRequest({})
    expect(await statusOf(informe({} as H3Event))).toBe(403)
    loginAs(null)
    expect(await statusOf(informe({} as H3Event))).toBe(401)
  })
})
