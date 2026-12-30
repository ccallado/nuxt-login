<script setup lang="ts">
// Editor de los bloques genéricos de datos (shared/utils/data-views.ts) en el creador de páginas.
import {
  CHART_TYPE_OPTIONS, GROUP_MODE_OPTIONS, MAX_FIELD_COLUMNS, SUMMARY_LAYOUT_OPTIONS,
  type DataView
} from '#shared/utils/data-views'

interface DatabaseColumn {
  name: string
  dataType: string
  isPrimaryKey?: boolean
  references?: { table: string, column: string }
}

interface DatabaseTable {
  tableName: string
  isProtected?: boolean
  isView?: boolean
  columns: DatabaseColumn[]
}

interface ViewBlock {
  type: string
  view?: DataView
}

const props = defineProps<{
  block: ViewBlock
  tables: DatabaseTable[]
}>()

// El bloque se edita en su sitio, como en el resto de editores del creador. Siempre tiene su
// configuración completa, aunque venga de una versión anterior o de un JSON escrito a mano.
const block = toRef(props, 'block')
watchEffect(() => {
  const config = (block.value.view ||= { tableName: '', fields: [] })
  config.fields ||= []
  if (block.value.type === 'detail-list') {
    config.titleFields ||= []
    config.subtitleFields ||= []
  }
})
const view = computed<DataView>(() => block.value.view ?? { tableName: '', fields: [] })

const type = computed(() => props.block.type)
const tables = computed(() => (Array.isArray(props.tables) ? props.tables : []))
// Tablas y vistas (las vistas se distinguen en la lista): estos bloques solo leen.
const tableItems = computed(() => tables.value.map(table => ({
  label: table.isView ? `${table.tableName} (vista)` : table.tableName,
  value: table.tableName,
  icon: table.isView ? 'i-lucide-eye' : 'i-lucide-table'
})))

const tableColumns = (name?: string) => tables.value.find(table => table.tableName === name)?.columns ?? []
const columns = computed(() => tableColumns(view.value.tableName))
const columnItems = computed(() => columns.value.map(column => ({ label: `${column.name} (${column.dataType})`, value: column.name })))
const DATE_TYPES = new Set(['date', 'timestamp without time zone', 'timestamp with time zone'])
const dateItems = computed(() => columns.value.filter(column => DATE_TYPES.has(column.dataType)).map(column => ({ label: column.name, value: column.name })))
const orderDirItems = [{ label: 'Ascendente', value: 'asc' }, { label: 'Descendente', value: 'desc' }]

/** Tabla nueva: las columnas elegidas ya no valen. */
function onTableChange() {
  const config = view.value
  config.fields = []
  config.filterColumn = undefined
  config.yearColumn = undefined
  config.orderBy = undefined
  if (config.groupBy) config.groupBy = { column: '', mode: 'value' }
  config.valueColumn = undefined
  config.labelColumns = []
  config.badgeColumn = undefined
  if (config.titleFields) config.titleFields = []
  if (config.subtitleFields) config.subtitleFields = []
  if (config.detail) config.detail = undefined
  const primaryKey = columns.value.find(column => column.isPrimaryKey)?.name
  if (type.value === 'record-picker' && primaryKey) config.valueColumn = primaryKey
}

// ---- Agrupación
const usesGroupBy = computed(() => type.value === 'data-chart' || type.value === 'aggregate-table')
const groupEnabled = computed({
  get: () => Boolean(view.value.groupBy),
  set: (enabled: boolean) => {
    view.value.groupBy = enabled ? { column: '', mode: 'value' } : undefined
  }
})
const groupForeignTable = computed(() => {
  const groupBy = view.value.groupBy
  if (!groupBy?.column || groupBy.mode !== 'value') return undefined
  const references = columns.value.find(column => column.name === groupBy.column)?.references
  const table = references && tables.value.find(item => item.tableName === references.table)
  return table && !table.isProtected ? table : undefined
})
const groupLabelItems = computed(() => (groupForeignTable.value?.columns ?? []).map(column => ({ label: column.name, value: column.name })))
const groupColumnItems = computed(() => view.value.groupBy?.mode === 'value' ? columnItems.value : dateItems.value)

// Las consultas agrupadas suman: los campos tienen que ser numéricos.
const numericFields = computed(() => Boolean(view.value.groupBy?.column) || type.value === 'data-chart')

// ---- Fichas con detalle
const detailEnabled = computed({
  get: () => Boolean(view.value.detail),
  set: (enabled: boolean) => {
    const primaryKey = columns.value.find(column => column.isPrimaryKey)?.name ?? ''
    view.value.detail = enabled ? { tableName: '', linkColumn: '', parentColumn: primaryKey, fields: [] } : undefined
  }
})
const detailColumns = computed(() => tableColumns(view.value.detail?.tableName))
const detailColumnItems = computed(() => detailColumns.value.map(column => ({ label: column.name, value: column.name })))

/** Tabla de detalle: propone la columna que apunta a la tabla principal. */
function onDetailTableChange() {
  const detail = view.value.detail
  if (!detail) return
  detail.fields = []
  detail.orderBy = undefined
  const link = detailColumns.value.find(column => column.references?.table === view.value.tableName)
  detail.linkColumn = link?.name ?? ''
  if (link?.references) detail.parentColumn = link.references.column
}

function limitColumns(list: string[]) {
  return list.slice(0, MAX_FIELD_COLUMNS)
}
</script>

<template>
  <div class="space-y-4 border-t border-gray-100 dark:border-gray-800 pt-3">
    <!-- Tabla -->
    <UFormField
      label="Tabla"
      required
    >
      <USelectMenu
        v-model="view.tableName"
        :items="tableItems"
        value-key="value"
        searchable
        placeholder="Selecciona una tabla..."
        icon="i-lucide-database"
        class="w-full"
        @update:model-value="onTableChange"
      />
    </UFormField>

    <template v-if="view.tableName">
      <!-- SELECTOR DE REGISTRO -->
      <div
        v-if="type === 'record-picker'"
        class="grid gap-3 sm:grid-cols-2"
      >
        <UFormField
          label="Parámetro de la URL"
          description="Los demás bloques filtran por él (por ejemplo clienteId)."
          required
        >
          <UInput
            v-model="view.pickerParam"
            placeholder="clienteId"
            class="w-full"
          />
        </UFormField>
        <UFormField label="Texto del selector">
          <UInput
            v-model="view.pickerLabel"
            placeholder="Cliente"
            class="w-full"
          />
        </UFormField>
        <UFormField
          label="Columna con el valor"
          required
        >
          <USelectMenu
            v-model="view.valueColumn"
            :items="columnItems"
            value-key="value"
            label-key="label"
            class="w-full"
          />
        </UFormField>
        <UFormField label="Columnas que se muestran">
          <USelectMenu
            :model-value="view.labelColumns ?? []"
            :items="columnItems"
            value-key="value"
            label-key="label"
            multiple
            class="w-full"
            @update:model-value="(value: string[]) => view.labelColumns = limitColumns(value)"
          />
        </UFormField>
        <UFormField label="Separador entre columnas">
          <UInput
            v-model="view.labelSeparator"
            placeholder="espacio"
            class="w-full"
          />
        </UFormField>
        <UCheckbox
          v-model="view.showPrint"
          label="Botón Imprimir / Guardar PDF (imprime toda la página sin el selector)"
          class="self-end"
        />
      </div>

      <!-- Filtros (todos menos el selector) -->
      <div
        v-else
        class="grid gap-3 sm:grid-cols-2"
      >
        <UFormField
          label="Filtrar por la columna"
          description="Igual al parámetro de la URL que fija el selector."
        >
          <USelectMenu
            v-model="view.filterColumn"
            :items="columnItems"
            value-key="value"
            label-key="label"
            placeholder="Sin filtro"
            clear
            class="w-full"
          />
        </UFormField>
        <UFormField label="Parámetro de la URL">
          <UInput
            v-model="view.filterParam"
            placeholder="clienteId"
            :disabled="!view.filterColumn"
            class="w-full"
          />
        </UFormField>
        <UFormField label="Solo el año (columna de fecha)">
          <USelectMenu
            v-model="view.yearColumn"
            :items="dateItems"
            value-key="value"
            label-key="label"
            placeholder="Todos los años"
            clear
            class="w-full"
          />
        </UFormField>
        <UFormField label="Año">
          <UInputNumber
            v-model="view.year"
            :min="1900"
            :max="2200"
            :format-options="{ useGrouping: false }"
            :disabled="!view.yearColumn"
            class="w-full"
          />
        </UFormField>
        <template v-if="!view.groupBy">
          <UFormField label="Ordenar por">
            <USelectMenu
              v-model="view.orderBy"
              :items="columnItems"
              value-key="value"
              label-key="label"
              placeholder="Sin orden"
              clear
              class="w-full"
            />
          </UFormField>
          <UFormField label="Sentido">
            <USelectMenu
              v-model="view.orderDir"
              :items="orderDirItems"
              value-key="value"
              label-key="label"
              :disabled="!view.orderBy"
              class="w-full"
            />
          </UFormField>
        </template>
      </div>

      <!-- Agrupación (tabla con totales y gráfico) -->
      <div
        v-if="usesGroupBy"
        class="space-y-3 rounded-lg bg-gray-50 dark:bg-gray-800/40 p-3"
      >
        <UCheckbox
          v-if="type === 'aggregate-table'"
          v-model="groupEnabled"
          label="Agrupar y sumar (si no, una fila por registro)"
        />
        <div
          v-if="view.groupBy"
          class="grid gap-3 sm:grid-cols-2"
        >
          <UFormField label="Agrupar">
            <USelectMenu
              v-model="view.groupBy.mode"
              :items="GROUP_MODE_OPTIONS"
              value-key="value"
              label-key="label"
              class="w-full"
              @update:model-value="() => { view.groupBy!.column = ''; view.groupBy!.labelColumns = undefined }"
            />
          </UFormField>
          <UFormField
            label="Columna"
            required
          >
            <USelectMenu
              v-model="view.groupBy.column"
              :items="groupColumnItems"
              value-key="value"
              label-key="label"
              class="w-full"
              @update:model-value="() => view.groupBy!.labelColumns = undefined"
            />
          </UFormField>
          <UFormField
            v-if="groupForeignTable"
            :label="`Etiqueta (columnas de ${groupForeignTable.tableName})`"
          >
            <USelectMenu
              :model-value="view.groupBy.labelColumns ?? []"
              :items="groupLabelItems"
              value-key="value"
              label-key="label"
              multiple
              placeholder="El valor de la columna"
              class="w-full"
              @update:model-value="(value: string[]) => view.groupBy!.labelColumns = limitColumns(value)"
            />
          </UFormField>
          <UFormField
            v-if="groupForeignTable"
            label="Separador de la etiqueta"
          >
            <UInput
              v-model="view.groupBy.labelSeparator"
              placeholder="espacio"
              class="w-full"
            />
          </UFormField>
          <UFormField
            v-if="type === 'aggregate-table'"
            label="Cabecera de la columna del grupo"
          >
            <UInput
              v-model="view.groupBy.label"
              placeholder="Grupo"
              class="w-full"
            />
          </UFormField>
        </div>
      </div>

      <!-- Opciones de cada tipo -->
      <div
        v-if="type === 'record-summary'"
        class="grid gap-3 sm:grid-cols-2"
      >
        <UFormField label="Presentación">
          <USelectMenu
            v-model="view.layout"
            :items="SUMMARY_LAYOUT_OPTIONS"
            value-key="value"
            label-key="label"
            class="w-full"
          />
        </UFormField>
        <UCheckbox
          v-if="view.layout === 'table'"
          v-model="view.highlightLast"
          label="Último campo en negrita (total)"
          class="self-end"
        />
      </div>
      <UFormField
        v-if="type === 'data-chart'"
        label="Tipo de gráfico"
      >
        <USelectMenu
          v-model="view.chartType"
          :items="CHART_TYPE_OPTIONS"
          value-key="value"
          label-key="label"
          class="w-full"
        />
      </UFormField>
      <div
        v-if="type === 'aggregate-table'"
        class="space-y-3"
      >
        <UCheckbox
          v-model="view.showTotals"
          label="Fila de totales"
        />
        <UFormField label="Nota al pie">
          <UTextarea
            v-model="view.note"
            :rows="2"
            class="w-full"
          />
        </UFormField>
      </div>

      <!-- Fichas con detalle: título, subtítulo y etiqueta de cada ficha -->
      <div
        v-if="type === 'detail-list'"
        class="space-y-3"
      >
        <UFormField label="Título de cada ficha">
          <DataViewFieldsEditor
            :fields="view.titleFields ?? []"
            :columns="columns"
            add-label="Añadir al título"
          />
        </UFormField>
        <UFormField label="Subtítulo">
          <DataViewFieldsEditor
            :fields="view.subtitleFields ?? []"
            :columns="columns"
            add-label="Añadir al subtítulo"
          />
        </UFormField>
        <UFormField label="Etiqueta (arriba a la derecha)">
          <USelectMenu
            v-model="view.badgeColumn"
            :items="columnItems"
            value-key="value"
            label-key="label"
            placeholder="Sin etiqueta"
            clear
            class="w-full"
          />
        </UFormField>
      </div>

      <!-- Campos -->
      <UFormField
        v-if="type !== 'record-picker'"
        :label="type === 'detail-list' ? 'Tarjetas de cada ficha' : type === 'data-chart' ? 'Series (se suman por grupo)' : 'Campos'"
        :description="numericFields ? 'Los datos se agrupan: solo columnas numéricas, que se suman.' : undefined"
      >
        <DataViewFieldsEditor
          :fields="view.fields"
          :columns="columns"
          :numeric-only="numericFields"
          :with-color="type === 'data-chart' && view.chartType !== 'donut'"
        />
      </UFormField>

      <!-- Detalle de cada ficha -->
      <div
        v-if="type === 'detail-list'"
        class="space-y-3 rounded-lg bg-gray-50 dark:bg-gray-800/40 p-3"
      >
        <UCheckbox
          v-model="detailEnabled"
          label="Tabla de detalle en cada ficha (registros relacionados de otra tabla)"
        />
        <template v-if="view.detail">
          <div class="grid gap-3 sm:grid-cols-2">
            <UFormField
              label="Tabla de detalle"
              required
            >
              <USelectMenu
                v-model="view.detail.tableName"
                :items="tableItems"
                value-key="value"
                searchable
                class="w-full"
                @update:model-value="onDetailTableChange"
              />
            </UFormField>
            <UFormField label="Título de la tabla">
              <UInput
                v-model="view.detail.title"
                class="w-full"
              />
            </UFormField>
            <UFormField
              label="Columna del detalle que apunta a la ficha"
              required
            >
              <USelectMenu
                v-model="view.detail.linkColumn"
                :items="detailColumnItems"
                value-key="value"
                label-key="label"
                class="w-full"
              />
            </UFormField>
            <UFormField
              label="Columna de la ficha a la que apunta"
              required
            >
              <USelectMenu
                v-model="view.detail.parentColumn"
                :items="columnItems"
                value-key="value"
                label-key="label"
                class="w-full"
              />
            </UFormField>
            <UFormField label="Ordenar el detalle por">
              <USelectMenu
                v-model="view.detail.orderBy"
                :items="detailColumnItems"
                value-key="value"
                label-key="label"
                placeholder="Sin orden"
                clear
                class="w-full"
              />
            </UFormField>
            <UFormField label="Sentido">
              <USelectMenu
                v-model="view.detail.orderDir"
                :items="orderDirItems"
                value-key="value"
                label-key="label"
                :disabled="!view.detail.orderBy"
                class="w-full"
              />
            </UFormField>
          </div>
          <UFormField label="Columnas del detalle">
            <DataViewFieldsEditor
              :fields="view.detail.fields"
              :columns="detailColumns"
            />
          </UFormField>
        </template>
      </div>
    </template>
  </div>
</template>
