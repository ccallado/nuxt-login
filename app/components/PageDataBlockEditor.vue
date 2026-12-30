<script setup lang="ts">
import { FORM_BUTTON_TEMPLATES, type FormButton } from '#shared/utils/form-macros'
import { FK_DEFAULT_SEPARATOR, FK_DISPLAY_VALUE, FK_MAX_DISPLAY_FIELDS, fkDisplayFields } from '#shared/utils/fk-display'

interface DatabaseColumn {
  name: string
  dataType: string
  notNull?: boolean
  /** Si es clave foránea: tabla y columna a las que apunta. */
  references?: { table: string, column: string }
}

interface DatabaseTable {
  tableName: string
  /** Tabla del núcleo: sus registros no se leen desde las páginas. */
  isProtected?: boolean
  /** Vista de PostgreSQL: se puede leer (tabla dinámica) pero no guardar en ella (formulario). */
  isView?: boolean
  columns: DatabaseColumn[]
  /** Claves encontradas en el JSON datos_dinamicos de la tabla. */
  jsonKeys?: DatabaseColumn[]
}

interface FormField {
  id: string
  type: string
  label: string
  required?: boolean
}

interface AvailableColumn {
  id: string
  label: string
  visible: boolean
  /** Columna clave foránea: qué mostrar del registro relacionado (ver shared/utils/fk-display.ts). */
  fkDisplay?: string | string[]
  /** Separador entre los campos cuando fkDisplay tiene varios. */
  fkSeparator?: string
}

interface DataBlock {
  type: 'form-fields' | 'dynamic-table'
  title?: string
  description?: string
  tableName?: string
  apiPut?: string
  formId?: string
  schemaType?: string
  fields?: FormField[]
  buttons?: FormButton[]
  availableColumns?: AvailableColumn[]
  onRowClickAction?: 'fill-form' | 'open-page'
  filterByQueryParam?: boolean
  queryParamField?: string
  queryParamSource?: string
  targetPage?: string
  targetParam?: string
}

const props = defineProps<{
  block: DataBlock
  tables: DatabaseTable[]
}>()

const block = toRef(props, 'block')

const tables = computed(() => (Array.isArray(props.tables) ? props.tables : []))

const selectedTable = computed(() =>
  tables.value.find(item => item.tableName === block.value?.tableName)
)

// Formularios: solo tablas, porque guardan. Tablas dinámicas: también vistas, que se distinguen en la lista.
const formTableOptions = computed(() => tables.value.filter(table => !table.isView).map(table => table.tableName))
const readTableOptions = computed(() => tables.value.map(table => ({
  label: table.isView ? `${table.tableName} (vista)` : table.tableName,
  value: table.tableName,
  icon: table.isView ? 'i-lucide-eye' : 'i-lucide-table'
})))

// Columnas reales más las claves del JSON datos_dinamicos (se guardan y se leen dentro de ese JSON).
const sourceFields = computed<DatabaseColumn[]>(() => [
  ...(selectedTable.value?.columns || []),
  ...(selectedTable.value?.jsonKeys || [])
])

const columnOptions = computed(() => [
  ...(selectedTable.value?.columns || []).map(column => ({
    label: `${column.name} (${column.dataType})`,
    value: column.name
  })),
  ...(selectedTable.value?.jsonKeys || []).map(key => ({
    label: `${key.name} (JSON · ${key.dataType})`,
    value: key.name,
    icon: 'i-lucide-braces'
  }))
])

/** Nombre escrito a mano: sin espacios ni caracteres raros, para usarlo como clave. */
function normalizeFieldName(name: unknown) {
  return String(name ?? '').trim().replace(/\s+/g, '_')
}

const formFieldTypes = ['text', 'number', 'email', 'textarea', 'checkbox']

function inferFieldType(fieldName: string, dataType: string): string {
  const normalizedName = fieldName.toLowerCase()
  const normalizedType = dataType.toLowerCase()

  if (normalizedName.includes('email')) return 'email'
  if (['int', 'numeric', 'decimal', 'real', 'double precision'].some(t => normalizedType.includes(t))) {
    return 'number'
  }
  if (normalizedType.includes('bool')) return 'checkbox'
  return 'text'
}

function setTableDataSource(tableName: string) {
  block.value.tableName = tableName

  const table = tables.value.find(item => item.tableName === tableName)

  if (block.value.type === 'form-fields') {
    block.value.apiPut = `/api/db/save-form?table=${encodeURIComponent(tableName)}`

    // Rellenar automáticamente los campos del formulario con las columnas de la tabla seleccionada
    if (table && (!block.value.fields || block.value.fields.length === 0)) {
      block.value.fields = table.columns.map(column => ({
        id: column.name,
        type: inferFieldType(column.name, column.dataType),
        label: column.name,
        required: column.notNull ?? false
      }))
    }
    return
  }

  block.value.availableColumns = (table?.columns || []).map(column => ({
    id: column.name,
    label: column.name,
    visible: true
  }))
}

// ══════════════════════════════════════════════════════════════════════════
// Drag & Drop para reordenar campos (formulario) y columnas (tabla dinámica)
// ══════════════════════════════════════════════════════════════════════════
const draggedList = ref<'fields' | 'columns' | null>(null)
const draggedIndex = ref<number | null>(null)

const itemKeys = new WeakMap<object, string>()
let nextItemKey = 0

function getItemKey(item: object): string {
  let key = itemKeys.get(item)
  if (!key) {
    nextItemKey += 1
    key = `item-${nextItemKey}`
    itemKeys.set(item, key)
  }
  return key
}

function reorder<T>(array: T[], fromIndex: number, toIndex: number): T[] {
  const result = [...array]
  const [removed] = result.splice(fromIndex, 1)
  if (removed !== undefined) {
    result.splice(toIndex, 0, removed)
  }
  return result
}

function onDragStart(listType: 'fields' | 'columns', index: number) {
  draggedList.value = listType
  draggedIndex.value = index
}

function onDragEnd() {
  draggedList.value = null
  draggedIndex.value = null
}

function onDrop(listType: 'fields' | 'columns', targetIndex: number) {
  const fromIndex = draggedIndex.value
  if (draggedList.value !== listType || fromIndex === null || fromIndex === targetIndex) {
    onDragEnd()
    return
  }

  if (listType === 'fields') {
    block.value.fields = reorder(block.value.fields || [], fromIndex, targetIndex)
  } else {
    block.value.availableColumns = reorder(block.value.availableColumns || [], fromIndex, targetIndex)
  }

  onDragEnd()
}

function applySourceField(field: FormField, fieldName: string) {
  const name = normalizeFieldName(fieldName)
  if (!name) return
  const source = sourceFields.value.find(item => item.name === name)

  field.id = name
  field.label = name
  // Un campo escrito a mano (clave JSON nueva) es de texto salvo que el nombre indique otra cosa.
  field.type = inferFieldType(name, source?.dataType ?? 'text')
}

function applySourceColumn(column: AvailableColumn, columnName: string) {
  const name = normalizeFieldName(columnName)
  if (!name) return
  column.id = name
  column.label = name
  // El campo a mostrar era de la tabla relacionada de la columna anterior.
  delete column.fkDisplay
  delete column.fkSeparator
}

// Columnas clave foránea de la tabla dinámica: qué se muestra del registro relacionado.
// Sin nada elegido, la descripción automática; con varios campos, se unen en el orden elegido.
const fkSeparatorOptions = [
  { label: 'Espacio', value: ' ' },
  { label: 'Coma ( , )', value: ', ' },
  { label: 'Guion ( - )', value: ' - ' },
  { label: 'Punto medio ( · )', value: ' · ' },
  { label: 'Barra ( / )', value: ' / ' }
]

/** Tabla relacionada de una columna, si es clave foránea hacia una tabla que se puede leer. */
function referencedTable(column: AvailableColumn) {
  const references = selectedTable.value?.columns.find(item => item.name === column.id)?.references
  const table = references && tables.value.find(item => item.tableName === references.table)
  return table && !table.isProtected ? table : undefined
}

function fkDisplayOptions(column: AvailableColumn) {
  const table = referencedTable(column)
  return [
    { label: 'Valor guardado (sin traducir)', value: FK_DISPLAY_VALUE, icon: 'i-lucide-hash' },
    ...(table?.columns || []).map(item => ({ label: `${table!.tableName}.${item.name} (${item.dataType})`, value: item.name }))
  ]
}

function setFkDisplay(column: AvailableColumn, value: unknown) {
  const previous = fkDisplayFields(column.fkDisplay)
  let fields = fkDisplayFields(value)
  // "Valor guardado" no se combina con campos: el último elegido manda.
  if (fields.includes(FK_DISPLAY_VALUE)) {
    fields = previous.includes(FK_DISPLAY_VALUE) ? fields.filter(field => field !== FK_DISPLAY_VALUE) : [FK_DISPLAY_VALUE]
  }
  fields = fields.slice(0, FK_MAX_DISPLAY_FIELDS)

  if (!fields.length) delete column.fkDisplay
  else column.fkDisplay = fields.length === 1 ? fields[0] : fields

  if (fields.length > 1) column.fkSeparator ??= FK_DEFAULT_SEPARATOR
  else delete column.fkSeparator
}

function setFkSeparator(column: AvailableColumn, value: unknown) {
  column.fkSeparator = String(value ?? '').slice(0, 10)
}

/** Ejemplo de cómo se verá la celda: "campo1, campo2". */
function fkDisplayPreview(column: AvailableColumn) {
  const fields = fkDisplayFields(column.fkDisplay)
  return fields.length > 1 ? fields.join(column.fkSeparator ?? FK_DEFAULT_SEPARATOR) : ''
}

function addField() {
  if (!Array.isArray(block.value.fields)) block.value.fields = []
  block.value.fields.push({
    id: `campo_${Date.now()}`,
    type: 'text',
    label: 'Nuevo Campo',
    required: false
  })
}

// ══════════════════════════════════════════════════════════════════════════
// Botones con acciones (macros) del formulario
// ══════════════════════════════════════════════════════════════════════════
const buttonMenuItems = computed(() => [[
  { label: 'Botón en blanco', icon: 'i-lucide-square-plus', onSelect: () => addButton() },
  ...FORM_BUTTON_TEMPLATES.map(template => ({
    label: `Plantilla: ${template.label}`,
    icon: template.button.icon,
    onSelect: () => addButton(template.button)
  }))
]])

function addButton(template?: Omit<FormButton, 'id'>) {
  if (!Array.isArray(block.value.buttons)) block.value.buttons = []
  block.value.buttons.push({
    id: `btn_${Date.now()}`,
    label: 'Nuevo botón',
    icon: 'i-lucide-external-link',
    action: 'open-page',
    target: '',
    newTab: false,
    ...template
  })
}

function removeButton(index: number) {
  block.value.buttons?.splice(index, 1)
}

function addColumn() {
  if (!Array.isArray(block.value.availableColumns)) block.value.availableColumns = []
  block.value.availableColumns.push({
    id: `col_${Date.now()}`,
    label: 'Nueva Columna',
    visible: true
  })
}
</script>

<template>
  <div class="space-y-4">
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <UFormField label="Título del Bloque">
        <UInput
          v-model="block.title"
          class="w-full"
        />
      </UFormField>
      <UFormField label="Descripción / Subtítulo">
        <UInput
          v-model="block.description"
          class="w-full"
        />
      </UFormField>
    </div>

    <div
      v-if="block.type === 'form-fields'"
      class="space-y-4"
    >
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <UFormField label="ID Formulario Vue">
          <UInput
            v-model="block.formId"
            class="w-full"
          />
        </UFormField>
        <UFormField label="Validación (Zod)">
          <UInput
            v-model="block.schemaType"
            class="w-full"
          />
        </UFormField>
        <UFormField
          label="Origen de datos (tabla PostgreSQL)"
          required
        >
          <USelectMenu
            v-model="block.tableName"
            :items="formTableOptions"
            searchable
            placeholder="Selecciona una tabla..."
            icon="i-lucide-database"
            class="w-full"
            @update:model-value="setTableDataSource"
          />
        </UFormField>
      </div>

      <div class="space-y-2 pt-2">
        <div class="flex justify-between items-center">
          <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Campos del Formulario:</span>
          <UButton
            icon="i-lucide-plus"
            size="xs"
            variant="subtle"
            label="Añadir Campo"
            @click="addField"
          />
        </div>

        <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
          <div
            v-for="(field, index) in block.fields || []"
            :key="getItemKey(field)"
            draggable="true"
            :class="[
              'flex flex-col sm:flex-row gap-2 items-center bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800',
              draggedList === 'fields' && draggedIndex === index ? 'opacity-50 ring-2 ring-primary-500' : ''
            ]"
            @dragstart="onDragStart('fields', index)"
            @dragend="onDragEnd"
            @dragover.prevent
            @drop="onDrop('fields', index)"
          >
            <USelectMenu
              v-model="field.id"
              :items="columnOptions"
              value-key="value"
              label-key="label"
              searchable
              create-item="always"
              placeholder="Selecciona o escribe un campo..."
              size="sm"
              class="w-full sm:w-1/3"
              @update:model-value="(name) => applySourceField(field, name)"
              @create="(name: string) => applySourceField(field, name)"
            />
            <UInput
              v-model="field.label"
              placeholder="Etiqueta"
              size="sm"
              class="w-full sm:w-1/3"
            />
            <USelectMenu
              v-model="field.type"
              :items="formFieldTypes"
              size="sm"
              class="w-full sm:w-1/4"
            />
            <UCheckbox
              v-model="field.required"
              label="Req."
              class="mx-1"
            />
            <UButton
              icon="i-lucide-x"
              color="error"
              variant="ghost"
              size="xs"
              @click="block.fields?.splice(index, 1)"
            />
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="block.type === 'form-fields'"
      class="space-y-2 pt-2"
    >
      <div class="flex justify-between items-center">
        <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Botones con acciones:</span>
        <UDropdownMenu
          :items="buttonMenuItems"
          :content="{ align: 'end' }"
        >
          <UButton
            icon="i-lucide-plus"
            size="xs"
            variant="subtle"
            label="Añadir botón"
            trailing-icon="i-lucide-chevron-down"
          />
        </UDropdownMenu>
      </div>
      <p
        v-if="!block.buttons?.length"
        class="text-xs italic text-gray-400"
      >
        Sin botones. Abren una página o una URL con los datos del registro cargado: {campo} se sustituye por su valor.
      </p>

      <FormButtonEditor
        v-for="(boton, index) in block.buttons || []"
        :key="boton.id"
        :button="boton"
        :field-ids="(block.fields || []).map(field => field.id)"
        @remove="removeButton(index)"
      />
    </div>

    <div
      v-else
      class="space-y-4"
    >
      <UFormField
        label="Origen de datos (tabla o vista PostgreSQL)"
        required
      >
        <USelectMenu
          v-model="block.tableName"
          :items="readTableOptions"
          value-key="value"
          searchable
          placeholder="Selecciona una tabla o vista..."
          icon="i-lucide-database"
          class="w-full"
          @update:model-value="setTableDataSource"
        />
      </UFormField>

      <div class="space-y-2 pt-2">
        <div class="flex justify-between items-center">
          <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Acción al hacer clic en fila:</span>
        </div>
        <UFormField label="Comportamiento">
          <USelectMenu
            v-model="block.onRowClickAction"
            :items="[
              { label: 'Rellenar formulario', value: 'fill-form' },
              { label: 'Abrir página con ID', value: 'open-page' }
            ]"
            value-key="value"
            label-key="label"
            class="w-full"
          />
        </UFormField>
        <UFormField
          v-if="block.onRowClickAction === 'open-page'"
          label="Página destino (slug)"
          description="Ej: clientes/informe"
        >
          <UInput
            v-model="block.targetPage"
            placeholder="clientes/informe"
            class="w-full"
          />
        </UFormField>
        <UFormField
          v-if="block.onRowClickAction === 'open-page'"
          label="Parámetro ID"
          description="Nombre del parámetro en la URL"
        >
          <UInput
            v-model="block.targetParam"
            placeholder="id"
            class="w-full"
          />
        </UFormField>

        <!-- Campos para filtrado por query param -->
        <UFormField label="Filtrar por query param">
          <USwitch
            v-model="block.filterByQueryParam"
            aria-label="Filtrar tabla por query param"
          />
        </UFormField>

        <UFormField
          v-if="block.filterByQueryParam"
          label="Campo query param"
          description="Ej: id_cliente, id_contrato, id_mov"
        >
          <UInput
            v-model="block.queryParamField"
            placeholder="id_cliente"
            class="w-full"
          />
        </UFormField>

        <UFormField
          v-if="block.filterByQueryParam"
          label="Fuente del parámetro"
          description="Nombre que recibe la página destino"
        >
          <UInput
            v-model="block.queryParamSource"
            placeholder="id_contrato"
            class="w-full"
          />
        </UFormField>
      </div>

      <div class="space-y-2">
        <div class="flex justify-between items-center">
          <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Columnas de la tabla:</span>
          <UButton
            icon="i-lucide-plus"
            size="xs"
            variant="subtle"
            label="Añadir columna"
            @click="addColumn"
          />
        </div>

        <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
          <div
            v-for="(column, index) in block.availableColumns || []"
            :key="getItemKey(column)"
            draggable="true"
            :class="[
              'flex flex-wrap gap-2 items-center bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800',
              draggedList === 'columns' && draggedIndex === index ? 'opacity-50 ring-2 ring-primary-500' : ''
            ]"
            @dragstart="onDragStart('columns', index)"
            @dragend="onDragEnd"
            @dragover.prevent
            @drop="onDrop('columns', index)"
          >
            <USelectMenu
              v-model="column.id"
              :items="columnOptions"
              value-key="value"
              label-key="label"
              searchable
              create-item="always"
              placeholder="Selecciona o escribe una columna..."
              size="sm"
              class="min-w-48 flex-1"
              @update:model-value="(name) => applySourceColumn(column, name)"
              @create="(name: string) => applySourceColumn(column, name)"
            />
            <UInput
              v-model="column.label"
              placeholder="Etiqueta"
              size="sm"
              class="min-w-32 flex-1"
            />
            <USelectMenu
              v-if="referencedTable(column)"
              :model-value="fkDisplayFields(column.fkDisplay)"
              :items="fkDisplayOptions(column)"
              value-key="value"
              label-key="label"
              multiple
              searchable
              size="sm"
              icon="i-lucide-link"
              placeholder="Descripción automática"
              :title="`Qué mostrar de ${referencedTable(column)?.tableName} (varios campos se unen en el orden elegido)`"
              class="min-w-48 flex-1"
              @update:model-value="(value) => setFkDisplay(column, value)"
            />
            <USelectMenu
              v-if="referencedTable(column) && fkDisplayFields(column.fkDisplay).length > 1"
              :model-value="column.fkSeparator ?? FK_DEFAULT_SEPARATOR"
              :items="fkSeparatorOptions"
              value-key="value"
              label-key="label"
              create-item="always"
              size="sm"
              icon="i-lucide-separator-vertical"
              placeholder="Separador"
              :title="`Separador. Ejemplo: ${fkDisplayPreview(column)}`"
              class="w-40"
              @update:model-value="(value) => setFkSeparator(column, value)"
              @create="(value: string) => setFkSeparator(column, value)"
            />
            <UCheckbox
              v-model="column.visible"
              label="Visible"
            />
            <UButton
              icon="i-lucide-x"
              color="error"
              variant="ghost"
              size="xs"
              @click="block.availableColumns?.splice(index, 1)"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
