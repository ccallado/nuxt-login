<script setup lang="ts">
interface DatabaseColumn {
  name: string
  dataType: string
}

interface DatabaseTable {
  tableName: string
  columns: DatabaseColumn[]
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
  availableColumns?: AvailableColumn[]
}

const props = defineProps<{
  block: DataBlock
  tables: DatabaseTable[]
}>()

const block = toRef(props, 'block')

const databaseTableOptions = computed(() => props.tables.map(table => table.tableName))

const columnOptions = computed(() => {
  const table = props.tables.find(item => item.tableName === block.value.tableName)
  return (table?.columns || []).map(column => ({
    label: `${column.name} (${column.dataType})`,
    value: column.name
  }))
})

const formFieldTypes = ['text', 'number', 'email', 'textarea', 'checkbox']

function setTableDataSource(tableName: string) {
  block.value.tableName = tableName

  if (block.value.type === 'form-fields') {
    block.value.apiPut = `/api/db/save-form?table=${encodeURIComponent(tableName)}`
    return
  }

  const table = props.tables.find(item => item.tableName === tableName)
  block.value.availableColumns = (table?.columns || []).map(column => ({
    id: column.name,
    label: column.name,
    visible: true
  }))
}

function applySourceField(field: FormField, fieldName: string) {
  const column = columnOptions.value.find(item => item.value === fieldName)
  if (!column) return

  field.id = fieldName
  field.label = fieldName
  if (fieldName.toLowerCase().includes('email')) field.type = 'email'
  else if (['integer', 'bigint', 'smallint', 'numeric', 'decimal', 'real', 'double precision'].some(type => column.label.toLowerCase().includes(`(${type})`))) field.type = 'number'
  else if (column.label.toLowerCase().includes('bool')) field.type = 'checkbox'
  else field.type = 'text'
}

function applySourceColumn(column: AvailableColumn, columnName: string) {
  if (!columnName) return
  column.id = columnName
  column.label = columnName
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
            :items="databaseTableOptions"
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
            :key="index"
            class="flex flex-col sm:flex-row gap-2 items-center bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800"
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
      v-else
      class="space-y-4"
    >
      <UFormField
        label="Origen de datos (tabla PostgreSQL)"
        required
      >
        <USelectMenu
          v-model="block.tableName"
          :items="databaseTableOptions"
          searchable
          placeholder="Selecciona una tabla..."
          icon="i-lucide-database"
          class="w-full"
          @update:model-value="setTableDataSource"
        />
      </UFormField>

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
            :key="index"
            class="flex flex-wrap gap-2 items-center bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800"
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
            />
            <UInput
              v-model="column.label"
              placeholder="Etiqueta"
              size="sm"
              class="min-w-32 flex-1"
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
