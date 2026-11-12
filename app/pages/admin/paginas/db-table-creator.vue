<!-- app/pages/admin/paginas/db-table-creator.vue -->
<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue'
import type { NuxtError } from '#app'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['01'],
  autvar: {}
})

type ColumnType = 'text' | 'integer' | 'boolean' | 'timestamp' | 'foreignkey'

interface ColumnDraft {
  name: string
  type: ColumnType
  notNull: boolean
  references: { table: string, column: string }
  displayField?: string
}

interface TableColumnInfo {
  name: string
  dataType: string
  type?: string
  notNull: boolean
  hasDefault: boolean
  isPrimaryKey: boolean
  references?: { table: string, column: string }
  displayField?: string
}

interface TableInfo {
  tableName: string
  isProtected: boolean
  columns: TableColumnInfo[]
}

const toast = useToast()
const route = useRoute()
const router = useRouter()

const tableNameParam = ref(route.query.table as string || '')

const isEditing = computed(() => !!tableNameParam.value)

const isSubmitting = ref(false)

const tableForm = reactive({
  tableName: tableNameParam.value,
  columns: [{ name: 'id', type: 'integer' as ColumnType, notNull: true, references: { table: '', column: '' } }] as ColumnDraft[]
})

const columnsToDrop = ref<string[]>([])
const originalColumnNames = ref<string[]>([])

const ensureColumnReferences = (column: ColumnDraft): ColumnDraft => ({
  ...column,
  references: column.references || { table: '', column: '' },
  displayField: column.displayField || ''
})

watch(() => tableForm.columns, (columns) => {
  columns.forEach((col) => {
    if (!col.references) {
      col.references = { table: '', column: '' }
    }
  })
}, { deep: true, immediate: true })

const { data: tablesData, refresh } = await useFetch<TableInfo[]>('/api/db/tables')

const refTableOptions = computed(() => {
  if (!tablesData.value) return []
  return tablesData.value
    .filter(t => t.tableName !== tableForm.tableName && !t.isProtected)
    .map(t => ({ label: t.tableName, value: t.tableName }))
})

const getRefColumnOptions = (tableName: string) => {
  if (!tableName || !tablesData.value) return []
  const refTable = tablesData.value.find(t => t.tableName === tableName)
  if (!refTable) return []
  return refTable.columns.map(c => ({ label: c.name, value: c.name }))
}

const addColumn = () => {
  tableForm.columns.push(ensureColumnReferences({
    name: '',
    type: 'text',
    notNull: false,
    references: { table: '', column: '' }
  }))
}

const removeColumn = (index: number) => {
  const col = tableForm.columns[index]
  if (isEditing.value && col?.name && originalColumnNames.value.includes(col.name)) {
    columnsToDrop.value.push(col.name)
  }
  tableForm.columns.splice(index, 1)
}

const initNewTableForm = () => {
  router.push('/admin/paginas/db-table-creator')
  isSubmitting.value = false
  columnsToDrop.value = []
  originalColumnNames.value = []
  tableForm.tableName = ''
  tableForm.columns = [ensureColumnReferences({
    name: 'id',
    type: 'integer',
    notNull: true,
    references: { table: '', column: '' }
  })]
}

const loadTableForEdit = async () => {
  if (!tableNameParam.value) return
  try {
    // La API GET /api/db/tables devuelve un ARRAY de todas las tablas
    const response = await $fetch<TableInfo[]>('/api/db/tables')
    if (!response || !Array.isArray(response)) {
      throw new Error('Respuesta inválida del servidor')
    }

    // Buscar la tabla específica en el array
    const table = response.find(t => t.tableName === tableNameParam.value)
    if (!table) {
      throw new Error(`Tabla '${tableNameParam.value}' no encontrada`)
    }

    tableForm.tableName = table.tableName

    // Mapear columnas de forma segura
    const mappedColumns: ColumnDraft[] = table.columns.map(col => {
      // Priorizar el campo 'type' del backend (que ya setea 'foreignkey' cuando hay FK)
      let type: ColumnType = (col.type === 'foreignkey') ? 'foreignkey' : 'text'
      if (type !== 'foreignkey') {
        if (['integer', 'int', 'bigint', 'smallint'].includes(col.dataType.toLowerCase())) {
          type = 'integer'
        } else if (['boolean', 'bool'].includes(col.dataType.toLowerCase())) {
          type = 'boolean'
        } else if (['timestamp', 'timestamptz', 'date', 'time'].includes(col.dataType.toLowerCase())) {
          type = 'timestamp'
        }
      }

      return ensureColumnReferences({
        name: col.name,
        type: type,
        notNull: col.notNull,
        references: col.references ? { table: col.references.table, column: col.references.column } : { table: '', column: '' },
        displayField: col.displayField || ''
      })
    })

    // Aseguramos que tengamos columnas (si la tabla está vacía, empezamos con id)
    tableForm.columns = mappedColumns.length > 0 ? mappedColumns : [{ name: 'id', type: 'integer', notNull: true, references: { table: '', column: '' } }]
    originalColumnNames.value = tableForm.columns.map(c => c.name)
    columnsToDrop.value = [] // Reiniciar columnas a eliminar
  } catch (error) {
    const err = error as NuxtError<{ message?: string }>
    const message = err.data?.message || (error instanceof Error ? error.message : '') || 'Error al cargar la tabla'
    toast.add({ title: 'Error', description: message, color: 'error', icon: 'i-lucide-x' })
  }
}

onMounted(() => {
  if (isEditing.value) {
    loadTableForEdit()
  }
})

const saveTable = async () => {
  if (!tableForm.tableName) {
    toast.add({ title: 'Error', description: 'El nombre de la tabla es obligatorio.', color: 'error' })
    return
  }

  isSubmitting.value = true
  try {
    if (isEditing.value) {
      const rawAddColumns = tableForm.columns.filter(c => c.name && !originalColumnNames.value.includes(c.name))
      const addColumns = rawAddColumns.map(c => {
        const isFK = c.type === 'foreignkey'
        return {
          name: c.name,
          type: c.type,
          notNull: c.notNull,
          displayField: c.displayField || '',
          references: isFK ? {
            table: c.references?.table || '',
            column: c.references?.column || 'id' 
          } : undefined
        }
      })
      await $fetch('/api/db/tables', {
        method: 'PUT',
        body: {
          tableName: tableForm.tableName,
          addColumns,
          dropColumns: columnsToDrop.value
        }
      })
      toast.add({ title: 'Tabla actualizada', description: `"${tableForm.tableName}" se modificó con éxito.`, color: 'success', icon: 'i-lucide-check' })
    } else {
      const columns = tableForm.columns.map(c => ({
        name: c.name,
        type: c.type,
        notNull: c.notNull,
        displayField: c.displayField || '',
        references: c.type === 'foreignkey' ? {
          table: c.references?.table || '',
          column: c.references?.column || 'id'
        } : undefined
      }))
      await $fetch('/api/db/tables', {
        method: 'POST',
        body: {
          tableName: tableForm.tableName.toLowerCase().trim(),
          columns
        }
      })
      toast.add({ title: 'Tabla creada', description: `"${tableForm.tableName}" se creó con éxito en PostgreSQL.`, color: 'success', icon: 'i-lucide-check' })
    }
    router.push('/admin/paginas/db-tables-list')
  } catch (error) {
    const err = error as NuxtError<{ message?: string }>
    toast.add({ title: 'Error', description: err.data?.message || 'Error desconocido', color: 'error', icon: 'i-lucide-x' })
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <UDashboardPanel
    id="db-table-creator"
    :ui="{ body: 'lg:py-4' }"
  >
    <!-- <template #header>
      <UDashboardNavbar :title="isEditing ? `Editar: ${tableForm.tableName}` : 'Creación de Tabla'">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
      <UDashboardToolbar class="overflow-visible">
        <SubMenuDinamico />
      </UDashboardToolbar>
    </template> -->

    <template #body>
      <div class="flex flex-col gap-4 sm:gap-6 lg:gap-2 w-full lg:max-w-7xl mx-auto">
        <div>
          <h1 class="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <UIcon
              :name="isEditing ? 'i-lucide-pencil' : 'i-lucide-circle-plus'"
              class="text-primary-500"
            />
            {{ isEditing ? `Editar Tabla: ${tableForm.tableName}` : 'Creación de Tabla (PostgreSQL)' }}
          </h1>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            {{ isEditing ? 'Modifica las columnas de esta tabla física existente.' : 'Define el esquema de una nueva tabla física en tu base de datos PostgreSQL.' }}
          </p>
        </div>

        <div class="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl p-6">
          <UFormField
            label="Nombre de la Tabla"
            required
          >
            <UInput
              v-model="tableForm.tableName"
              placeholder="ej. productos"
              icon="i-lucide-database"
              :disabled="isEditing"
              class="w-full"
            />
          </UFormField>

          <div class="mt-6 flex-1 min-h-0 flex flex-col gap-2">
            <div class="shrink-0 flex justify-between items-center">
              <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Columnas:</span>
              <UButton
                icon="i-lucide-plus"
                size="xs"
                variant="subtle"
                label="Añadir Columna"
                @click="addColumn"
              />
            </div>

            <div class="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
              <div
                v-for="(col, index) in tableForm.columns"
                :key="index"
                class="flex flex-wrap gap-2 items-center bg-gray-50 dark:bg-gray-800/40 p-2 rounded-lg border border-gray-200 dark:border-gray-700"
              >
                <UInput
                  v-model="col.name"
                  placeholder="Nombre columna"
                  size="sm"
                  class="flex-1"
                  :disabled="index === 0"
                />

                <USelect
                  v-model="col.type"
                  :items="[
                    { label: 'Texto', value: 'text' },
                    { label: 'Entero', value: 'integer' },
                    { label: 'Booleano', value: 'boolean' },
                    { label: 'Timestamp', value: 'timestamp' },
                    { label: 'Clave Foránea', value: 'foreignkey' }
                  ]"
                  size="sm"
                  class="w-32"
                  :disabled="index === 0"
                />

                <template v-if="col.type === 'foreignkey'">
                  <USelect
                    v-model="col.references.table"
                    :items="refTableOptions"
                    size="sm"
                    class="w-32"
                    placeholder="Tabla FK"
                    :disabled="index === 0"
                  />
                  <USelect
                    v-model="col.displayField"
                    :items="getRefColumnOptions(col.references.table || '')"
                    size="sm"
                    class="w-32"
                    placeholder="Campo a mostrar"
                    :disabled="index === 0 || !col.references.table"
                  />
                  <span class="text-xs text-gray-500 dark:text-gray-400 w-28">
                    (FK → {{ col.displayField || '?' }})
                  </span>
                </template>

                <UCheckbox
                  v-if="index !== 0"
                  v-model="col.notNull"
                  label="Not Null"
                />

                <UButton
                  v-if="index !== 0"
                  color="error"
                  variant="ghost"
                  icon="i-lucide-x"
                  size="xs"
                  @click="removeColumn(index)"
                />
              </div>
            </div>
          </div>

          <div class="shrink-0 flex gap-2 sticky bottom-0 bg-white dark:bg-gray-900 pt-3 border-t border-gray-100 dark:border-gray-700 mt-6">
            <UButton
              block
              color="primary"
              :loading="isSubmitting"
              :label="isEditing ? 'Guardar Cambios' : ' Crear Tabla'"
              icon="i-lucide-check"
              @click="saveTable"
            />
            <UButton
              color="neutral"
              variant="ghost"
              label="Volver al Listado"
              @click="router.push('/admin/paginas/db-tables-list')"
            />
          </div>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
