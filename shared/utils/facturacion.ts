// Facturación de comisiones: valores cerrados que comparten la base de datos, el cálculo
// (server/utils/facturacion.ts) y las páginas.

/** Tipos de movimiento (movimientos_liquidaciones.tipo_movimiento). */
export const TIPOS_MOVIMIENTO = [
  'contrato', 'ampliacion', 'capitalizacion', 'rescate_intereses', 'rescate_capital', 'rescate_total', 'renovacion', 'paso_producto'
] as const
export type TipoMovimiento = typeof TIPOS_MOVIMIENTO[number]

export const TIPO_MOVIMIENTO_LABEL: Record<TipoMovimiento, string> = {
  contrato: 'Contrato (entrada inicial)',
  ampliacion: 'Ampliación (aportación extraordinaria)',
  capitalizacion: 'Capitalización de intereses',
  rescate_intereses: 'Rescate de intereses',
  rescate_capital: 'Rescate de capital',
  rescate_total: 'Rescate total',
  renovacion: 'Renovación',
  paso_producto: 'Paso de producto'
}

/** Movimientos que meten dinero en el contrato y generan producción. */
export const MOVIMIENTOS_PRODUCCION: readonly TipoMovimiento[] = ['contrato', 'ampliacion', 'renovacion', 'paso_producto']

/** Conceptos de las líneas de comisión, como en la hoja Comisiones del Excel. */
export const CONCEPTOS_COMISION = [
  'Nueva producción', 'Cartera (renovación)', 'Cartera (paso de producto)', 'Cartera semestral', 'Cartera anual'
] as const
export type ConceptoComision = typeof CONCEPTOS_COMISION[number]

export const REGLA_CONCEPTOS = ['produccion', 'cartera'] as const
export const REGLA_PERIODICIDADES = ['inicio', 'semestral', 'anual', 'renovacion'] as const
export const REGLA_BASES = ['importe', 'aportado', 'capital_total', 'capital_devengado'] as const
export const REGLA_CICLOS = ['mes', '21_20'] as const
export const REGLA_COBROS = ['mes', 'semanal'] as const
export const ESTADOS_MOVIMIENTO = ['realizado', 'previsto'] as const
export const PERIODOS_INTERES = ['diario', 'mensual', '45_dias', 'trimestral', 'semestral', 'anual'] as const
export const ESTADOS_FACTURA = ['emitida', 'cobrada', 'anulada'] as const
export type EstadoFactura = typeof ESTADOS_FACTURA[number]

/** Devengada: fecha de devengo hasta hoy. Prevista: posterior (proyección). */
export function estadoLinea(fechaDevengo: string, hoy: string) {
  return fechaDevengo <= hoy ? 'Devengada' : 'Prevista'
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** '2026-09' → 'septiembre 2026'. */
export function nombreMes(mes: string) {
  const [year, month] = mes.split('-')
  return `${MESES[Number(month) - 1] ?? month} ${year}`
}
