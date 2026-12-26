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
      <USelectMenu
        :model-value="selectedColumnIds"
        multiple
        :items="columnOptions"
        class="w-full sm:w-48"
        placeholder="Columnas..."
        @update:model-value="updateSelectedColumns"
      />
    </div>

    <div class="w-full overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <table class="min-w-full divide-y divide-gray-200 text-left text-sm dark:divide-gray-800">
        <thead class="bg-gray-50 text-xs font-medium uppercase tracking-wider text-gray-700 dark:bg-gray-800/50 dark:text-gray-300">
          <tr>
            <th
              v-for="column in visibleColumns"
              :key="column.id"
              class="px-4 py-3"
            >
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-200 text-gray-900 dark:divide-gray-800 dark:text-gray-100">
          <tr
            v-for="(row, rowIndex) in rows"
            :key="rowIndex"
            class="cursor-pointer transition-colors hover:bg-gray-50/50 dark:hover:bg-gray-800/20"
            @click="emit('selectRow', row)"
          >
            <td
              v-for="column in visibleColumns"
              :key="column.id"
              class="whitespace-nowrap px-4 py-3 font-mono text-xs"
            >
              {{ getCellValue(row, column.key) }}
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td
              :colspan="visibleColumns.length || 1"
              class="px-4 py-8 text-center text-sm italic text-gray-400"
            >
              No se encontraron registros en la tabla física de PostgreSQL.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
