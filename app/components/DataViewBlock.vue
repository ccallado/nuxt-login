<script setup lang="ts">
// Bloques genéricos de datos del creador de páginas (shared/utils/data-views.ts): selector de registro,
// ficha, tabla con totales, gráfico y fichas con detalle. Los datos llegan de /api/db/data-view, que
// valida las columnas y aplica los permisos (también el filtro por cliente).
import {
  CHART_COLORS, aggregateRequest, computeField, displayField, formatViewValue, groupLabel, rowsRequest,
  sumValues, totalsRow, waitsForFilter,
  type DataRow, type DataView, type DataViewField, type DataViewRequest
} from '#shared/utils/data-views'

interface ViewBlock {
  id: string
  type: string
  title?: string
  description?: string
  view?: DataView
}

const props = defineProps<{ block: ViewBlock }>()

const route = useRoute()
const router = useRouter()

const view = computed<DataView>(() => props.block.view ?? { tableName: '', fields: [] })
const fields = computed(() => (view.value.fields ?? []).filter(field => field.columns?.length))
const grouped = computed(() => Boolean(view.value.groupBy?.column))
const waiting = computed(() => waitsForFilter(view.value, route.query))

// ---- Petición principal según el tipo de bloque
function mainRequest(): DataViewRequest | null {
  const config = view.value
  if (!config.tableName || waiting.value) return null
  switch (props.block.type) {
    case 'record-picker':
      if (!config.valueColumn || !config.pickerParam) return null
      return {
        ...rowsRequest({ ...config, fields: [], filterColumn: undefined, filterParam: undefined }, route.query),
        orderBy: config.orderBy || config.labelColumns?.[0] || config.valueColumn
      }
    case 'record-summary':
      return fields.value.length ? rowsRequest(config, route.query, [], 1) : null
    case 'aggregate-table':
      if (!fields.value.length) return null
      return grouped.value ? aggregateRequest(config, route.query) : rowsRequest(config, route.query)
    case 'data-chart':
      return grouped.value && fields.value.length ? aggregateRequest(config, route.query) : null
    case 'detail-list':
      return rowsRequest(config, route.query, [...(config.titleFields ?? []), ...(config.subtitleFields ?? [])])
    default:
      return null
  }
}

const { rows, status, errorMessage } = useDataView(props.block.id, mainRequest)

const configured = computed(() => {
  const config = view.value
  if (!config.tableName) return false
  if (props.block.type === 'record-picker') return Boolean(config.valueColumn && config.pickerParam)
  if (props.block.type === 'data-chart') return grouped.value && fields.value.length > 0
  if (props.block.type === 'detail-list') return true
  return fields.value.length > 0
})

// ---- Selector de registro: el valor elegido va a la URL (?param=) y los demás bloques filtran por él
const pickerOptions = computed(() => {
  const config = view.value
  if (props.block.type !== 'record-picker' || !config.valueColumn) return []
  return rows.value.map((row) => {
    const value = String(row[config.valueColumn!] ?? '')
    const label = (config.labelColumns ?? [])
      .map(column => row[column])
      .filter(item => item !== null && item !== undefined && item !== '')
      .join(config.labelSeparator ?? ' ')
    return { value, label: label || value }
  })
})

const pickerValue = computed({
  get: () => {
    const value = view.value.pickerParam ? route.query[view.value.pickerParam] : undefined
    return typeof value === 'string' ? value : undefined
  },
  set: (value: string | undefined) => {
    const param = view.value.pickerParam
    if (!param) return
    void router.replace({ query: { ...route.query, [param]: value || undefined } })
  }
})

const pickerUnavailable = computed(() =>
  Boolean(pickerValue.value) && pickerOptions.value.length > 0
  && !pickerOptions.value.some(option => option.value === pickerValue.value)
)

// Sin valor en la URL se elige el primero, para que la página no salga vacía.
if (import.meta.client && props.block.type === 'record-picker') {
  watch(pickerOptions, (options) => {
    const [first] = options
    if (!first) return
    // Sin valor en la URL: el primero. Con un único registro, siempre ese (aunque la URL pida otro).
    if (!pickerValue.value || (options.length === 1 && pickerValue.value !== first.value)) {
      pickerValue.value = first.value
    }
  }, { immediate: true })
}

function imprimir() {
  const area = document.querySelector('[data-print-area]') ?? document.body
  printArea(area, document.title)
}

// ---- Tabla con totales
const tableTotals = computed(() => totalsRow(rows.value, fields.value))

function textField(field: DataViewField) {
  return field.format === 'text' || field.format === 'date'
}

function cellClass(field: DataViewField) {
  return textField(field) ? 'text-left' : 'text-right tabular-nums whitespace-nowrap'
}

/** Cabeceras: alineadas como su columna, pero pueden partirse en dos líneas para no ensanchar la tabla. */
function headerClass(field: DataViewField) {
  return textField(field) ? 'text-left' : 'text-right'
}

// ---- Gráficos
function seriesColor(field: DataViewField, index: number) {
  return field.color || CHART_COLORS[index % CHART_COLORS.length]
}

const chartItems = computed(() => {
  const items = rows.value.map(row => ({
    group: Number(row.__group),
    label: groupLabel(row, view.value.groupBy),
    values: fields.value.map(field => Number(computeField(field, row) ?? 0))
  }))
  if (view.value.groupBy?.mode !== 'month' || items.length === 0) return items
  // Por meses: también los meses sin datos (de enero al último con datos), para que el eje sea continuo.
  const last = Math.max(...items.map(item => item.group).filter(Number.isFinite))
  return Array.from({ length: Math.min(Math.max(last, 1), 12) }, (_, index) =>
    items.find(item => item.group === index + 1)
    ?? { group: index + 1, label: groupLabel({ __group: index + 1 }, view.value.groupBy), values: fields.value.map(() => 0) })
})

// Anillo: solo las porciones con valor (un producto a 0 no se dibuja ni sale en la leyenda).
const donutItems = computed(() => chartItems.value.filter(item => (item.values[0] ?? 0) > 0))

const donutTotal = computed(() => sumValues(donutItems.value.map(item => item.values[0] ?? 0)))

/** Barras apiladas con varias series: «+» lo que añade la última (por ejemplo, los intereses sobre lo aportado). */
function barLabel(values: number[]) {
  if (fields.value.length > 1) return `+${formatViewValue(values[values.length - 1] ?? 0, fields.value[fields.value.length - 1]?.format ?? 'number')}`
  return formatViewValue(sumValues(values), firstFormat.value)
}

const donutStyle = computed(() => {
  const total = donutTotal.value
  if (!total) return { background: '#e5e7eb' }
  let cursor = 0
  const segments = donutItems.value.map((item, index) => {
    const start = cursor
    cursor += Math.max(item.values[0] ?? 0, 0) / total * 100
    return `${CHART_COLORS[index % CHART_COLORS.length]} ${start}% ${cursor}%`
  })
  return { background: `conic-gradient(${segments.join(', ')})` }
})

const chartMax = computed(() => {
  const maximum = Math.max(0, ...chartItems.value.map(item => item.values.reduce((total, value) => total + Math.max(value, 0), 0)))
  if (maximum <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(maximum))
  return Math.ceil(maximum / magnitude * 2) / 2 * magnitude
})

const percentOf = (value: number, maximum: number) => (maximum > 0 && value > 0 ? `${value / maximum * 100}%` : '0%')
const firstFormat = computed(() => fields.value[0]?.format ?? 'number')

// ---- Fichas con detalle: filas de la tabla de detalle de todas las fichas en una sola petición
const detailFields = computed(() => (view.value.detail?.fields ?? []).filter(field => field.columns?.length))

const { rows: detailRows } = useDataView(`${props.block.id}-detalle`, () => {
  const detail = view.value.detail
  if (props.block.type !== 'detail-list' || !detail?.tableName || !detail.linkColumn || !detail.parentColumn) return null
  if (!detailFields.value.length || rows.value.length === 0) return null
  return {
    tableName: detail.tableName,
    mode: 'rows',
    columns: [...new Set([detail.linkColumn, ...detailFields.value.flatMap(field => [...field.columns, ...(field.denominator ?? [])])])],
    filterIn: { column: detail.linkColumn, values: rows.value.map(row => String(row[detail.parentColumn] ?? '')) },
    orderBy: detail.orderBy || undefined,
    orderDir: detail.orderDir
  }
})

function detailFor(row: DataRow) {
  const detail = view.value.detail
  if (!detail) return []
  return detailRows.value.filter(item => String(item[detail.linkColumn]) === String(row[detail.parentColumn]))
}

function joined(fieldList: DataViewField[] | undefined, row: DataRow) {
  return (fieldList ?? [])
    .filter(field => field.columns?.length)
    .map((field) => {
      const value = computeField(field, row)
      if (value === null || value === '') return ''
      const text = formatViewValue(value, field.format)
      return field.label ? `${field.label} ${text}` : text
    })
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <section
    class="print-block space-y-3"
    :class="{ 'no-print': block.type === 'record-picker' }"
  >
    <header
      v-if="block.title || block.description"
      class="space-y-1"
    >
      <h2
        v-if="block.title"
        class="text-lg font-bold text-gray-900 dark:text-white"
      >
        {{ block.title }}
      </h2>
      <p
        v-if="block.description"
        class="text-sm text-gray-500 dark:text-gray-400"
      >
        {{ block.description }}
      </p>
    </header>

    <UAlert
      v-if="!configured"
      title="Bloque sin configurar"
      description="Elige la tabla y los campos en el creador de páginas."
      icon="i-lucide-settings-2"
      color="neutral"
      variant="subtle"
    />
    <UAlert
      v-else-if="waiting"
      title="Selecciona un registro"
      description="Este bloque muestra los datos del registro elegido en el selector."
      icon="i-lucide-mouse-pointer-click"
      color="neutral"
      variant="subtle"
    />
    <UAlert
      v-else-if="errorMessage"
      title="No se pudieron cargar los datos"
      :description="errorMessage"
      icon="i-lucide-circle-alert"
      color="error"
      variant="subtle"
    />

    <!-- SELECTOR DE REGISTRO -->
    <div
      v-else-if="block.type === 'record-picker'"
      class="space-y-3"
    >
      <div class="flex flex-wrap items-end justify-between gap-3">
        <!-- Con un único registro no hay nada que elegir: no se muestra y los bloques usan ese -->
        <UFormField
          v-if="pickerOptions.length > 1"
          :label="view.pickerLabel || 'Registro'"
          class="min-w-64"
        >
          <USelectMenu
            v-model="pickerValue"
            :items="pickerOptions"
            value-key="value"
            label-key="label"
            :search-input="{ placeholder: 'Buscar…' }"
            placeholder="Selecciona…"
            class="w-full"
          />
        </UFormField>
        <UButton
          v-if="view.showPrint"
          class="ms-auto"
          icon="i-lucide-printer"
          label="Imprimir / Guardar PDF"
          @click="imprimir"
        />
      </div>
      <UAlert
        v-if="pickerUnavailable"
        title="Registro no disponible"
        :description="`El registro ${pickerValue} no existe o no tienes acceso a él.`"
        icon="i-lucide-triangle-alert"
        color="warning"
        variant="subtle"
      />
      <UAlert
        v-else-if="status === 'success' && pickerOptions.length === 0"
        title="No hay registros"
        description="No tienes ningún registro disponible en esta tabla."
        icon="i-lucide-user-round-x"
        color="warning"
        variant="subtle"
      />
    </div>

    <!-- FICHA DE REGISTRO -->
    <template v-else-if="block.type === 'record-summary'">
      <p
        v-if="status === 'success' && !rows[0]"
        class="text-sm text-gray-500"
      >
        No hay datos.
      </p>
      <div
        v-else-if="view.layout === 'heading'"
        class="space-y-1"
      >
        <p
          v-for="(field, index) in fields"
          :key="field.id"
          :class="index === 0
            ? 'text-2xl font-bold text-gray-900 dark:text-white'
            : 'text-sm text-gray-500 dark:text-gray-400'"
        >
          <template v-if="field.label && index > 0">
            {{ field.label }}
          </template>
          {{ displayField(field, rows[0]) }}
        </p>
      </div>
      <div
        v-else-if="view.layout === 'cards'"
        class="grid gap-3 grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]"
      >
        <div
          v-for="field in fields"
          :key="field.id"
          class="rounded-lg border border-default p-3 space-y-1"
        >
          <span class="block text-xs text-muted">{{ field.label }}</span>
          <strong class="block tabular-nums">{{ displayField(field, rows[0]) }}</strong>
        </div>
      </div>
      <div
        v-else
        class="overflow-x-auto"
      >
        <table class="w-full text-sm border-collapse">
          <tbody>
            <tr
              v-for="(field, index) in fields"
              :key="field.id"
              class="border-b border-default"
              :class="{ 'font-bold': view.highlightLast && index === fields.length - 1 }"
            >
              <th
                scope="row"
                class="py-2 pr-3 text-left font-medium"
              >
                {{ field.label }}
              </th>
              <td class="py-2 text-right tabular-nums whitespace-nowrap">
                {{ displayField(field, rows[0]) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- TABLA CON TOTALES -->
    <div
      v-else-if="block.type === 'aggregate-table'"
      class="space-y-2"
    >
      <div class="overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead>
            <tr class="bg-elevated">
              <th
                v-if="grouped"
                class="p-2 text-left font-bold"
              >
                {{ view.groupBy?.label || 'Grupo' }}
              </th>
              <th
                v-for="field in fields"
                :key="field.id"
                class="p-2 font-bold"
                :class="headerClass(field)"
              >
                {{ field.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, rowIndex) in rows"
              :key="rowIndex"
              class="border-b border-default"
            >
              <td
                v-if="grouped"
                class="p-2"
              >
                {{ groupLabel(row, view.groupBy) }}
              </td>
              <td
                v-for="field in fields"
                :key="field.id"
                class="p-2"
                :class="cellClass(field)"
              >
                {{ displayField(field, row) }}
              </td>
            </tr>
            <tr
              v-if="status === 'success' && rows.length === 0"
            >
              <td
                :colspan="fields.length + (grouped ? 1 : 0)"
                class="p-3 text-center text-gray-500"
              >
                No hay datos.
              </td>
            </tr>
          </tbody>
          <tfoot v-if="view.showTotals && rows.length > 0">
            <tr class="font-bold border-t-2 border-default">
              <td
                v-if="grouped"
                class="p-2"
              >
                Total
              </td>
              <td
                v-for="(field, index) in fields"
                :key="field.id"
                class="p-2"
                :class="cellClass(field)"
              >
                <template v-if="!textField(field)">
                  {{ displayField(field, tableTotals) }}
                </template>
                <template v-else-if="!grouped && index === 0">
                  Total
                </template>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p
        v-if="view.note"
        class="text-xs text-muted"
      >
        {{ view.note }}
      </p>
    </div>

    <!-- GRÁFICO -->
    <figure
      v-else-if="block.type === 'data-chart'"
      class="m-0 rounded-xl border border-default bg-elevated p-4"
    >
      <p
        v-if="status === 'success' && chartItems.length === 0"
        class="text-sm text-gray-500"
      >
        No hay datos.
      </p>

      <!-- Anillo: reparto del primer campo -->
      <template v-else-if="view.chartType === 'donut'">
        <div class="flex justify-center pb-3">
          <div
            class="grid size-52 place-items-center rounded-full"
            :style="donutStyle"
            role="img"
            :aria-label="`${fields[0]?.label}: ${formatViewValue(donutTotal, firstFormat)}`"
          >
            <div class="grid size-34 place-content-center gap-1 rounded-full bg-elevated text-center ring-1 ring-default">
              <span class="text-xs text-muted">{{ fields[0]?.label }}</span>
              <strong class="tabular-nums">{{ formatViewValue(donutTotal, firstFormat) }}</strong>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap justify-center gap-3 text-xs text-muted">
          <span
            v-for="(item, index) in donutItems"
            :key="item.label"
            class="inline-flex items-center gap-1.5"
          >
            <i
              class="inline-block size-2.5 rounded-sm"
              :style="{ background: CHART_COLORS[index % CHART_COLORS.length] }"
            />
            {{ item.label }}: {{ formatViewValue(item.values[0], firstFormat) }}
            <strong>{{ formatViewValue(donutTotal ? (item.values[0] ?? 0) / donutTotal * 100 : 0, 'percent') }}</strong>
          </span>
        </div>
      </template>

      <template v-else>
        <div class="mb-3 flex flex-wrap gap-3 text-xs text-muted">
          <span
            v-for="(field, index) in fields"
            :key="field.id"
            class="inline-flex items-center gap-1.5"
          >
            <i
              class="inline-block size-2.5 rounded-sm"
              :style="{ background: seriesColor(field, index) }"
            />
            {{ field.label }}
          </span>
        </div>

        <!-- Barras horizontales apiladas -->
        <div
          v-if="view.chartType === 'bars'"
          class="divide-y divide-default"
        >
          <div
            v-for="item in chartItems"
            :key="item.label"
            class="grid grid-cols-[7rem_minmax(0,1fr)_max-content] items-center gap-3 py-3"
          >
            <strong class="text-xs">{{ item.label }}</strong>
            <div class="flex h-6 border-b border-gray-400">
              <span
                v-for="(field, index) in fields"
                :key="field.id"
                :style="{ width: percentOf(item.values[index] ?? 0, chartMax), background: seriesColor(field, index) }"
                :title="`${field.label}: ${formatViewValue(item.values[index], field.format)}`"
              />
            </div>
            <strong
              class="text-xs tabular-nums"
              :style="fields.length > 1 ? { color: seriesColor(fields[fields.length - 1]!, fields.length - 1) } : undefined"
              :title="`Total: ${formatViewValue(sumValues(item.values), firstFormat)}`"
            >
              {{ barLabel(item.values) }}
            </strong>
          </div>
        </div>

        <!-- Columnas apiladas -->
        <div
          v-else
          class="grid grid-cols-[4.5rem_minmax(0,1fr)] h-60"
        >
          <div class="flex h-50 flex-col justify-between pr-2 text-right text-[0.68rem] text-muted">
            <span>{{ formatViewValue(chartMax, firstFormat) }}</span>
            <span>{{ formatViewValue(chartMax / 2, firstFormat) }}</span>
            <span>{{ formatViewValue(0, firstFormat) }}</span>
          </div>
          <div
            class="grid items-end border-l border-gray-500"
            :style="{ gridTemplateColumns: `repeat(${Math.max(chartItems.length, 1)}, minmax(1.5rem, 1fr))` }"
          >
            <div
              v-for="item in chartItems"
              :key="item.label"
              class="grid h-55 grid-rows-[12.5rem_1.25rem] justify-items-center items-end text-[0.68rem]"
            >
              <div class="flex h-50 w-2/5 flex-col-reverse">
                <span
                  v-for="(field, index) in fields"
                  :key="field.id"
                  class="block"
                  :style="{ height: percentOf(item.values[index] ?? 0, chartMax), background: seriesColor(field, index) }"
                  :title="`${field.label}: ${formatViewValue(item.values[index], field.format)}`"
                />
              </div>
              <strong class="leading-5">{{ item.label }}</strong>
            </div>
          </div>
        </div>
      </template>
    </figure>

    <!-- FICHAS CON DETALLE -->
    <div
      v-else-if="block.type === 'detail-list'"
      class="space-y-6"
    >
      <p
        v-if="status === 'success' && rows.length === 0"
        class="text-sm text-gray-500"
      >
        No hay datos.
      </p>
      <article
        v-for="(row, rowIndex) in rows"
        :key="rowIndex"
        class="space-y-3"
      >
        <div class="flex justify-between gap-4 rounded-lg bg-elevated px-4 py-3">
          <div class="grid gap-1">
            <strong>{{ joined(view.titleFields, row) }}</strong>
            <span
              v-if="view.subtitleFields?.length"
              class="text-sm text-muted"
            >{{ joined(view.subtitleFields, row) }}</span>
          </div>
          <span
            v-if="view.badgeColumn && row[view.badgeColumn]"
            class="self-start whitespace-nowrap rounded-full border border-default px-2 py-0.5 text-sm"
          >{{ row[view.badgeColumn] }}</span>
        </div>

        <div
          v-if="fields.length"
          class="grid gap-3 grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]"
        >
          <div
            v-for="field in fields"
            :key="field.id"
            class="rounded-lg border border-default p-3 space-y-1"
          >
            <span class="block text-xs text-muted">{{ field.label }}</span>
            <strong class="block tabular-nums">{{ displayField(field, row) }}</strong>
          </div>
        </div>

        <template v-if="view.detail && detailFields.length">
          <h3
            v-if="view.detail.title"
            class="text-sm font-bold"
          >
            {{ view.detail.title }}
          </h3>
          <div class="overflow-x-auto">
            <table class="w-full text-sm border-collapse">
              <thead>
                <tr class="bg-elevated">
                  <th
                    v-for="field in detailFields"
                    :key="field.id"
                    class="p-2 font-bold"
                    :class="headerClass(field)"
                  >
                    {{ field.label }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(item, itemIndex) in detailFor(row)"
                  :key="itemIndex"
                  class="border-b border-default"
                >
                  <td
                    v-for="field in detailFields"
                    :key="field.id"
                    class="p-2"
                    :class="cellClass(field)"
                  >
                    {{ displayField(field, item) }}
                  </td>
                </tr>
                <tr v-if="detailFor(row).length === 0">
                  <td
                    :colspan="detailFields.length"
                    class="p-3 text-center text-gray-500"
                  >
                    Sin registros.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </article>
    </div>
  </section>
</template>
