<!-- app/pages/admin/paginas/db-generator.vue -->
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
const searchQuery = ref('')
const isEditing = ref(false)
const isSubmitting = ref(false)
const deleteModalOpen = ref(false)
const tablePendingDelete = ref<string | null>(null)
const isDeletingTable = ref(false)

watch(deleteModalOpen, (isOpen) => {
  if (!isOpen && !isDeletingTable.value) {
    tablePendingDelete.value = null
  }
})

// 1. Cargar el listado real de tablas físicas desde PostgreSQL
const { data: tablesData, refresh, status } = await useFetch<TableInfo[]>('/api/db/tables')

const columns = [
  { accessorKey: 'tableName', header: 'Tabla' },
  { accessorKey: 'columns', header: 'Columnas' },
  { accessorKey: 'actions', header: 'Acciones', class: 'text-right' }
]

// Formulario único: sirve tanto para crear una tabla nueva como para editar la seleccionada
const tableForm = reactive({
  tableName: '',
  columns: [{ name: 'id', type: 'integer' as ColumnType, notNull: true, references: { table: '', column: '' } }] as ColumnDraft[]
})

// Columnas que existían al entrar en modo edición y que el usuario decide eliminar
const columnsToDrop = ref<string[]>([])
// Snapshot de columnas originales al entrar en modo edición (para saber cuáles son nuevas)
const originalColumnNames = ref<string[]>([])

// Asegura que una columna tenga references siempre como objeto con table y column, y displayField
const ensureColumnReferences = (column: ColumnDraft): ColumnDraft => ({
  ...column,
  references: column.references || { table: '', column: '' },
  displayField: column.displayField || ''
})

// Watcher para normalizar references en todas las columnas cuando cambian
watch(() => tableForm.columns, (columns) => {
  columns.forEach((col) => {
    if (!col.references) {
      col.references = { table: '', column: '' }
    }
  })
}, { deep: true, immediate: true })

const filteredTables = computed(() => {
  if (!tablesData.value) return []
  const query = searchQuery.value.toLowerCase().trim()
  if (!query) return tablesData.value
  return tablesData.value.filter(t => t.tableName.toLowerCase().includes(query))
})

// Tablas disponibles para foreign keys (excluye la tabla que estamos editando)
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
  // Si estamos editando y la columna ya existía físicamente en la tabla, la marcamos para DROP
  if (isEditing.value && col?.name && originalColumnNames.value.includes(col.name)) {
    columnsToDrop.value.push(col.name)
  }
  tableForm.columns.splice(index, 1)
}

const initNewTableForm = () => {
  isEditing.value = false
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

// Carga una tabla existente en el panel derecho para poder añadir/quitar columnas
const selectTableForEdit = (table: TableInfo) => {
  isEditing.value = true
  columnsToDrop.value = []
  tableForm.tableName = table.tableName
  tableForm.columns = table.columns.map(c => ensureColumnReferences({
    name: c.name,
    type: (c.type || (['text', 'integer', 'boolean', 'timestamp'].includes(c.dataType) ? c.dataType : 'text')) as ColumnType,
    notNull: c.notNull,
    references: c.references || { table: '', column: '' },
    displayField: c.displayField || ''
  }))
  originalColumnNames.value = tableForm.columns.map(c => c.name)
}

const saveTable = async () => {
  if (!tableForm.tableName) {
    toast.add({ title: 'Error', description: 'El nombre de la tabla es obligatorio.', color: 'error' })
    return
  }

  isSubmitting.value = true
  try {
    if (isEditing.value) {
      const rawAddColumns = tableForm.columns.filter(c => c.name && !originalColumnNames.value.includes(c.name))
      const addColumns = rawAddColumns.map((c) => {
        const isFK = c.type === 'foreignkey'
        return {
          name: c.name,
          type: c.type,
          notNull: c.notNull,
          displayField: c.displayField || '',
          references: isFK
            ? {
                table: c.references?.table || '',
                column: c.references?.column || 'id'
              }
            : undefined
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
        references: c.type === 'foreignkey'
          ? {
              table: c.references?.table || '',
              column: c.references?.column || 'id'
            }
          : undefined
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
    initNewTableForm()
    await refresh()
  } catch (error) {
    const err = error as NuxtError<{ message?: string }>
    toast.add({ title: 'Error', description: err.data?.message || 'Error desconocido', color: 'error', icon: 'i-lucide-x' })
  } finally {
    isSubmitting.value = false
  }
}

const requestDeleteTable = (tableName: string) => {
  if (isDeletingTable.value) return
  tablePendingDelete.value = tableName
  deleteModalOpen.value = true
}

const deleteTable = async () => {
  const tableName = tablePendingDelete.value
  if (!tableName) return

  isDeletingTable.value = true
  try {
    const result = await $fetch<{ removedFiles: string[] }>(`/api/db/tables?table=${tableName}`, { method: 'DELETE' })
    toast.add({
      title: 'Tabla eliminada',
      description: result.removedFiles.length
        ? `"${tableName}" se eliminó de PostgreSQL y se limpiaron sus archivos de esquema y validación.`
        : `"${tableName}" se eliminó de PostgreSQL.`,
      color: 'success',
      icon: 'i-lucide-trash'
    })
    if (tableForm.tableName === tableName) initNewTableForm()
    await refresh()
    deleteModalOpen.value = false
    tablePendingDelete.value = null
  } catch (error) {
    const err = error as NuxtError<{ message?: string }>
    toast.add({ title: 'Error', description: err.data?.message || 'No se pudo eliminar la tabla.', color: 'error' })
  } finally {
    isDeletingTable.value = false
  }
}
</script>

<template>
  <div class="space-y-2">
    <!-- <NuxtLayout name="dashboard-layout"> -->
    <UDashboardPanel
      grow
      class="flex flex-col min-w-0 w-full h-full"
    >
      <!-- <UDashboardNavbar title="Generador de Tablas">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar> -->
      <div class="p-6 space-y-2">
        <!-- <div class="p-6 space-y-6 flex-1 min-h-0"> -->
        <div>
          <h1 class="text-2xl font-bold text-gray-900 dark:text-white">
            Generador Visual de Tablas (PostgreSQL)
          </h1>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Lista, crea y edita en caliente las tablas físicas existentes en tu base de datos PostgreSQL.
          </p>
        </div>

        <!-- SOLUCIÓN 1: Restringir la altura máxima del Grid en pantallas grandes -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:h-[calc(100vh-14rem)]">
          <!-- COLUMNA 1 Y 2: LISTADO DE TABLAS REALES -->
          <!-- SOLUCIÓN 2: Añadido flex flex-col e h-full con overflow para aislar el scroll de la tabla -->
          <div class="lg:col-span-2 flex flex-col h-full min-h-0 space-y-4">
            <div class="flex items-center justify-between shrink-0">
              <UInput
                v-model="searchQuery"
                icon="i-lucide-search"
                placeholder="Buscar tabla (ej: propiedades)..."
                class="w-full sm:max-w-xs"
              />
              <UButton
                color="primary"
                icon="i-lucide-plus"
                label="Nueva Tabla"
                @click="initNewTableForm"
              />
            </div>

            <div
              v-if="status === 'pending'"
              class="p-10 text-center text-gray-400 border border-dashed border-gray-200 dark:border-gray-800 rounded-xl"
            >
              <UIcon
                name="i-lucide-loader-circle"
                class="animate-spin w-6 h-6 mx-auto mb-2 text-primary"
              />
              <p class="text-xs">
                Sincronizando diccionario de tablas con Postgres...
              </p>
            </div>

            <!-- Contenedor con scroll asignado expresamente para la tabla física -->
            <div
              v-else
              class="flex-1 overflow-y-auto min-h-0 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900"
            >
              <UTable
                :data="filteredTables"
                :columns="columns"
                class="w-full"
              >
                <template #tableName-cell="{ row }">
                  <div class="flex items-center gap-2">
                    <span class="font-mono font-bold text-primary-600 dark:text-primary-400">{{ row.original.tableName }}</span>
                    <UBadge
                      v-if="row.original.isProtected"
                      color="neutral"
                      variant="subtle"
                      size="xs"
                      label="Sistema"
                    />
                  </div>
                </template>

                <template #columns-cell="{ row }">
                  <div class="flex flex-wrap gap-1">
                    <span
                      v-for="c in row.original.columns"
                      :key="c.name"
                      class="px-1.5 py-0.5 font-mono text-[10px] rounded bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400"
                      :title="c.dataType"
                    >
                      {{ c.name }}{{ c.isPrimaryKey ? ' 🔑' : '' }}
                    </span>
                  </div>
                </template>

                <template #actions-cell="{ row }">
                  <div class="flex justify-end gap-1">
                    <UButton
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-square-pen"
                      size="sm"
                      :disabled="row.original.isProtected"
                      @click="selectTableForEdit(row.original)"
                    />
                    <UButton
                      color="error"
                      variant="ghost"
                      icon="i-lucide-trash"
                      size="sm"
                      :loading="isDeletingTable && tablePendingDelete === row.original.tableName"
                      :disabled="row.original.isProtected || isDeletingTable"
                      @click="requestDeleteTable(row.original.tableName)"
                    />
                  </div>
                </template>
              </UTable>
            </div>
          </div>

          <!-- COLUMNA 3: PANEL DE CREACIÓN / EDICIÓN -->
          <!-- SOLUCIÓN 3: El contenedor padre directo utiliza h-full y min-h-0 para activar el overflow interior -->
          <div class="lg:col-span-1 h-full min-h-0">
            <div class="p-5 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl flex flex-col gap-5 overflow-y-auto h-full">
              <h3 class="shrink-0 font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <UIcon
                  :name="isEditing ? 'i-lucide-pencil' : 'i-lucide-circle-plus'"
                  class="text-primary"
                />
                {{ isEditing ? `Editar: ${tableForm.tableName}` : 'Crear Nueva Tabla' }}
              </h3>

              <UFormField
                class="shrink-0"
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

              <div class="flex-1 min-h-0 flex flex-col gap-2">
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

              <div class="shrink-0 flex gap-2 sticky bottom-0 bg-white dark:bg-gray-900 pt-3 border-t border-gray-100 dark:border-gray-700">
                <UButton
                  block
                  color="primary"
                  :loading="isSubmitting"
                  :label="isEditing ? 'Guardar Cambios' : 'Crear Tabla'"
                  icon="i-lucide-check"
                  @click="saveTable"
                />
                <UButton
                  v-if="isEditing"
                  color="neutral"
                  variant="ghost"
                  label="Cancelar"
                  @click="initNewTableForm"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </UDashboardPanel>
    <!-- </NuxtLayout> -->

    <UModal
      v-model:open="deleteModalOpen"
      title="Eliminar tabla"
      description="Esta acción eliminará la tabla y todos sus datos de forma permanente."
    >
      <template #body>
        <p class="text-sm text-gray-600 dark:text-gray-300">
          ¿Seguro que quieres eliminar la tabla
          <strong class="font-semibold text-gray-900 dark:text-white">
            {{ tablePendingDelete }}
          </strong>?
        </p>
        <UAlert
          class="mt-4"
          color="error"
          variant="soft"
          icon="i-lucide-triangle-alert"
          title="Esta acción no se puede deshacer."
        />
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="outline"
            label="Cancelar"
            :disabled="isDeletingTable"
            @click="deleteModalOpen = false"
          />
          <UButton
            color="error"
            icon="i-lucide-trash"
            label="Eliminar tabla"
            :loading="isDeletingTable"
            :disabled="!tablePendingDelete"
            @click="deleteTable"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
