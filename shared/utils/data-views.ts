// Bloques genéricos de datos del creador de páginas: ficha, tabla con totales, gráfico, fichas con detalle
// y selector de registro. Todos leen de /api/db/data-view, que valida columnas y aplica los permisos.
//
// Un campo (DataViewField) es una o varias columnas:
// - formato de texto o fecha: los valores se unen con el separador (titular_1 y titular_2);
// - formato numérico: se suman (capital_inicial + ampliaciones);
// - con denominador: porcentaje = suma de columnas / suma del denominador × 100.

export const DATA_VIEW_BLOCK_TYPES = ['record-picker', 'record-summary', 'aggregate-table', 'data-chart', 'detail-list'] as const
export type DataViewBlockType = typeof DATA_VIEW_BLOCK_TYPES[number]

export const DATA_VIEW_BLOCK_INFO: Record<DataViewBlockType, { label: string, icon: string }> = {
  'record-picker': { label: 'Selector de registro', icon: 'i-lucide-list-filter' },
  'record-summary': { label: 'Ficha de registro', icon: 'i-lucide-id-card' },
  'aggregate-table': { label: 'Tabla con totales', icon: 'i-lucide-sheet' },
  'data-chart': { label: 'Gráfico', icon: 'i-lucide-chart-pie' },
  'detail-list': { label: 'Fichas con detalle', icon: 'i-lucide-rows-3' }
}

export function isDataViewBlockType(type: string): type is DataViewBlockType {
  return (DATA_VIEW_BLOCK_TYPES as readonly string[]).includes(type)
}

export const VIEW_FORMATS = ['text', 'money', 'number', 'percent', 'date'] as const
export type ViewFormat = typeof VIEW_FORMATS[number]

export const VIEW_FORMAT_OPTIONS: Array<{ value: ViewFormat, label: string }> = [
  { value: 'text', label: 'Texto' },
  { value: 'money', label: 'Importe (€)' },
  { value: 'number', label: 'Número' },
  { value: 'percent', label: 'Porcentaje' },
  { value: 'date', label: 'Fecha' }
]

export const GROUP_MODES = ['value', 'year', 'month'] as const
export type GroupMode = typeof GROUP_MODES[number]

export const GROUP_MODE_OPTIONS: Array<{ value: GroupMode, label: string }> = [
  { value: 'value', label: 'Por valor de la columna' },
  { value: 'year', label: 'Por año (columna de fecha)' },
  { value: 'month', label: 'Por mes (columna de fecha)' }
]

export const SUMMARY_LAYOUTS = ['table', 'cards', 'heading'] as const
export const SUMMARY_LAYOUT_OPTIONS = [
  { value: 'table', label: 'Tabla (etiqueta y valor)' },
  { value: 'cards', label: 'Tarjetas' },
  { value: 'heading', label: 'Cabecera (el primer campo en grande)' }
]

export const CHART_TYPES = ['donut', 'bars', 'columns'] as const
export type ChartType = typeof CHART_TYPES[number]
export const CHART_TYPE_OPTIONS: Array<{ value: ChartType, label: string }> = [
  { value: 'donut', label: 'Anillo (reparto del primer campo)' },
  { value: 'bars', label: 'Barras horizontales apiladas' },
  { value: 'columns', label: 'Columnas apiladas' }
]

/** Colores por defecto de las series de los gráficos, en orden. */
export const CHART_COLORS = ['#173b73', '#c79a48', '#5d79a8', '#8b5cf6', '#f59e0b', '#10b981']

export const NUMERIC_FORMATS: readonly ViewFormat[] = ['money', 'number', 'percent']

export const MAX_VIEW_FIELDS = 20
export const MAX_FIELD_COLUMNS = 5
export const MAX_VIEW_ROWS = 500

export interface DataViewField {
  id: string
  label: string
  columns: string[]
  denominator?: string[]
  separator?: string
  format: ViewFormat
  color?: string
}

export interface DataViewGroupBy {
  column: string
  mode: GroupMode
  /** Si la columna es clave foránea: columnas de la tabla relacionada que forman la etiqueta. */
  labelColumns?: string[]
  labelSeparator?: string
  /** Cabecera de la columna del grupo en las tablas. */
  label?: string
}

export interface DataViewDetail {
  tableName: string
  /** Columna de la tabla de detalle que apunta al registro principal. */
  linkColumn: string
  /** Columna del registro principal a la que apunta (normalmente su clave primaria). */
  parentColumn: string
  title?: string
  fields: DataViewField[]
  orderBy?: string
  orderDir?: 'asc' | 'desc'
}

/** Configuración de un bloque de datos (block.view). */
export interface DataView {
  tableName: string
  /** Filtro por un parámetro de la URL: columna = ?param= (lo fija el selector de registro). */
  filterColumn?: string
  filterParam?: string
  yearColumn?: string
  year?: number
  orderBy?: string
  orderDir?: 'asc' | 'desc'
  groupBy?: DataViewGroupBy
  fields: DataViewField[]
  layout?: typeof SUMMARY_LAYOUTS[number]
  chartType?: ChartType
  showTotals?: boolean
  highlightLast?: boolean
  note?: string
  // Selector de registro: guarda el valor elegido en ?pickerParam= de la URL
  pickerParam?: string
  valueColumn?: string
  labelColumns?: string[]
  labelSeparator?: string
  pickerLabel?: string
  showPrint?: boolean
  // Fichas con detalle
  titleFields?: DataViewField[]
  subtitleFields?: DataViewField[]
  badgeColumn?: string
  detail?: DataViewDetail
}

/** Petición a /api/db/data-view. */
export interface DataViewRequest {
  tableName: string
  mode: 'rows' | 'aggregate'
  columns?: string[]
  sums?: string[]
  filter?: { column: string, value: string | number }
  filterIn?: { column: string, values: Array<string | number> }
  year?: { column: string, value: number }
  groupBy?: Pick<DataViewGroupBy, 'column' | 'mode' | 'labelColumns' | 'labelSeparator'>
  orderBy?: string
  orderDir?: 'asc' | 'desc'
  limit?: number
}

export type DataRow = Record<string, unknown>

const unique = (values: Array<string | undefined>) => [...new Set(values.filter((value): value is string => Boolean(value)))]

export function isNumericFormat(format: ViewFormat) {
  return NUMERIC_FORMATS.includes(format)
}

/** Columnas que necesita un campo (las suyas y las del denominador). */
export function fieldColumns(field: DataViewField) {
  return unique([...field.columns, ...(field.denominator ?? [])])
}

/** Columnas numéricas que hay que sumar para calcular los campos en una consulta agrupada. */
export function sumColumns(fields: DataViewField[]) {
  return unique(fields.filter(field => isNumericFormat(field.format) || field.denominator?.length).flatMap(fieldColumns))
}

const toNumber = (value: unknown) => {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

/** Suma en céntimos para no arrastrar errores de coma flotante con importes. */
export function sumValues(values: unknown[]) {
  return values.reduce<number>((total, value) => total + Math.round(toNumber(value) * 100), 0) / 100
}

/** Valor de un campo para una fila (ver la cabecera del fichero). */
export function computeField(field: DataViewField, row: DataRow | undefined): string | number | null {
  if (!row) return null
  if (field.denominator?.length) {
    const denominator = sumValues(field.denominator.map(column => row[column]))
    return denominator ? sumValues(field.columns.map(column => row[column])) / denominator * 100 : 0
  }
  if (isNumericFormat(field.format)) return sumValues(field.columns.map(column => row[column]))

  const values = field.columns
    .map(column => row[column])
    .filter(value => value !== null && value !== undefined && value !== '')
  if (field.format === 'date') return values.length ? String(values[0]) : null
  return values.length ? values.map(String).join(field.separator ?? ' ') : null
}

const currency = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

export function formatViewValue(value: unknown, format: ViewFormat): string {
  if (value === null || value === undefined || value === '') return '—'
  switch (format) {
    case 'money':
      return currency.format(toNumber(value))
    case 'number':
      return toNumber(value).toLocaleString('es-ES', { maximumFractionDigits: 2 })
    case 'percent':
      return `${toNumber(value).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`
    case 'date': {
      const date = new Date(`${String(value).slice(0, 10)}T12:00:00`)
      return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('es-ES').format(date)
    }
    default:
      return String(value)
  }
}

/** Texto de un campo ya formateado. */
export function displayField(field: DataViewField, row: DataRow | undefined) {
  return formatViewValue(computeField(field, row), field.format)
}

/** Etiqueta de un grupo: la de la tabla relacionada, el nombre del mes o el valor. */
export function groupLabel(row: DataRow, groupBy: DataViewGroupBy | undefined) {
  const label = row.__label
  if (label !== null && label !== undefined && label !== '') return String(label)
  const group = row.__group
  if (groupBy?.mode === 'month') return MONTH_NAMES[toNumber(group) - 1] ?? String(group)
  return group === null || group === undefined ? '—' : String(group)
}

/** Fila con la suma de cada columna numérica: para la fila de totales (los porcentajes se recalculan con las sumas). */
export function totalsRow(rows: DataRow[], fields: DataViewField[]): DataRow {
  return Object.fromEntries(sumColumns(fields).map(column => [column, sumValues(rows.map(row => row[column]))]))
}

/** Valor del parámetro de la URL que filtra el bloque, o undefined si no hay. */
export function filterValue(view: DataView, query: Record<string, unknown>): string | undefined {
  if (!view.filterColumn || !view.filterParam) return undefined
  const value = query[view.filterParam]
  return typeof value === 'string' && value ? value : undefined
}

/** El bloque filtra por un parámetro de la URL que todavía no tiene valor: no se consulta nada. */
export function waitsForFilter(view: DataView, query: Record<string, unknown>) {
  return Boolean(view.filterColumn && view.filterParam) && filterValue(view, query) === undefined
}

function commonFilters(view: DataView, query: Record<string, unknown>): Pick<DataViewRequest, 'filter' | 'year'> {
  const value = filterValue(view, query)
  return {
    filter: value !== undefined && view.filterColumn ? { column: view.filterColumn, value } : undefined,
    year: view.yearColumn && view.year ? { column: view.yearColumn, value: view.year } : undefined
  }
}

/** Petición para los bloques que trabajan con filas (ficha, tabla sin agrupar, fichas con detalle, selector). */
export function rowsRequest(view: DataView, query: Record<string, unknown>, extraFields: DataViewField[] = [], limit = MAX_VIEW_ROWS): DataViewRequest {
  const fields = [...view.fields, ...extraFields]
  return {
    tableName: view.tableName,
    mode: 'rows',
    columns: unique([
      ...fields.flatMap(fieldColumns),
      view.valueColumn,
      ...(view.labelColumns ?? []),
      view.badgeColumn,
      view.detail?.parentColumn
    ]),
    ...commonFilters(view, query),
    orderBy: view.orderBy || undefined,
    orderDir: view.orderDir,
    limit
  }
}

/** Petición agrupada (tabla con totales agrupada y gráficos). */
export function aggregateRequest(view: DataView, query: Record<string, unknown>): DataViewRequest {
  const groupBy = view.groupBy!
  return {
    tableName: view.tableName,
    mode: 'aggregate',
    sums: sumColumns(view.fields),
    groupBy: {
      column: groupBy.column,
      mode: groupBy.mode,
      labelColumns: groupBy.mode === 'value' && groupBy.labelColumns?.length ? groupBy.labelColumns : undefined,
      labelSeparator: groupBy.labelSeparator
    },
    ...commonFilters(view, query)
  }
}

export function newViewFieldId() {
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

export function createViewField(column = '', format: ViewFormat = 'text', label = column): DataViewField {
  return { id: newViewFieldId(), label, columns: column ? [column] : [], format }
}

/** Bloque nuevo de datos con valores por defecto. */
export function createDataViewBlock(type: DataViewBlockType) {
  const view: DataView = { tableName: '', fields: [] }
  if (type === 'record-summary') view.layout = 'table'
  if (type === 'data-chart') {
    view.chartType = 'donut'
    view.groupBy = { column: '', mode: 'value' }
  }
  if (type === 'aggregate-table') view.showTotals = false
  if (type === 'record-picker') {
    view.pickerParam = ''
    view.labelColumns = []
    view.pickerLabel = 'Registro'
    view.showPrint = true
  }
  if (type === 'detail-list') {
    view.titleFields = []
    view.subtitleFields = []
  }
  return {
    id: `block_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    title: type === 'record-picker' ? '' : DATA_VIEW_BLOCK_INFO[type].label,
    description: '',
    view
  }
}
