<script setup lang="ts">
// Lista de campos de un bloque de datos (shared/utils/data-views.ts): etiqueta, una o varias columnas,
// formato y, si se quiere, un denominador para sacar un porcentaje.
import {
  CHART_COLORS, MAX_FIELD_COLUMNS, MAX_VIEW_FIELDS, VIEW_FORMAT_OPTIONS, createViewField, isNumericFormat,
  type DataViewField
} from '#shared/utils/data-views'

const props = withDefaults(defineProps<{
  fields: DataViewField[]
  /** Columnas de la tabla del bloque. */
  columns: Array<{ name: string, dataType: string }>
  /** Solo columnas numéricas (consultas agrupadas: los campos se suman). */
  numericOnly?: boolean
  /** Muestra el color de cada campo (series de los gráficos). */
  withColor?: boolean
  addLabel?: string
}>(), {
  numericOnly: false,
  withColor: false,
  addLabel: 'Añadir campo'
})

// La lista es del bloque que se edita: se modifica en su sitio, como en el resto de editores del creador.
const fields = toRef(props, 'fields')

const NUMERIC_TYPES = new Set(['smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision'])

const columnItems = computed(() => props.columns
  .filter(column => !props.numericOnly || NUMERIC_TYPES.has(column.dataType))
  .map(column => ({ label: `${column.name} (${column.dataType})`, value: column.name })))

const numericItems = computed(() => props.columns
  .filter(column => NUMERIC_TYPES.has(column.dataType))
  .map(column => ({ label: column.name, value: column.name })))

const formatItems = computed(() => props.numericOnly
  ? VIEW_FORMAT_OPTIONS.filter(option => isNumericFormat(option.value))
  : VIEW_FORMAT_OPTIONS)

function addField() {
  const field = createViewField('', props.numericOnly ? 'money' : 'text')
  if (props.withColor) field.color = CHART_COLORS[fields.value.length % CHART_COLORS.length]
  fields.value.push(field)
}

/** Al elegir la primera columna, la etiqueta (si estaba vacía) toma su nombre. */
function onColumnsChange(field: DataViewField) {
  if (!field.label && field.columns[0]) field.label = field.columns[0]
}

function move(index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= fields.value.length) return
  const [field] = fields.value.splice(index, 1)
  if (field) fields.value.splice(target, 0, field)
}

function toggleRatio(field: DataViewField, enabled: boolean) {
  field.denominator = enabled ? [] : undefined
  if (enabled) field.format = 'percent'
}
</script>

<template>
  <div class="space-y-2">
    <div
      v-for="(field, index) in fields"
      :key="field.id"
      class="rounded-lg border border-gray-200 dark:border-gray-800 p-2 space-y-2"
    >
      <div class="flex flex-wrap gap-2 items-start">
        <UInput
          v-model="field.label"
          placeholder="Etiqueta"
          size="sm"
          class="w-full sm:w-48"
        />
        <USelectMenu
          v-model="field.columns"
          :items="columnItems"
          value-key="value"
          label-key="label"
          multiple
          searchable
          :placeholder="numericOnly ? 'Columnas a sumar…' : 'Columnas…'"
          size="sm"
          class="flex-1 min-w-48"
          @update:model-value="(value: string[]) => { field.columns = value.slice(0, MAX_FIELD_COLUMNS); onColumnsChange(field) }"
        />
        <USelectMenu
          v-model="field.format"
          :items="formatItems"
          value-key="value"
          label-key="label"
          size="sm"
          class="w-36"
        />
        <UInput
          v-if="withColor"
          v-model="field.color"
          type="color"
          size="sm"
          class="w-14"
        />
        <div class="flex gap-1">
          <UButton
            icon="i-lucide-arrow-up"
            size="xs"
            color="neutral"
            variant="ghost"
            :disabled="index === 0"
            aria-label="Subir"
            @click="move(index, -1)"
          />
          <UButton
            icon="i-lucide-arrow-down"
            size="xs"
            color="neutral"
            variant="ghost"
            :disabled="index === fields.length - 1"
            aria-label="Bajar"
            @click="move(index, 1)"
          />
          <UButton
            icon="i-lucide-trash-2"
            size="xs"
            color="error"
            variant="ghost"
            aria-label="Quitar campo"
            @click="fields.splice(index, 1)"
          />
        </div>
      </div>

      <div class="flex flex-wrap gap-3 items-center text-xs text-gray-500">
        <span v-if="field.columns.length > 1">
          {{ isNumericFormat(field.format) ? 'Las columnas se suman.' : 'Las columnas se unen con el separador.' }}
        </span>
        <UInput
          v-if="field.columns.length > 1 && !isNumericFormat(field.format)"
          v-model="field.separator"
          placeholder="Separador (espacio)"
          size="xs"
          class="w-36"
        />
        <UCheckbox
          :model-value="Array.isArray(field.denominator)"
          label="Porcentaje sobre otras columnas"
          @update:model-value="(value: boolean | 'indeterminate') => toggleRatio(field, value === true)"
        />
        <USelectMenu
          v-if="Array.isArray(field.denominator)"
          v-model="field.denominator"
          :items="numericItems"
          value-key="value"
          label-key="label"
          multiple
          placeholder="Dividir entre la suma de…"
          size="xs"
          class="min-w-56"
        />
      </div>
    </div>

    <UButton
      :label="addLabel"
      icon="i-lucide-plus"
      size="xs"
      color="neutral"
      variant="soft"
      :disabled="fields.length >= MAX_VIEW_FIELDS"
      @click="addField"
    />
  </div>
</template>
