<!-- app/pages/admin/paginas/db-tables-list.vue -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { NuxtError } from '#app'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['01'],
  autvar: {}
})

type TableColumnInfo = {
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
const canCreateTables = import.meta.dev
const deleteModalOpen = ref(false)
const tablePendingDelete = ref<string | null>(null)
const isDeletingTable = ref(false)

watch(deleteModalOpen, (isOpen) => {
  if (!isOpen && !isDeletingTable.value) {
    tablePendingDelete.value = null
  }
})

const { data: tablesData, refresh, status } = await useFetch<TableInfo[]>('/api/db/tables')

const columns = [
  { accessorKey: 'tableName', header: 'Tabla' },
  { accessorKey: 'columns', header: 'Columnas' },
  { accessorKey: 'actions', header: 'Acciones', class: 'text-right' }
]

const filteredTables = computed(() => {
  if (!tablesData.value) return []
  const query = searchQuery.value.toLowerCase().trim()
  if (!query) return tablesData.value.filter(t => !t.isProtected)
  return tablesData.value.filter(t => !t.isProtected && t.tableName.toLowerCase().includes(query))
})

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
    await refresh()
    deleteModalOpen.value = false
    tablePendingDelete.value = null
  } catch (error) {
    const err = error as NuxtError<{ message?: string }>
    toast.add({ title: 'Error', description: err.data?.message || 'Error al eliminar', color: 'error', icon: 'i-lucide-x' })
  } finally {
    isDeletingTable.value = false
  }
}
</script>

<template>
  <UDashboardPanel
    id="db-tables-list"
    :ui="{ body: 'lg:py-4' }"
  >
    <!-- <template #header>
      <UDashboardNavbar title="Listado de Tablas">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
      <UDashboardToolbar class="overflow-visible">
        <SubMenuDinamico />
      </UDashboardToolbar>
    </template> -->

    <template #body>
      <div class="flex w-full flex-col gap-4 sm:gap-6 lg:gap-2">
        <div class="flex justify-between items-center border-b border-gray-200 dark:border-gray-800 pb-4">
          <div>
            <h1 class="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <UIcon
                name="i-lucide-table-2"
                class="text-primary-500"
              />
              Listado de Tablas (PostgreSQL)
            </h1>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Gestiona las tablas físicas de tu base de datos. Puedes crear, eliminar o editar tablas.
            </p>
          </div>
          <UButton
            v-if="canCreateTables"
            to="/admin/paginas/db-table-creator"
            color="primary"
            icon="i-lucide-plus"
            label="Nueva Tabla"
          />
        </div>

        <div class="flex items-center gap-2">
          <UInput
            v-model="searchQuery"
            icon="i-lucide-search"
            placeholder=" Buscar tabla (ej: propiedades)..."
            class="w-full sm:max-w-xs"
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

        <div
          v-else
          class="flex-1 overflow-y-auto border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900"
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
                  class="px-1.5 py-0.5 rounded text-xs font-mono bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 inline-flex items-center gap-1"
                >
                  <UIcon
                    v-if="c.isPrimaryKey"
                    name="i-lucide-key-round"
                    class="w-3 h-3 text-yellow-500"
                  />
                  {{ c.name }}
                  <span class="text-[10px] opacity-70">({{ c.dataType }})</span>
                </span>
              </div>
            </template>

            <template #actions-cell="{ row }">
              <div class="flex items-center justify-end gap-2">
                <UButton
                  :to="`/admin/paginas/db-table-creator?table=${row.original.tableName}`"
                  color="primary"
                  variant="ghost"
                  icon="i-lucide-square-pen"
                  size="sm"
                  label="Editar"
                />
                <UButton
                  color="error"
                  variant="ghost"
                  icon="i-lucide-trash"
                  size="sm"
                  label="Eliminar"
                  :loading="isDeletingTable && tablePendingDelete === row.original.tableName"
                  :disabled="row.original.isProtected || isDeletingTable"
                  @click="requestDeleteTable(row.original.tableName)"
                />
              </div>
            </template>
          </UTable>
        </div>
      </div>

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
    </template>
  </UDashboardPanel>
</template>
