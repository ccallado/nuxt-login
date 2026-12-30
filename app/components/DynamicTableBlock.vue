<script setup lang="ts">
interface AvailableColumn {
  id: string | number
  label?: string
  visible?: boolean
}

interface DynamicTableConfig {
  id: string
  title?: string
  description?: string
  tableName?: string
  availableColumns?: AvailableColumn[]
}

type TableRow = Record<string, unknown>

const props = defineProps<{
  block: DynamicTableConfig
  rows: TableRow[]
  selectedColumnIds: string[]
  userFields: string[]
  users: Array<{ id: number, email: string }>
  /** Columnas clave foránea: valor guardado → texto del registro relacionado. */
  fkLabels?: Record<string, Record<string, string>>
}>()

const emit = defineEmits<{
  'update:selectedColumnIds': [selectedIds: string[]]
  'selectRow': [row: TableRow]
}>()

const columnOptions = computed(() => (props.block.availableColumns ?? [])
  .map(column => String(column.id)))

const visibleColumns = computed(() => (props.block.availableColumns ?? [])
  .filter(column => props.selectedColumnIds.includes(String(column.id)))
  .map(column => ({
    id: String(column.id),
    key: String(column.id),
    label: column.label || String(column.id)
  })))

// ---- Marcados para borrar (borrado lógico, columna fecha_borrado): solo se ven con el pin activado.
// La tabla tiene borrado lógico si sus filas traen la columna; el pin se recuerda por tabla en este navegador.
const conBorradoLogico = computed(() => props.rows.some(row => 'fecha_borrado' in row))
const verMarcados = ref(false)
const claveMarcados = computed(() => `tabla-ver-marcados:${props.block.id}`)
const estaMarcada = (row: TableRow) => row.fecha_borrado !== null && row.fecha_borrado !== undefined
const totalMarcados = computed(() => props.rows.filter(estaMarcada).length)
const filasVisibles = computed(() => verMarcados.value ? props.rows : props.rows.filter(row => !estaMarcada(row)))

function cambiarVerMarcados() {
  verMarcados.value = !verMarcados.value
  localStorage.setItem(claveMarcados.value, verMarcados.value ? '1' : '0')
}

// ---- Búsqueda: filtra por lo que se ve en las columnas visibles (sin distinguir mayúsculas ni acentos).
const busqueda = ref('')
const normalizar = (valor: unknown) => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const filasFiltradas = computed(() => {
  const terminos = normalizar(busqueda.value).split(/\s+/).filter(Boolean)
  if (!terminos.length) return filasVisibles.value
  return filasVisibles.value.filter((row) => {
    const texto = visibleColumns.value.map(column => normalizar(getCellValue(row, column.key))).join(' ')
    return terminos.every(termino => texto.includes(termino))
  })
})

// ---- Ordenación: clic en la cabecera → ascendente, descendente y sin ordenar.
const orden = ref<{ columna: string, dir: 'asc' | 'desc' } | null>(null)

function ordenarPor(columna: string) {
  if (orden.value?.columna !== columna) orden.value = { columna, dir: 'asc' }
  else if (orden.value.dir === 'asc') orden.value = { columna, dir: 'desc' }
  else orden.value = null
}

function iconoOrden(columna: string) {
  if (orden.value?.columna !== columna) return 'i-lucide-arrow-up-down'
  return orden.value.dir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'
}

const comparador = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
const vacio = (valor: unknown) => valor === null || valor === undefined || valor === '' || valor === '-'

const filasOrdenadas = computed(() => {
  if (!orden.value) return filasFiltradas.value
  const { columna, dir } = orden.value
  const signo = dir === 'asc' ? 1 : -1
  return [...filasFiltradas.value].sort((a, b) => {
    const va = getCellValue(a, columna)
    const vb = getCellValue(b, columna)
    // Los vacíos siempre al final, se ordene como se ordene.
    if (vacio(va) || vacio(vb)) return vacio(va) === vacio(vb) ? 0 : vacio(va) ? 1 : -1
    const na = typeof va === 'number' ? va : Number(va)
    const nb = typeof vb === 'number' ? vb : Number(vb)
    if (Number.isFinite(na) && Number.isFinite(nb) && String(va).trim() !== '' && String(vb).trim() !== '') return (na - nb) * signo
    return comparador.compare(String(va), String(vb)) * signo
  })
})

// Al buscar u ordenar se vuelve a la primera página.
watch([busqueda, orden, verMarcados], () => {
  pagina.value = 1
})

// ---- Paginación: se elige cuántas líneas por página; la elección se guarda por tabla en este navegador.
const OPCIONES_POR_PAGINA = [10, 25, 50, 100]
const TODAS = 0
const opcionesPorPagina = [
  ...OPCIONES_POR_PAGINA.map(valor => ({ label: `${valor} por página`, value: valor })),
  { label: 'Todas', value: TODAS }
]
const porPagina = ref(OPCIONES_POR_PAGINA[0]!)
const pagina = ref(1)
const claveGuardada = computed(() => `tabla-por-pagina:${props.block.id}`)

onMounted(() => {
  const texto = localStorage.getItem(claveGuardada.value)
  const guardado = Number(texto)
  if (texto !== null && (guardado === TODAS || OPCIONES_POR_PAGINA.includes(guardado))) porPagina.value = guardado
  verMarcados.value = localStorage.getItem(claveMarcados.value) === '1'
})

function cambiarPorPagina(valor: unknown) {
  porPagina.value = Number(valor)
  pagina.value = 1
  localStorage.setItem(claveGuardada.value, String(porPagina.value))
}

const totalPaginas = computed(() => porPagina.value === TODAS ? 1 : Math.max(1, Math.ceil(filasOrdenadas.value.length / porPagina.value)))
// Si cambian las filas (filtro, otro registro) y la página ya no existe, se va a la última.
watch(totalPaginas, (total) => {
  if (pagina.value > total) pagina.value = total
})

const filasPagina = computed(() => {
  if (porPagina.value === TODAS) return filasOrdenadas.value
  const inicio = (pagina.value - 1) * porPagina.value
  return filasOrdenadas.value.slice(inicio, inicio + porPagina.value)
})

const rango = computed(() => {
  const total = filasOrdenadas.value.length
  const todas = filasVisibles.value.length
  const deTotal = total < todas ? ` (filtrados de ${todas})` : ''
  if (!total) return busqueda.value ? `0 de ${todas}` : ''
  if (porPagina.value === TODAS) return `${total} ${total === 1 ? 'registro' : 'registros'}${deTotal}`
  const desde = (pagina.value - 1) * porPagina.value + 1
  const hasta = Math.min(total, pagina.value * porPagina.value)
  return `${desde}–${hasta} de ${total}${deTotal}`
})

function updateSelectedColumns(value: unknown) {
  if (!Array.isArray(value)) return
  emit('update:selectedColumnIds', value.map(String))
}

function getCellValue(row: TableRow, columnKey: string) {
  const camelValues = row.datosDinamicos
  const snakeValues = row.datos_dinamicos
  const camelValue = camelValues && typeof camelValues === 'object'
    ? (camelValues as Record<string, unknown>)[columnKey]
    : undefined
  const snakeValue = snakeValues && typeof snakeValues === 'object'
    ? (snakeValues as Record<string, unknown>)[columnKey]
    : undefined
  const value = row[columnKey] ?? camelValue ?? snakeValue

  const fkLabel = value === null || value === undefined ? undefined : props.fkLabels?.[columnKey]?.[String(value)]
  if (fkLabel !== undefined) return fkLabel

  if (
    value === null
    || value === undefined
    || !props.block.tableName
    || !props.userFields.includes(columnKey)
  ) {
    return value ?? '-'
  }

  const user = props.users.find(candidate => String(candidate.id) === String(value))
  return user?.email ?? value
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col gap-4 border-b border-gray-100 pb-4 dark:border-gray-800 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 class="text-lg font-bold text-gray-900 dark:text-white">
          {{ block.title || block.tableName || 'Listado de Datos' }}
        </h2>
        <p
          v-if="block.description"
          class="text-xs text-gray-500"
        >
          {{ block.description }}
        </p>
      </div>
      <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
        <UInput
          v-model="busqueda"
          icon="i-lucide-search"
          placeholder="Filtrar…"
          class="w-full sm:w-56"
          aria-label="Filtrar filas"
        >
          <template
            v-if="busqueda"
            #trailing
          >
            <UButton
              color="neutral"
              variant="link"
              size="sm"
              icon="i-lucide-x"
              aria-label="Quitar filtro"
              @click="busqueda = ''"
            />
          </template>
        </UInput>
        <!-- Pin «Marcados para borrar»: enseña también los registros marcados (en rojo) para recuperarlos -->
        <UButton
          v-if="conBorradoLogico"
          :label="totalMarcados ? `Marcados para borrar (${totalMarcados})` : 'Marcados para borrar'"
          :icon="verMarcados ? 'i-lucide-pin' : 'i-lucide-pin-off'"
          :color="verMarcados ? 'error' : 'neutral'"
          :variant="verMarcados ? 'soft' : 'outline'"
          class="whitespace-nowrap"
          :aria-pressed="verMarcados"
          @click="cambiarVerMarcados"
        />
        <USelectMenu
          :model-value="selectedColumnIds"
          multiple
          :items="columnOptions"
          class="w-full sm:w-48"
          placeholder="Columnas..."
          @update:model-value="updateSelectedColumns"
        />
      </div>
    </div>

    <div class="w-full overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <table class="min-w-full divide-y divide-gray-200 text-left text-sm dark:divide-gray-800">
        <thead class="bg-gray-50 text-xs font-medium uppercase tracking-wider text-gray-700 dark:bg-gray-800/50 dark:text-gray-300">
          <tr>
            <th
              v-for="column in visibleColumns"
              :key="column.id"
              class="px-4 py-3"
              :aria-sort="orden?.columna === column.key ? (orden.dir === 'asc' ? 'ascending' : 'descending') : 'none'"
            >
              <button
                type="button"
                class="inline-flex items-center gap-1 uppercase hover:text-gray-900 dark:hover:text-white"
                :title="`Ordenar por ${column.label}`"
                @click="ordenarPor(column.key)"
              >
                {{ column.label }}
                <UIcon
                  :name="iconoOrden(column.key)"
                  class="size-3.5"
                  :class="orden?.columna === column.key ? 'text-primary' : 'opacity-40'"
                />
              </button>
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-200 text-gray-900 dark:divide-gray-800 dark:text-gray-100">
          <tr
            v-for="(row, rowIndex) in filasPagina"
            :key="(pagina - 1) * porPagina + rowIndex"
            class="cursor-pointer transition-colors"
            :class="estaMarcada(row)
              ? 'bg-red-50 text-red-700 line-through decoration-red-300 hover:bg-red-100/70 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50'
              : 'hover:bg-gray-50/50 dark:hover:bg-gray-800/20'"
            :title="estaMarcada(row) ? 'Marcado para borrar: selecciónalo para recuperarlo' : undefined"
            @click="emit('selectRow', row)"
          >
            <td
              v-for="(column, columnIndex) in visibleColumns"
              :key="column.id"
              class="whitespace-nowrap px-4 py-3 font-mono text-xs"
            >
              <UIcon
                v-if="columnIndex === 0 && estaMarcada(row)"
                name="i-lucide-trash"
                class="me-1 size-3.5 align-text-bottom"
              />
              {{ getCellValue(row, column.key) }}
            </td>
          </tr>
          <tr v-if="!filasPagina.length">
            <td
              :colspan="visibleColumns.length || 1"
              class="px-4 py-8 text-center text-sm italic text-gray-400"
            >
              {{ filasVisibles.length ? 'Ninguna fila coincide con el filtro.' : 'No hay registros.' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      v-if="filasVisibles.length"
      class="flex flex-col gap-3 text-sm text-gray-500 sm:flex-row sm:items-center sm:justify-between"
    >
      <div class="flex items-center gap-3">
        <USelect
          :model-value="porPagina"
          :items="opcionesPorPagina"
          class="w-40"
          size="sm"
          aria-label="Líneas por página"
          @update:model-value="cambiarPorPagina"
        />
        <span>{{ rango }}</span>
      </div>
      <UPagination
        v-if="totalPaginas > 1"
        v-model:page="pagina"
        :total="filasOrdenadas.length"
        :items-per-page="porPagina"
        size="sm"
      />
    </div>
  </div>
</template>
