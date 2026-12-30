import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { clientes, usuariosClientes } from '#server/db/schema'

// Situación calculada desde los movimientos hasta hoy (vistas v_informe_*, migración 0007), no desde las
// columnas de resumen escritas a mano en clientes y contratos_inversion.
interface ResumenRow {
  situacion_a: string
  capital_aportado: string
  capital_vivo: string
  interes_bruto_anio: string
  retencion_anio: string
  impuesto_pendiente_anio: string
  neto_estimado_anio: string
}

interface ContratoRow {
  id_contrato: string
  inversion: string
  entidad: string
  codigo_ref: string
  fecha_inicio: string
  estado: string
  tipo_interes: string
  periodicidad: string
  cobro_fiscal: string
  capital_inicial: string
  ampliaciones: string
  interes_bruto_acum: string
  neto_est_acum: string
  capital_hoy: string
  prox_vencimiento: string | null
  est_prox_bruto: string
}

interface MovimientoRow {
  id_mov: string
  id_contrato: string
  fecha_mov: string
  periodo: number
  capital_base: string
  interes_bruto: string
  tipo_operacion: string
  notas_auditoria: string | null
  importe_rescate_bruto: string
  retencion_practicada: string
  impuesto_declarar: string
  neto_estimado: string
}

// postgres-js devuelve las filas como array; otros drivers (PGlite en las pruebas), dentro de { rows }.
async function rows<T>(query: Promise<unknown>): Promise<T[]> {
  const result = await query
  return (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[]
}

const text = (value: unknown) => value instanceof Date ? value.toISOString().slice(0, 10) : value === null || value === undefined ? null : String(value)

export default defineEventHandler(async (event) => {
  const user = await requireSessionUser(event)

  // CLIENTE 01 (o '*'): informe de todos los clientes. CLIENTE 03: solo los asociados al usuario
  // (usuarios_clientes). Sin ninguna de las dos, nada: la página exige lo mismo en el navegador.
  const seeAllClients = hasAuthority(user, 'CLIENTE', '01')
  if (!seeAllClients && !hasAuthority(user, 'CLIENTE', '03')) {
    throw createError({ statusCode: 403, message: 'No tienes permiso para consultar el informe de inversiones.' })
  }

  const query = getQuery(event)
  const selectedClientId = query.clienteId

  if (selectedClientId !== undefined && typeof selectedClientId !== 'string') {
    throw createError({ statusCode: 400, message: 'El identificador del cliente no es válido.' })
  }

  const clientLinks = seeAllClients
    ? await db
        .select({ cliente: clientes })
        .from(clientes)
        .where(and(isNull(clientes.fechaBorrado), selectedClientId ? eq(clientes.idCliente, selectedClientId) : undefined))
        .orderBy(asc(clientes.titular1))
    : await db
        .select({ cliente: clientes })
        .from(usuariosClientes)
        .innerJoin(clientes, eq(usuariosClientes.idCliente, clientes.idCliente))
        .where(and(
          isNull(clientes.fechaBorrado),
          eq(usuariosClientes.userId, user.id),
          selectedClientId ? eq(usuariosClientes.idCliente, selectedClientId) : undefined
        ))
        .orderBy(asc(clientes.titular1))

  if (clientLinks.length === 0) {
    throw createError({
      statusCode: 404,
      message: selectedClientId
        ? (seeAllClients ? 'Ese cliente no existe.' : 'No tienes acceso a ese cliente.')
        : (seeAllClients ? 'No hay clientes para generar el informe.' : 'Tu usuario no tiene ningún cliente asociado para generar el informe.')
    })
  }

  const reports = await Promise.all(clientLinks.map(async ({ cliente }) => {
    const [resumenRows, contratoRows, movimientoRows] = await Promise.all([
      rows<ResumenRow>(db.execute(sql`SELECT * FROM v_informe_clientes WHERE id_cliente = ${cliente.idCliente}`)),
      rows<ContratoRow>(db.execute(sql`SELECT * FROM v_informe_contratos WHERE id_cliente = ${cliente.idCliente} ORDER BY fecha_inicio, id_contrato`)),
      rows<MovimientoRow>(db.execute(sql`SELECT * FROM v_informe_movimientos WHERE id_cliente = ${cliente.idCliente} ORDER BY fecha_mov, id_mov`))
    ])
    const resumen = resumenRows[0]

    return {
      cliente: {
        idCliente: cliente.idCliente,
        titular1: cliente.titular1,
        titular2: cliente.titular2,
        estadoInforme: cliente.estadoInforme,
        fechaCorte: text(resumen?.situacion_a) ?? '',
        capitalAportadoHist: resumen?.capital_aportado ?? '0',
        capitalVivoHoy: resumen?.capital_vivo ?? '0',
        interesBruto2026: resumen?.interes_bruto_anio ?? '0',
        retencion2026: resumen?.retencion_anio ?? '0',
        impuestoPendiente2026: resumen?.impuesto_pendiente_anio ?? '0',
        netoEstimado2026: resumen?.neto_estimado_anio ?? '0'
      },
      contratos: contratoRows.map(row => ({
        idContrato: row.id_contrato,
        producto: row.inversion,
        entidad: row.entidad,
        codigoRef: row.codigo_ref,
        fechaInicio: text(row.fecha_inicio) ?? '',
        estado: row.estado,
        tipoInteres: row.tipo_interes,
        periodicidad: row.periodicidad,
        cobroFiscal: row.cobro_fiscal,
        capitalInicial: String(row.capital_inicial),
        ampliaciones: String(row.ampliaciones),
        interesBrutoAcum: String(row.interes_bruto_acum),
        netoEstAcum: String(row.neto_est_acum),
        capitalHoy: String(row.capital_hoy),
        proxVencimiento: text(row.prox_vencimiento),
        estProxBruto: String(row.est_prox_bruto)
      })),
      movimientos: movimientoRows.map(row => ({
        idMov: row.id_mov,
        idContrato: row.id_contrato,
        fechaMov: text(row.fecha_mov) ?? '',
        periodo: row.periodo,
        capitalBase: String(row.capital_base),
        interesBruto: String(row.interes_bruto),
        tipoOperacion: row.tipo_operacion,
        notasAuditoria: row.notas_auditoria,
        importeRescateBruto: String(row.importe_rescate_bruto),
        retencionPracticada: String(row.retencion_practicada),
        impuestoDeclarar: String(row.impuesto_declarar),
        netoEstimado: String(row.neto_estimado)
      }))
    }
  }))

  return { reports }
})
