<!-- eslint-disable @typescript-eslint/no-explicit-any -->
<script setup lang="ts">
// Editor del bloque de columnas en el creador de páginas: elegir la distribución y, en cada columna,
// añadir, ordenar y quitar bloques (contenido web, tablas dinámicas y métricas).
import type { DropdownMenuItem } from '@nuxt/ui'
import {
  COLUMN_LAYOUTS, CONTENT_BLOCK_INFO, CONTENT_BLOCK_TYPES, applyColumnLayout, columnSpans,
  createContentBlock, isContentBlockType, newBlockId
} from '#shared/utils/page-blocks'
import { DATA_VIEW_BLOCK_INFO, createDataViewBlock, isDataViewBlockType, type DataViewBlockType } from '#shared/utils/data-views'

// Bloques de datos que caben en una columna (el selector de registro va a lo ancho, fuera de las columnas).
const COLUMN_DATA_VIEW_TYPES: DataViewBlockType[] = ['record-summary', 'aggregate-table', 'data-chart', 'detail-list']

const props = defineProps<{
  block: any
  tables: any[]
  /** Crea un bloque de tabla dinámica con los valores iniciales del creador de páginas. */
  createDynamicTable: (id: string) => any
}>()
const block = toRef(props, 'block')

if (!Array.isArray(block.value.columns)) applyColumnLayout(block.value, block.value.layout || '6-6')

const layoutOptions = COLUMN_LAYOUTS.map(item => ({ label: item.label, value: item.value }))
const spans = computed(() => columnSpans(block.value.layout))

// Clases completas (Tailwind solo genera las que aparecen escritas tal cual).
const SPAN_CLASS: Record<number, string> = {
  3: 'md:col-span-3',
  4: 'md:col-span-4',
  6: 'md:col-span-6',
  8: 'md:col-span-8',
  9: 'md:col-span-9',
  12: 'md:col-span-12'
}
function spanClass(index: number) {
  return SPAN_CLASS[spans.value[index] ?? 12]
}

const DATA_BLOCK_INFO: Record<string, { label: string, icon: string }> = {
  'dynamic-table': { label: 'Tabla dinámica', icon: 'i-lucide-database' },
  'stat-cards': { label: 'Métricas', icon: 'i-lucide-chart-no-axes-column-increasing' }
}

function blockInfo(type: string) {
  if (isContentBlockType(type)) return CONTENT_BLOCK_INFO[type]
  if (isDataViewBlockType(type)) return DATA_VIEW_BLOCK_INFO[type]
  return DATA_BLOCK_INFO[type] ?? { label: type, icon: 'i-lucide-square' }
}

function addMenu(column: any): DropdownMenuItem[][] {
  return [
    CONTENT_BLOCK_TYPES.map(type => ({
      label: CONTENT_BLOCK_INFO[type].label,
      icon: CONTENT_BLOCK_INFO[type].icon,
      onSelect: () => column.blocks.push(createContentBlock(type))
    })),
    [
      {
        label: DATA_BLOCK_INFO['dynamic-table']!.label,
        icon: DATA_BLOCK_INFO['dynamic-table']!.icon,
        onSelect: () => column.blocks.push(props.createDynamicTable(newBlockId()))
      },
      {
        label: DATA_BLOCK_INFO['stat-cards']!.label,
        icon: DATA_BLOCK_INFO['stat-cards']!.icon,
        onSelect: () => column.blocks.push({
          id: newBlockId(),
          type: 'stat-cards',
          title: 'Indicadores',
          description: '',
          stats: [{ label: 'Total', value: '0', change: '', icon: 'i-lucide-chart-no-axes-column-increasing' }]
        })
      }
    ],
    COLUMN_DATA_VIEW_TYPES.map(type => ({
      label: DATA_VIEW_BLOCK_INFO[type].label,
      icon: DATA_VIEW_BLOCK_INFO[type].icon,
      onSelect: () => column.blocks.push(createDataViewBlock(type))
    }))
  ]
}

function move(list: any[], index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= list.length) return
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
}

/** Pasa un bloque a la columna de al lado (izquierda -1, derecha +1). */
function moveToColumn(columnIndex: number, blockIndex: number, offset: number) {
  const target = block.value.columns[columnIndex + offset]
  if (!target) return
  const [item] = block.value.columns[columnIndex].blocks.splice(blockIndex, 1)
  target.blocks.push(item)
}
</script>

<template>
  <div class="space-y-3">
    <UFormField
      label="Distribución"
      help="En móvil las columnas se ponen una debajo de otra. Si quitas columnas, sus bloques pasan a la última."
    >
      <USelect
        :model-value="block.layout"
        :items="layoutOptions"
        class="w-full sm:w-80"
        @update:model-value="(value: string) => applyColumnLayout(block, value)"
      />
    </UFormField>

    <div class="grid grid-cols-1 gap-3 md:grid-cols-12">
      <div
        v-for="(column, columnIndex) in block.columns"
        :key="column.id"
        class="min-w-0 space-y-2 rounded-lg border border-dashed border-primary-500/40 bg-primary-500/5 p-2"
        :class="spanClass(Number(columnIndex))"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-primary-600 dark:text-primary-400">
            Columna {{ Number(columnIndex) + 1 }} · {{ spans[Number(columnIndex)] }}/12
          </span>
          <UDropdownMenu
            :items="addMenu(column)"
            :content="{ align: 'end' }"
          >
            <UButton
              icon="i-lucide-plus"
              size="xs"
              variant="soft"
              label="Añadir"
              trailing-icon="i-lucide-chevron-down"
            />
          </UDropdownMenu>
        </div>

        <p
          v-if="!column.blocks.length"
          class="py-4 text-center text-xs italic text-gray-400"
        >
          Columna vacía
        </p>

        <div
          v-for="(child, childIndex) in column.blocks"
          :key="child.id"
          class="space-y-2 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-800 dark:bg-gray-900"
        >
          <div class="flex items-center justify-between gap-1 border-b border-gray-100 pb-1 dark:border-gray-800">
            <span class="flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-gray-700 dark:text-gray-300">
              <UIcon :name="blockInfo(child.type).icon" />
              {{ blockInfo(child.type).label }}
            </span>
            <div class="flex shrink-0">
              <UButton
                icon="i-lucide-arrow-left"
                variant="ghost"
                size="xs"
                aria-label="Pasar a la columna de la izquierda"
                :disabled="columnIndex === 0"
                @click="moveToColumn(Number(columnIndex), Number(childIndex), -1)"
              />
              <UButton
                icon="i-lucide-arrow-up"
                variant="ghost"
                size="xs"
                aria-label="Subir"
                :disabled="childIndex === 0"
                @click="move(column.blocks, Number(childIndex), -1)"
              />
              <UButton
                icon="i-lucide-arrow-down"
                variant="ghost"
                size="xs"
                aria-label="Bajar"
                :disabled="childIndex === column.blocks.length - 1"
                @click="move(column.blocks, Number(childIndex), 1)"
              />
              <UButton
                icon="i-lucide-arrow-right"
                variant="ghost"
                size="xs"
                aria-label="Pasar a la columna de la derecha"
                :disabled="columnIndex === block.columns.length - 1"
                @click="moveToColumn(Number(columnIndex), Number(childIndex), 1)"
              />
              <UButton
                icon="i-lucide-x"
                color="error"
                variant="ghost"
                size="xs"
                aria-label="Quitar bloque"
                @click="column.blocks.splice(childIndex, 1)"
              />
            </div>
          </div>

          <PageContentBlockEditor
            v-if="isContentBlockType(child.type)"
            :block="child"
          />
          <PageDataBlockEditor
            v-else-if="child.type === 'dynamic-table'"
            :block="child"
            :tables="tables"
          />
          <div
            v-else-if="isDataViewBlockType(child.type)"
            class="space-y-2"
          >
            <UInput
              v-model="child.title"
              placeholder="Título"
              size="sm"
              class="w-full"
            />
            <PageDataViewEditor
              :block="child"
              :tables="tables"
            />
          </div>
          <div
            v-else-if="child.type === 'stat-cards'"
            class="space-y-2"
          >
            <UInput
              v-model="child.title"
              placeholder="Título"
              size="sm"
              class="w-full"
            />
            <div
              v-for="(stat, statIndex) in child.stats || []"
              :key="statIndex"
              class="flex flex-wrap gap-1"
            >
              <UInput
                v-model="stat.label"
                placeholder="Etiqueta"
                size="sm"
                class="min-w-20 flex-1"
              />
              <UInput
                v-model="stat.value"
                placeholder="Valor"
                size="sm"
                class="min-w-16 flex-1"
              />
              <UInput
                v-model="stat.change"
                placeholder="Cambio"
                size="sm"
                class="min-w-16 flex-1"
              />
              <UButton
                icon="i-lucide-x"
                color="error"
                variant="ghost"
                size="xs"
                aria-label="Quitar métrica"
                @click="child.stats.splice(statIndex, 1)"
              />
            </div>
            <UButton
              icon="i-lucide-plus"
              size="xs"
              variant="subtle"
              label="Añadir métrica"
              @click="(child.stats ||= []).push({ label: 'Métrica', value: '0', change: '', icon: 'i-lucide-chart-no-axes-column-increasing' })"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
