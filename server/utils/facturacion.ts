// Cálculo de las comisiones (líneas de facturación) a partir de contratos, movimientos y reglas_comision.
//
// - Producción: cada movimiento que mete dinero (contrato, ampliación, renovación, paso de producto) o, si el
//   contrato no tiene movimiento de entrada, su capital inicial en la fecha de inicio.
//   · Lo que viene de otro proveedor, o el dinero nuevo, comisiona como producción.
//   · En una renovación o paso de producto dentro del mismo proveedor, lo reinvertido comisiona como cartera
//     (con la escala por número de renovación) y el dinero nuevo como producción. base_produccion y
//     base_cartera del movimiento, si están, mandan (por ejemplo, los intereses reinvertidos de Inversus).
//   · Cobro semanal (regla cobro_produccion = semanal): corte el jueves a las 12:00; cobro el lunes siguiente.
// - Cartera periódica (semestral o anual desde el inicio), mientras el contrato siga activo en esa fecha,
//   con la base de la regla: aportado, capital total o capital con los intereses devengados por días.
//   Ciclo 21_20: lo que cae del 21 de un mes al 20 del siguiente se factura en ese mes siguiente.
// - Sin comisión: autocontratos, compañías con comisiona = false y productos sin reglas.
// - Prescriptor: % de la comisión bruta de los clientes que presentó, salvo en las aportaciones extraordinarias.
import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm'
import {
  clientes, comisiones, contratosInversion, movimientosLiquidaciones, parametrosFacturacion, prescriptores, reglasComision
} from '#server/db/schema'
import { table_companhia as companhiaTable } from '#server/db/schema/companhia'
import { table_productos as productosTable } from '#server/db/schema/productos'
import { MOVIMIENTOS_PRODUCCION, TIPOS_MOVIMIENTO, type ConceptoComision, type TipoMovimiento } from '#shared/utils/facturacion'

// ---------------------------------------------------------------- tipos de entrada y salida

export interface ContratoFact {
  idContrato: string
  idCliente: string
  idProducto: number | null
  fechaInicio: string
  capitalInicial: number
  conTermino: boolean
  esAutocontrato: boolean
  fechaBaja: string | null
  tasaInteres: number | null
  periodoInteres: string | null
  numeroRenovacion: number
}

export interface ProductoFact {
  id: number
  idCompanhia: number | null
  companhiaComisiona: boolean
}

export interface MovimientoFact {
  idMov: string
  idContrato: string
  fechaMov: string
  tipoMovimiento: TipoMovimiento | null
  importeNuevo: number
  importeReinvertido: number
  idContratoOrigen: string | null
  baseProduccion: number | null
  baseCartera: number | null
  /** 'YYYY-MM-DDTHH:mm' */
  fechaRegistro: string | null
  interesBruto: number
  importeRescateBruto: number
}

export interface ReglaFact {
  id: number
  idProducto: number
  concepto: 'produccion' | 'cartera'
  periodicidad: 'inicio' | 'semestral' | 'anual' | 'renovacion'
  base: 'importe' | 'aportado' | 'capital_total' | 'capital_devengado'
  porcentaje: number
  retencionPct: number
  renovacionDesde: number | null
  renovacionHasta: number | null
  cicloFacturacion: 'mes' | '21_20'
  cobroProduccion: 'mes' | 'semanal'
  vigenteDesde: string
  vigenteHasta: string | null
  notas: string | null
}

export interface DatosFacturacion {
  contratos: ContratoFact[]
  productos: ProductoFact[]
  movimientos: MovimientoFact[]
  reglas: ReglaFact[]
  /** id_cliente → id del prescriptor */
  prescriptorDeCliente: Map<string, number>
}

export interface OpcionesFacturacion {
  /** Última fecha que se proyecta (YYYY-MM-DD). */
  horizonte: string
  /** Fracción de la comisión bruta para el prescriptor (0.25). */
  porcentajePrescriptor: number
  /** Hora supuesta de registro si el movimiento no la tiene (HH:mm). */
  horaRegistroDefecto: string
}

export interface LineaComision {
  clave: string
  idContrato: string
  idMovimiento: string | null
  idCliente: string
  idCompanhia: number | null
  idRegla: number
  fechaDevengo: string
  mesFacturacion: string
  semanaProduccion: string | null
  semanaCobro: string | null
  concepto: ConceptoComision
  base: number
  porcentaje: number
  bruto: number
  retencionPct: number
  retencion: number
  neto: number
  esAportacionExtra: boolean
  idPrescriptor: number | null
  pagoPrescriptor: number
  notas: string
}

// ---------------------------------------------------------------- fechas (YYYY-MM-DD, sin zona horaria)

const toDate = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00Z`)
const fmt = (date: Date) => date.toISOString().slice(0, 10)
const addDays = (value: string, days: number) => fmt(new Date(toDate(value).getTime() + days * 86_400_000))
const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000)

/** Suma meses; si el día no existe en el mes de destino, el último día de ese mes (31/08 + 6 meses = 28/02). */
export function addMonths(value: string, months: number) {
  const date = toDate(value)
  const day = date.getUTCDate()
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return fmt(target)
}

const mesDe = (value: string) => value.slice(0, 7)

/** Ciclo del 21 al 20: del 21/08 al 20/09 se factura en septiembre. */
export function mesCiclo2120(value: string) {
  return toDate(value).getUTCDate() >= 21 ? mesDe(addMonths(`${mesDe(value)}-01`, 1)) : mesDe(value)
}

/**
 * Semana de producción y de cobro con corte el jueves a las 12:00 (hora de España, la que se anota):
 * lo registrado hasta el jueves a las 12:00 cuenta en esa semana y se cobra el lunes siguiente.
 */
export function semanaCobro(registro: string) {
  const day = registro.slice(0, 10)
  const time = registro.slice(11, 16) || '00:00'
  const weekday = (toDate(day).getUTCDay() + 6) % 7 // 0 = lunes … 6 = domingo
  let monday = addDays(day, -weekday)
  const afterCutoff = weekday > 3 || (weekday === 3 && time > '12:00')
  if (afterCutoff) monday = addDays(monday, 7)
  return { semanaProduccion: monday, semanaCobro: addDays(monday, 7) }
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

// ---------------------------------------------------------------- saldo del contrato en una fecha

interface Evento {
  fecha: string
  tipo: TipoMovimiento
  entrada: number
  interes: number
  rescate: number
}

/** Aportado (dinero del cliente) y capital total (con intereses capitalizados) hasta una fecha incluida. */
function saldo(eventos: Evento[], fecha: string) {
  let aportado = 0
  let capital = 0
  let ultimo: string | null = null
  for (const evento of eventos) {
    if (evento.fecha > fecha) break
    if (MOVIMIENTOS_PRODUCCION.includes(evento.tipo)) {
      aportado += evento.entrada
      capital += evento.entrada
      ultimo = evento.fecha
    } else if (evento.tipo === 'capitalizacion') {
      capital += evento.interes
      ultimo = evento.fecha
    } else if (evento.tipo === 'rescate_capital') {
      // El rescate sale primero de los intereses: lo aportado solo baja si se saca más que eso.
      capital -= evento.rescate
      aportado = Math.max(0, Math.min(aportado, capital))
    } else if (evento.tipo === 'rescate_total') {
      aportado = 0
      capital = 0
    }
  }
  return { aportado: round2(aportado), capital: round2(Math.max(capital, 0)), ultimo }
}

const PERIODOS_POR_ANIO: Record<string, number> = { 'diario': 365, 'mensual': 12, '45_dias': 365 / 45, 'trimestral': 4, 'semestral': 2, 'anual': 1 }

/** Intereses devengados desde la última capitalización (o entrada) hasta la fecha, prorrateados por días. */
function devengado(contrato: ContratoFact, capital: number, desde: string | null, hasta: string) {
  if (!contrato.tasaInteres || !desde) return { importe: 0, nota: contrato.tasaInteres ? '' : 'Sin tasa de interés: no se suman intereses devengados' }
  const porAnio = PERIODOS_POR_ANIO[contrato.periodoInteres ?? 'anual'] ?? 1
  const diaria = contrato.periodoInteres === 'diario' ? contrato.tasaInteres : contrato.tasaInteres * porAnio / 365
  const dias = Math.max(0, daysBetween(desde, hasta))
  return { importe: round2(capital * diaria * dias), nota: `Incluye ${dias} días de intereses devengados` }
}

// ---------------------------------------------------------------- reglas

function reglaVigente(reglas: ReglaFact[], fecha: string, filtro: (regla: ReglaFact) => boolean) {
  return reglas.find(regla => filtro(regla)
    && regla.vigenteDesde <= fecha
    && (!regla.vigenteHasta || fecha <= regla.vigenteHasta))
}

const enEscala = (regla: ReglaFact, renovacion: number) =>
  (regla.renovacionDesde === null || renovacion >= regla.renovacionDesde)
  && (regla.renovacionHasta === null || renovacion <= regla.renovacionHasta)

// ---------------------------------------------------------------- cálculo

export function calcularComisiones(datos: DatosFacturacion, opciones: OpcionesFacturacion): LineaComision[] {
  const productos = new Map(datos.productos.map(producto => [producto.id, producto]))
  const contratos = new Map(datos.contratos.map(contrato => [contrato.idContrato, contrato]))
  const lineas: LineaComision[] = []

  for (const contrato of datos.contratos) {
    const producto = contrato.idProducto === null ? undefined : productos.get(contrato.idProducto)
    if (!producto || !producto.companhiaComisiona || contrato.esAutocontrato) continue
    const reglas = datos.reglas.filter(regla => regla.idProducto === producto.id)
    if (reglas.length === 0) continue

    const idPrescriptor = datos.prescriptorDeCliente.get(contrato.idCliente) ?? null
    const movimientos = datos.movimientos
      .filter(movimiento => movimiento.idContrato === contrato.idContrato)
      .sort((a, b) => a.fechaMov.localeCompare(b.fechaMov) || a.idMov.localeCompare(b.idMov))

    // Entrada inicial: el movimiento «contrato» o, si no hay, el capital inicial en la fecha de inicio.
    const entradas: Array<MovimientoFact & { tipoMovimiento: TipoMovimiento }> = movimientos
      .filter((movimiento): movimiento is MovimientoFact & { tipoMovimiento: TipoMovimiento } =>
        Boolean(movimiento.tipoMovimiento && MOVIMIENTOS_PRODUCCION.includes(movimiento.tipoMovimiento)))
    // Una renovación o un paso de producto el día de inicio ya es la entrada inicial.
    const hayEntradaInicial = entradas.some(movimiento =>
      movimiento.tipoMovimiento === 'contrato' || movimiento.fechaMov <= contrato.fechaInicio)
    if (!hayEntradaInicial && contrato.capitalInicial > 0) {
      entradas.unshift({
        idMov: '', idContrato: contrato.idContrato, fechaMov: contrato.fechaInicio, tipoMovimiento: 'contrato',
        importeNuevo: contrato.capitalInicial, importeReinvertido: 0, idContratoOrigen: null, baseProduccion: null,
        baseCartera: null, fechaRegistro: null, interesBruto: 0, importeRescateBruto: 0
      })
    }

    const eventos: Evento[] = [
      ...entradas.map(movimiento => ({
        fecha: movimiento.fechaMov,
        tipo: movimiento.tipoMovimiento,
        entrada: movimiento.importeNuevo + movimiento.importeReinvertido,
        interes: 0,
        rescate: 0
      })),
      ...movimientos
        .filter(movimiento => movimiento.tipoMovimiento && !MOVIMIENTOS_PRODUCCION.includes(movimiento.tipoMovimiento))
        .map(movimiento => ({
          fecha: movimiento.fechaMov,
          tipo: movimiento.tipoMovimiento!,
          entrada: 0,
          interes: movimiento.interesBruto,
          rescate: movimiento.importeRescateBruto
        }))
    ].sort((a, b) => a.fecha.localeCompare(b.fecha))

    const linea = (regla: ReglaFact, datosLinea: {
      clave: string
      idMovimiento: string | null
      fechaDevengo: string
      mesFacturacion: string
      semanaProduccion?: string | null
      semanaCobro?: string | null
      concepto: ConceptoComision
      base: number
      esAportacionExtra?: boolean
      notas: string[]
    }) => {
      const bruto = round2(datosLinea.base * regla.porcentaje)
      const retencion = round2(bruto * regla.retencionPct)
      const esAportacionExtra = datosLinea.esAportacionExtra ?? false
      lineas.push({
        clave: datosLinea.clave,
        idContrato: contrato.idContrato,
        idMovimiento: datosLinea.idMovimiento,
        idCliente: contrato.idCliente,
        idCompanhia: producto.idCompanhia,
        idRegla: regla.id,
        fechaDevengo: datosLinea.fechaDevengo,
        mesFacturacion: datosLinea.mesFacturacion,
        semanaProduccion: datosLinea.semanaProduccion ?? null,
        semanaCobro: datosLinea.semanaCobro ?? null,
        concepto: datosLinea.concepto,
        base: round2(datosLinea.base),
        porcentaje: regla.porcentaje,
        bruto,
        retencionPct: regla.retencionPct,
        retencion,
        neto: round2(bruto - retencion),
        esAportacionExtra,
        idPrescriptor,
        pagoPrescriptor: idPrescriptor && !esAportacionExtra ? round2(bruto * opciones.porcentajePrescriptor) : 0,
        notas: [regla.notas, ...datosLinea.notas].filter(Boolean).join(' · ')
      })
    }

    // ---- Producción y cartera de renovación (por cada entrada de dinero)
    for (const entrada of entradas) {
      if (entrada.fechaMov > opciones.horizonte) continue
      const origen = entrada.idContratoOrigen ? contratos.get(entrada.idContratoOrigen) : undefined
      const companhiaOrigen = origen?.idProducto ? productos.get(origen.idProducto)?.idCompanhia : undefined
      const mismoProveedor = !origen || companhiaOrigen === producto.idCompanhia
      const esRenovacion = entrada.tipoMovimiento === 'renovacion' || entrada.tipoMovimiento === 'paso_producto'

      let baseProduccion: number
      let baseCartera: number
      if (entrada.baseProduccion !== null || entrada.baseCartera !== null) {
        baseProduccion = entrada.baseProduccion ?? 0
        baseCartera = entrada.baseCartera ?? 0
      } else if (esRenovacion && mismoProveedor) {
        baseProduccion = entrada.importeNuevo
        baseCartera = entrada.importeReinvertido
      } else {
        baseProduccion = entrada.importeNuevo + entrada.importeReinvertido
        baseCartera = 0
      }
      const idMov = entrada.idMov || null
      const claveMov = entrada.idMov || 'inicio'

      if (baseProduccion > 0) {
        const regla = reglaVigente(reglas, entrada.fechaMov, item => item.concepto === 'produccion')
        if (regla) {
          const notas: string[] = []
          if (!mismoProveedor) notas.push('Reinversión de otro proveedor: todo comisiona como producción')
          if (esRenovacion && mismoProveedor && baseCartera > 0) notas.push('Intereses o dinero nuevo que se mantienen en la inversión')
          if (entrada.tipoMovimiento === 'ampliacion') notas.push('Aportación extraordinaria')
          if (regla.cobroProduccion === 'semanal') {
            const registro = entrada.fechaRegistro ?? `${entrada.fechaMov}T${opciones.horaRegistroDefecto}`
            if (!entrada.fechaRegistro) notas.push(`Registro supuesto a las ${opciones.horaRegistroDefecto} del día del movimiento`)
            const semana = semanaCobro(registro)
            linea(regla, {
              clave: `${contrato.idContrato}|${claveMov}|produccion|${entrada.fechaMov}`,
              idMovimiento: idMov,
              fechaDevengo: entrada.fechaMov,
              mesFacturacion: mesDe(semana.semanaCobro),
              semanaProduccion: semana.semanaProduccion,
              semanaCobro: semana.semanaCobro,
              concepto: 'Nueva producción',
              base: baseProduccion,
              esAportacionExtra: entrada.tipoMovimiento === 'ampliacion',
              notas
            })
          } else {
            linea(regla, {
              clave: `${contrato.idContrato}|${claveMov}|produccion|${entrada.fechaMov}`,
              idMovimiento: idMov,
              fechaDevengo: entrada.fechaMov,
              mesFacturacion: mesDe(entrada.fechaMov),
              concepto: 'Nueva producción',
              base: baseProduccion,
              esAportacionExtra: entrada.tipoMovimiento === 'ampliacion',
              notas
            })
          }
        }
      }

      if (baseCartera > 0) {
        const renovacion = Math.max(contrato.numeroRenovacion, 1)
        const regla = reglaVigente(reglas, entrada.fechaMov, item =>
          item.concepto === 'cartera' && item.periodicidad === 'renovacion' && enEscala(item, renovacion))
        if (regla) {
          const pasoProducto = entrada.tipoMovimiento === 'paso_producto'
          linea(regla, {
            clave: `${contrato.idContrato}|${claveMov}|cartera|${entrada.fechaMov}`,
            idMovimiento: idMov,
            fechaDevengo: entrada.fechaMov,
            mesFacturacion: mesDe(entrada.fechaMov),
            concepto: pasoProducto ? 'Cartera (paso de producto)' : 'Cartera (renovación)',
            base: baseCartera,
            notas: [`${pasoProducto ? 'Paso de producto' : 'Renovación'} nº ${renovacion}`]
          })
        }
      }
    }

    // ---- Cartera periódica (semestral o anual desde el inicio)
    if (contrato.conTermino) continue
    const periodicas = reglas.filter(regla => regla.concepto === 'cartera' && (regla.periodicidad === 'semestral' || regla.periodicidad === 'anual'))
    for (const periodicidad of ['semestral', 'anual'] as const) {
      if (!periodicas.some(regla => regla.periodicidad === periodicidad)) continue
      const paso = periodicidad === 'semestral' ? 6 : 12
      const rescateTotal = eventos.find(evento => evento.tipo === 'rescate_total')?.fecha
      for (let n = 1; ; n++) {
        const fecha = addMonths(contrato.fechaInicio, paso * n)
        if (fecha > opciones.horizonte) break
        // Solo si el producto sigue activo al empezar el periodo.
        if ((contrato.fechaBaja && contrato.fechaBaja <= fecha) || (rescateTotal && rescateTotal <= fecha)) break
        const regla = reglaVigente(periodicas, fecha, item => item.periodicidad === periodicidad)
        if (!regla) continue

        const estado = saldo(eventos, fecha)
        const notas: string[] = []
        let base = estado.capital
        if (regla.base === 'aportado') {
          base = estado.aportado
          notas.push('Base = dinero aportado, sin intereses')
        } else if (regla.base === 'capital_devengado') {
          const extra = devengado(contrato, estado.capital, estado.ultimo, fecha)
          base = estado.capital + extra.importe
          if (extra.nota) notas.push(extra.nota)
        } else {
          notas.push('Base = capital del cliente, incluidos los intereses')
        }
        if (base <= 0) continue

        const ciclo = regla.cicloFacturacion === '21_20'
        const mes = ciclo ? mesCiclo2120(fecha) : mesDe(fecha)
        if (ciclo) {
          const desde = toDate(fecha).getUTCDate() >= 21 ? `${mesDe(fecha)}-21` : `${mesDe(addMonths(`${mesDe(fecha)}-01`, -1))}-21`
          notas.push(`Periodo ${desde.split('-').reverse().join('/')} a ${`${mes}-20`.split('-').reverse().join('/')}`)
        }
        linea(regla, {
          clave: `${contrato.idContrato}|-|cartera-${periodicidad}|${fecha}`,
          idMovimiento: null,
          fechaDevengo: fecha,
          mesFacturacion: mes,
          concepto: periodicidad === 'semestral' ? 'Cartera semestral' : 'Cartera anual',
          base,
          notas
        })
      }
    }
  }

  return lineas.sort((a, b) => a.fechaDevengo.localeCompare(b.fechaDevengo) || a.clave.localeCompare(b.clave))
}

// ---------------------------------------------------------------- base de datos

const num = (value: unknown) => (value === null || value === undefined || value === '' ? 0 : Number(value))
const numOrNull = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value))
const dateStr = (value: unknown) => (value instanceof Date ? value.toISOString().slice(0, 10) : value ? String(value).slice(0, 10) : null)
const dateTimeStr = (value: unknown) => {
  if (!value) return null
  if (value instanceof Date) {
    const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
    return local.toISOString().slice(0, 16)
  }
  return String(value).replace(' ', 'T').slice(0, 16)
}

/** Parámetros de facturación con sus valores por defecto. */
export async function leerParametrosFacturacion(ejecutor: typeof db = db): Promise<OpcionesFacturacion & { serieFactura: string }> {
  const rows = await ejecutor.select().from(parametrosFacturacion)
  const valor = (clave: string) => rows.find(row => row.clave === clave)?.valor
  const porcentaje = Number(valor('porcentaje_prescriptor') ?? '0.25')
  const horizonte = valor('horizonte_proyeccion')
  const hora = valor('hora_registro_defecto')
  return {
    porcentajePrescriptor: Number.isFinite(porcentaje) ? porcentaje : 0.25,
    horizonte: horizonte && /^\d{4}-\d{2}-\d{2}$/.test(horizonte) ? horizonte : `${new Date().getFullYear() + 1}-03-31`,
    horaRegistroDefecto: hora && /^\d{2}:\d{2}$/.test(hora) ? hora : '09:00',
    serieFactura: (valor('serie_factura') || 'F').replace(/[^A-Za-z0-9]/g, '').slice(0, 10) || 'F'
  }
}

export async function cargarDatosFacturacion(ejecutor: typeof db = db): Promise<DatosFacturacion> {
  // Lo marcado para borrar no genera comisiones, como si se hubiera borrado (un prescriptor marcado
  // cuenta como «sin prescriptor», igual que el ON DELETE SET NULL del borrado físico).
  const [contratoRows, productoRows, movimientoRows, reglaRows, clienteRows] = await Promise.all([
    ejecutor.select().from(contratosInversion).where(isNull(contratosInversion.fechaBorrado)),
    ejecutor.select({ id: productosTable.id, idCompanhia: productosTable.comanhia, comisiona: companhiaTable.comisiona })
      .from(productosTable)
      .leftJoin(companhiaTable, eq(productosTable.comanhia, companhiaTable.id))
      .where(isNull(productosTable.fechaBorrado)),
    ejecutor.select().from(movimientosLiquidaciones).where(isNull(movimientosLiquidaciones.fechaBorrado)),
    ejecutor.select().from(reglasComision).where(isNull(reglasComision.fechaBorrado)),
    ejecutor.select({ idCliente: clientes.idCliente, idPrescriptor: sql<number | null>`CASE WHEN ${prescriptores.fechaBorrado} IS NULL THEN ${clientes.idPrescriptor} END` })
      .from(clientes)
      .leftJoin(prescriptores, eq(clientes.idPrescriptor, prescriptores.id))
      .where(isNull(clientes.fechaBorrado))
  ])

  // Los movimientos «previsto» no se facturan (igual que en el informe). Un contrato cuya entrada (contrato,
  // renovación o paso de producto) solo está prevista es un contrato previsto: tampoco se factura
  // (si no, se tomaría su capital inicial como una entrada de dinero nuevo).
  const entradasPorContrato = new Map<string, boolean[]>()
  for (const row of movimientoRows) {
    if (!row.tipoMovimiento || !['contrato', 'renovacion', 'paso_producto'].includes(row.tipoMovimiento)) continue
    const lista = entradasPorContrato.get(row.idContrato) ?? []
    lista.push(row.estadoMovimiento === 'previsto')
    entradasPorContrato.set(row.idContrato, lista)
  }
  const contratosPrevistos = new Set([...entradasPorContrato]
    .filter(([, previstas]) => previstas.every(Boolean))
    .map(([idContrato]) => idContrato))

  return {
    contratos: contratoRows.filter(row => !contratosPrevistos.has(row.idContrato)).map(row => ({
      idContrato: row.idContrato,
      idCliente: row.idCliente,
      idProducto: row.idProducto,
      fechaInicio: dateStr(row.fechaInicio)!,
      capitalInicial: num(row.capitalInicial),
      conTermino: row.conTermino,
      esAutocontrato: row.esAutocontrato,
      fechaBaja: dateStr(row.fechaBaja),
      tasaInteres: numOrNull(row.tasaInteres),
      periodoInteres: row.periodoInteres,
      numeroRenovacion: row.numeroRenovacion
    })),
    productos: productoRows.map(row => ({
      id: row.id,
      idCompanhia: row.idCompanhia || null,
      companhiaComisiona: row.comisiona ?? true
    })),
    movimientos: movimientoRows.filter(row => row.estadoMovimiento !== 'previsto' && !contratosPrevistos.has(row.idContrato)).map(row => ({
      idMov: row.idMov,
      idContrato: row.idContrato,
      fechaMov: dateStr(row.fechaMov)!,
      tipoMovimiento: (row.tipoMovimiento || null) as TipoMovimiento | null,
      importeNuevo: num(row.importeNuevo),
      importeReinvertido: num(row.importeReinvertido),
      idContratoOrigen: row.idContratoOrigen,
      baseProduccion: numOrNull(row.baseProduccion),
      baseCartera: numOrNull(row.baseCartera),
      fechaRegistro: dateTimeStr(row.fechaRegistro),
      interesBruto: num(row.interesBruto),
      importeRescateBruto: num(row.importeRescateBruto)
    })),
    reglas: reglaRows.map(row => ({
      id: row.id,
      idProducto: row.idProducto,
      concepto: row.concepto as ReglaFact['concepto'],
      periodicidad: row.periodicidad as ReglaFact['periodicidad'],
      base: row.base as ReglaFact['base'],
      porcentaje: num(row.porcentaje),
      retencionPct: num(row.retencionPct),
      renovacionDesde: row.renovacionDesde,
      renovacionHasta: row.renovacionHasta,
      cicloFacturacion: row.cicloFacturacion === '21_20' ? '21_20' as const : 'mes' as const,
      cobroProduccion: row.cobroProduccion === 'semanal' ? 'semanal' as const : 'mes' as const,
      vigenteDesde: dateStr(row.vigenteDesde)!,
      vigenteHasta: dateStr(row.vigenteHasta),
      notas: row.notas
    })).sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde)),
    prescriptorDeCliente: new Map(clienteRows
      .filter(row => row.idPrescriptor !== null)
      .map(row => [row.idCliente, row.idPrescriptor!]))
  }
}

/** Datos que el cálculo no puede usar: se avisan en la página para que se corrijan. */
export function avisosFacturacion(datos: DatosFacturacion) {
  const avisos: string[] = []
  const sinProducto = datos.contratos.filter(contrato => contrato.idProducto === null)
  if (sinProducto.length) {
    avisos.push(`Contratos sin producto (no generan comisión): ${sinProducto.map(contrato => contrato.idContrato).join(', ')}`)
  }
  const sinTipo = datos.movimientos.filter(movimiento =>
    !movimiento.tipoMovimiento || !(TIPOS_MOVIMIENTO as readonly string[]).includes(movimiento.tipoMovimiento))
  if (sinTipo.length) {
    avisos.push(`Movimientos sin tipo de movimiento válido (no se tienen en cuenta): ${sinTipo.map(movimiento => movimiento.idMov).join(', ')}`)
  }
  return avisos
}

/**
 * Vuelve a calcular las líneas que no están en ninguna factura. Las facturadas no se tocan
 * (y una línea calculada con la misma clave que una facturada no se duplica).
 */
export async function recalcularComisiones(ejecutor: typeof db = db) {
  const opciones = await leerParametrosFacturacion(ejecutor)
  const datos = await cargarDatosFacturacion(ejecutor)
  const lineas = calcularComisiones(datos, opciones)
  const avisos = avisosFacturacion(datos)

  return await ejecutor.transaction(async (tx) => {
    // Las facturadas y las marcadas como no facturables se conservan tal cual; el resto se rehace.
    const facturadas = await tx.select({ clave: comisiones.clave }).from(comisiones)
      .where(or(isNotNull(comisiones.idFactura), eq(comisiones.excluida, true)))
    const clavesFacturadas = new Set(facturadas.map(row => row.clave))
    await tx.delete(comisiones).where(and(isNull(comisiones.idFactura), eq(comisiones.excluida, false)))

    const nuevas = lineas.filter(linea => !clavesFacturadas.has(linea.clave))
    for (let i = 0; i < nuevas.length; i += 200) {
      await tx.insert(comisiones).values(nuevas.slice(i, i + 200).map(linea => ({
        ...linea,
        base: String(linea.base),
        porcentaje: String(linea.porcentaje),
        bruto: String(linea.bruto),
        retencionPct: String(linea.retencionPct),
        retencion: String(linea.retencion),
        neto: String(linea.neto),
        pagoPrescriptor: String(linea.pagoPrescriptor)
      })))
    }
    return { calculadas: lineas.length, guardadas: nuevas.length, yaFacturadas: lineas.length - nuevas.length, horizonte: opciones.horizonte, avisos }
  })
}

/** Fecha de hoy en España (YYYY-MM-DD): separa las líneas devengadas de las previstas. */
export function hoyMadrid(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** Facturación: objeto ADMIN con actividad 01. */
export function requireFacturacion(event: Parameters<typeof requireAdmin>[0]) {
  return requireAdmin(event, 'No tienes permiso para la facturación.')
}
