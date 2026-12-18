<template>
  <div class="space-y-6">
    <!-- Encabezado -->
    <div class="flex justify-between items-center">
      <div>
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">
          Campos Técnicos por Objeto SAP
        </h1>
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Configura los filtros organizacionales dinámicos que gobernarán los formularios PFCG.
        </p>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- PANEL DE REGISTRO (CREATE) -->
      <div class="lg:col-span-1">
        <div class="p-5 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl space-y-4 sticky top-6">
          <h3 class="font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <UIcon
              name="i-lucide-circle-plus"
              class="text-primary"
            />
            Asociar Nuevo Campo
          </h3>

          <UForm
            :state="formState"
            class="space-y-4"
            @submit="onCreateField"
          >
            <!-- Selector del Objeto Padre -->
            <UFormField
              label="Objeto SAP Superior"
              required
            >
              <USelectMenu
                v-model="formState.objectName"
                :items="sapObjectsList"
                searchable
                placeholder="Selecciona el objeto maestro..."
              />
            </UFormField>

            <!-- Código Técnico del Campo -->
            <UFormField
              label="Campo Técnico (SAP)"
              required
            >
              <UInput
                v-model="formState.fieldName"
                placeholder="Ej: BUKRS, WERKS, VKORG"
                uppercase
              />
            </UFormField>

            <!-- Descripción funcional -->
            <UFormField
              label="Descripción del Campo"
              required
            >
              <UInput
                v-model="formState.description"
                placeholder="Ej: Sociedad Financiera"
              />
            </UFormField>

            <UButton
              type="submit"
              color="primary"
              block
              icon="i-lucide-file-plus-2"
              :loading="isSubmitting"
              label="Registrar en Postgres"
            />
          </UForm>
        </div>
      </div>

      <!-- TABLA DE LISTADO Y BORRADO (READ & DELETE) -->
      <div class="lg:col-span-2 space-y-4">
        <div class="flex items-center justify-between gap-4">
          <!-- Input de búsqueda local rápida -->
          <UInput
            v-model="searchQuery"
            icon="i-lucide-search"
            placeholder="Filtrar por objeto o campo técnico..."
            class="w-full sm:max-w-xs"
          />
        </div>

        <!-- Estado de carga asíncrona -->
        <div
          v-if="status === 'pending'"
          class="p-10 text-center text-gray-400 border border-dashed border-gray-200 dark:border-gray-800 rounded-xl"
        >
          <UIcon
            name="i-lucide-loader-circle"
            class="animate-spin w-6 h-6 mx-auto mb-2 text-primary"
          />
          <p class="text-xs">
            Consultando metadatos relacionales...
          </p>
        </div>

        <!-- Tabla de datos Nuxt UI v3 -->
        <UTable
          v-else
          :data="filteredFields"
          :columns="columns"
          class="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden bg-white dark:bg-gray-900"
        >
          <!-- Customización visual del Objeto SAP Padre -->
          <template #objectName-cell="{ row }">
            <span class="font-mono font-bold text-primary-600 dark:text-primary-400">
              {{ row.original.objectName }}
            </span>
          </template>

          <!-- Customización del Campo Técnico -->
          <template #fieldName-cell="{ row }">
            <span class="font-mono bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded text-gray-800 dark:text-gray-200 text-xs border border-gray-200 dark:border-gray-700">
              {{ row.original.fieldName }}
            </span>
          </template>

          <!-- Botón de acciones avanzadas (Delete) -->
          <template #actions-cell="{ row }">
            <!-- Bloqueamos la eliminación de ACTVT por consistencia e integridad SAP -->
            <UButton
              v-if="row.original.fieldName !== 'ACTVT'"
              color="error"
              variant="ghost"
              icon="i-lucide-trash"
              size="sm"
              :loading="isDeletingField && fieldPendingDelete?.fieldName === row.original.fieldName && fieldPendingDelete?.objectName === row.original.objectName"
              :disabled="isDeletingField"
              @click="requestDeleteField(row.original.objectName, row.original.fieldName)"
            />
            <span
              v-else
              class="text-xs text-gray-400 italic px-2"
            >
              Protegido
            </span>
          </template>
        </UTable>
      </div>
    </div>

    <UModal
      v-model:open="deleteModalOpen"
      title="Eliminar campo"
      description="Se eliminará la asociación del campo con el objeto."
    >
      <template #body>
        <p class="text-sm text-gray-600 dark:text-gray-300">
          ¿Seguro que quieres eliminar el campo
          <strong class="font-semibold text-gray-900 dark:text-white">
            {{ fieldPendingDelete?.fieldName }}
          </strong>
          del objeto
          <strong class="font-semibold text-gray-900 dark:text-white">
            {{ fieldPendingDelete?.objectName }}
          </strong>?
        </p>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="outline"
            label="Cancelar"
            :disabled="isDeletingField"
            @click="deleteModalOpen = false"
          />
          <UButton
            color="error"
            icon="i-lucide-trash"
            label="Eliminar campo"
            :loading="isDeletingField"
            :disabled="!fieldPendingDelete"
            @click="onDeleteField"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue'
import type { NuxtError } from '#app'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['*'],
  autvar: {}
})

const toast = useToast()
const searchQuery = ref('')
const isSubmitting = ref(false)
const deleteModalOpen = ref(false)
const fieldPendingDelete = ref<{ objectName: string, fieldName: string } | null>(null)
const isDeletingField = ref(false)

watch(deleteModalOpen, (isOpen) => {
  if (!isOpen && !isDeletingField.value) {
    fieldPendingDelete.value = null
  }
})

// 1. Consumir de forma paralela los campos y la configuración de objetos maestros
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { data: fieldsData, refresh, status } = await useFetch<any[]>('/api/admin/sap-object-fields')
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { data: sapMasterData } = await useFetch<any[]>('/api/admin/sap-objects-configuration')

// Lista plana de objetos para el selector de alta
const sapObjectsList = computed(() => {
  return sapMasterData.value?.map(item => item.objectName) || []
})

// Columns adaptadas a la especificación de TanStack Table de Nuxt UI v3
const columns = [
  { accessorKey: 'objectName', header: 'Objeto Superior' },
  { accessorKey: 'fieldName', header: 'Campo SAP' },
  { accessorKey: 'description', header: 'Descripción Funcional' },
  { accessorKey: 'actions', header: 'Acciones', class: 'text-right' }
]

// Estado reactivo del formulario
const formState = reactive({
  objectName: '',
  fieldName: '',
  description: ''
})

// Filtrado reactivo del lado del cliente para agilizar la navegación de TI
const filteredFields = computed(() => {
  if (!fieldsData.value) return []
  const query = searchQuery.value.toLowerCase().trim()
  if (!query) return fieldsData.value

  return fieldsData.value.filter(f =>
    f.objectName.toLowerCase().includes(query)
    || f.fieldName.toLowerCase().includes(query)
    || f.description.toLowerCase().includes(query)
  )
})

// Guardar registro (POST)
const onCreateField = async () => {
  isSubmitting.value = true
  try {
    await $fetch('/api/admin/sap-object-fields', {
      method: 'POST',
      body: formState
    })

    toast.add({
      title: 'Success',
      description: `Campo ${formState.fieldName} asociado con éxito a ${formState.objectName}.`,
      icon: 'i-lucide-check',
      color: 'success'
    })

    // Resetear formulario manteniendo el último objeto seleccionado para cargas masivas
    formState.fieldName = ''
    formState.description = ''

    refresh()
  } catch (error) {
    const err = error as NuxtError
    toast.add({
      title: 'Error',
      description: err.statusText || 'Error al guardar.',
      icon: 'i-lucide-x',
      color: 'error'
    })
  } finally {
    isSubmitting.value = false
  }
}

// Eliminar registro compuesto (DELETE)
const requestDeleteField = (objectName: string, fieldName: string) => {
  if (isDeletingField.value) return
  fieldPendingDelete.value = { objectName, fieldName }
  deleteModalOpen.value = true
}

const onDeleteField = async () => {
  const field = fieldPendingDelete.value
  if (!field) return

  isDeletingField.value = true

  try {
    await $fetch('/api/admin/sap-object-fields', {
      method: 'DELETE',
      query: { objectName: field.objectName, fieldName: field.fieldName }
    })

    toast.add({
      title: 'Eliminado',
      description: 'El campo organizacional ha sido removido.',
      icon: 'i-lucide-trash',
      color: 'success'
    })

    await refresh()
    deleteModalOpen.value = false
    fieldPendingDelete.value = null
  } catch (error) {
    const err = error as NuxtError
    console.log(err)
    toast.add({
      title: 'Error',
      description: 'No se pudo eliminar el objeto relacional.',
      icon: 'i-lucide-x',
      color: 'error'
    })
  } finally {
    isDeletingField.value = false
  }
}
</script>
