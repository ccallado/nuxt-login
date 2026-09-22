<!-- app/pages/admin/db-generator.vue -->
<script setup lang="ts">
import { ref, reactive, computed } from 'vue'
import type { NuxtError } from '#app'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['*'],
  autvar: {}
})

type ColumnType = 'text' | 'integer' | 'boolean' | 'timestamp'

interface ColumnDraft {
  name: string
  type: ColumnType
  notNull: boolean
}

interface TableColumnInfo {
  name: string
  dataType: string
  notNull: boolean
  hasDefault: boolean
  isPrimaryKey: boolean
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
  columns: [{ name: 'id', type: 'integer' as ColumnType, notNull: true }] as ColumnDraft[]
})

// Columnas que existían al entrar en modo edición y que el usuario decide eliminar
const columnsToDrop = ref<string[]>([])
// Snapshot de columnas originales al entrar en modo edición (para saber cuáles son nuevas)
const originalColumnNames = ref<string[]>([])

const filteredTables = computed(() => {
  if (!tablesData.value) return []
  const query = searchQuery.value.toLowerCase().trim()
  if (!query) return tablesData.value
  return tablesData.value.filter(t => t.tableName.toLowerCase().includes(query))
})

const addColumn = () => {
  tableForm.columns.push({ name: '', type: 'text', notNull: false })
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
  tableForm.columns = [{ name: 'id', type: 'integer', notNull: true }]
}

// Carga una tabla existente en el panel derecho para poder añadir/quitar columnas
const selectTableForEdit = (table: TableInfo) => {
  isEditing.value = true
  columnsToDrop.value = []
  tableForm.tableName = table.tableName
  tableForm.columns = table.columns.map(c => ({
    name: c.name,
    type: (['text', 'integer', 'boolean', 'timestamp'].includes(c.dataType) ? c.dataType : 'text') as ColumnType,
    notNull: c.notNull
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
      const addColumns = tableForm.columns.filter(c => c.name && !originalColumnNames.value.includes(c.name))
      await $fetch('/api/db/tables', {
        method: 'PUT',
        body: {
          tableName: tableForm.tableName,
          addColumns,
          dropColumns: columnsToDrop.value
        }
      })
      toast.add({ title: 'Tabla actualizada', description: `"${tableForm.tableName}" se modificó con éxito.`, color: 'success', icon: 'i-heroicons-check' })
    } else {
      await $fetch('/api/db/tables', {
        method: 'POST',
        body: {
          tableName: tableForm.tableName.toLowerCase().trim(),
          columns: tableForm.columns
        }
      })
      toast.add({ title: 'Tabla creada', description: `"${tableForm.tableName}" se creó con éxito en PostgreSQL.`, color: 'success', icon: 'i-heroicons-check' })
    }
    initNewTableForm()
    await refresh()
  } catch (error) {
    const err = error as NuxtError<{ message?: string }>
    toast.add({ title: 'Error', description: err.data?.message || 'Error desconocido', color: 'error', icon: 'i-heroicons-x-mark' })
  } finally {
    isSubmitting.value = false
  }
}

const deleteTable = async (tableName: string) => {
  if (!confirm(`¿Eliminar la tabla "${tableName}"? Esta acción destruirá todos sus datos de forma permanente.`)) return

  try {
    await $fetch(`/api/db/tables?table=${tableName}`, { method: 'DELETE' })
    toast.add({ title: 'Tabla eliminada', description: `"${tableName}" se eliminó de PostgreSQL.`, color: 'success', icon: 'i-heroicons-trash' })
    if (tableForm.tableName === tableName) initNewTableForm()
    await refresh()
  } catch (error) {
    const err = error as NuxtError<{ message?: string }>
    toast.add({ title: 'Error', description: err.data?.message || 'No se pudo eliminar la tabla.', color: 'error' })
  }
}
</script>

<template>
  <NuxtLayout name="dashboard-layout">
    <UDashboardPanel
      grow
      class="flex flex-col min-w-0 w-full h-full"
    >
      <UDashboardNavbar title="Generador de Tablas">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
      <div class="p-6 space-y-6 flex-1 min-h-0">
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
                icon="i-heroicons-magnifying-glass"
                placeholder="Buscar tabla (ej: propiedades)..."
                class="w-full sm:max-w-xs"
              />
              <UButton
                color="primary"
                icon="i-heroicons-plus"
                label="Nueva Tabla"
                @click="initNewTableForm"
              />
            </div>

            <div
              v-if="status === 'pending'"
              class="p-10 text-center text-gray-400 border border-dashed border-gray-200 dark:border-gray-800 rounded-xl"
            >
              <UIcon
                name="i-heroicons-arrow-path"
                class="animate-spin w-6 h-6 mx-auto mb-2 text-primary"
              />
              <p class="text-xs">
                Sincronizando diccionario de tablas con Postgres...
              </p>
            </div>

            <!-- Contenedor con scroll asignado expresamente para la tabla física -->
            <div v-else class="flex-1 overflow-y-auto min-h-0 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900">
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
                      icon="i-heroicons-pencil-square"
                      size="sm"
                      :disabled="row.original.isProtected"
                      @click="selectTableForEdit(row.original)"
                    />
                    <UButton
                      color="error"
                      variant="ghost"
                      icon="i-heroicons-trash"
                      size="sm"
                      :disabled="row.original.isProtected"
                      @click="deleteTable(row.original.tableName)"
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
                  :name="isEditing ? 'i-heroicons-pencil' : 'i-heroicons-plus-circle'"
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
                  icon="i-heroicons-circle-stack"
                  :disabled="isEditing"
                  class="w-full"
                />
              </UFormField>

              <div class="flex-1 min-h-0 flex flex-col gap-2">
                <div class="shrink-0 flex justify-between items-center">
                  <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Columnas:</span>
                  <UButton
                    icon="i-heroicons-plus"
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
                        { label: 'Timestamp', value: 'timestamp' }
                      ]"
                      size="sm"
                      class="w-32"
                      :disabled="index === 0"
                    />

                    <UCheckbox
                      v-if="index !== 0"
                      v-model="col.notNull"
                      label="Not Null"
                    />

                    <UButton
                      v-if="index !== 0"
                      color="error"
                      variant="ghost"
                      icon="i-heroicons-x-mark"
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
                  icon="i-heroicons-check"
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
  </NuxtLayout>
</template>
