<script setup>
import { ref, watch } from 'vue'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['PROPIEDADES'],
  autact: ['01'],
  autvar: {}
})

const { data: propiedades, refresh } = await useFetch('/api/propiedades')
const toast = useToast()
const deleteModalOpen = ref(false)
const propertyPendingDelete = ref(null)
const isDeletingProperty = ref(false)

watch(deleteModalOpen, (isOpen) => {
  if (!isOpen && !isDeletingProperty.value) {
    propertyPendingDelete.value = null
  }
})

const formulario = ref({
  id: null,
  titulo: '',
  precio: 0,
  descripcion: ''
})

const limpiarFormulario = () => {
  formulario.value = { id: null, titulo: '', precio: 0, descripcion: '' }
}

const guardarPropiedad = async () => {
  const mEtod = formulario.value.id ? 'PUT' : 'POST'

  await $fetch('/api/propiedades', {
    method: mEtod,
    body: formulario.value
  })

  limpiarFormulario()
  refresh() // Recarga los datos de la tabla inmediatamente
}

const cargarEdicion = (propiedad) => {
  formulario.value = { ...propiedad }
}

const solicitarEliminarPropiedad = (propiedad) => {
  if (isDeletingProperty.value) return
  propertyPendingDelete.value = propiedad
  deleteModalOpen.value = true
}

const eliminarPropiedad = async () => {
  const propiedad = propertyPendingDelete.value
  if (!propiedad) return

  isDeletingProperty.value = true
  try {
    await $fetch(`/api/propiedades?id=${propiedad.id}`, {
      method: 'DELETE'
    })
    toast.add({
      title: 'Propiedad eliminada',
      description: `Se ha eliminado «${propiedad.titulo}».`,
      color: 'success',
      icon: 'i-lucide-trash'
    })
    await refresh()
    deleteModalOpen.value = false
    propertyPendingDelete.value = null
  } catch (error) {
    console.error('Error al eliminar la propiedad:', error)
    toast.add({
      title: 'No se pudo eliminar',
      description: 'Inténtalo de nuevo.',
      color: 'error',
      icon: 'i-lucide-x'
    })
  } finally {
    isDeletingProperty.value = false
  }
}
</script>

<template>
  <div style="padding: 20px; max-width: 900px; margin: 0 auto;">
    <NuxtLink to="/">← Volver al inicio</NuxtLink>
    <h1>Panel de Mantenimiento</h1>

    <!-- Formulario de inserción/edición -->
    <form
      style="background: #f5f5f5; padding: 20px; border-radius: 6px; margin-bottom: 30px;"
      @submit.prevent="guardarPropiedad"
    >
      <h3>{{ formulario.id ? 'Editar Propiedad' : 'Nueva Propiedad' }}</h3>

      <div style="margin-bottom: 10px;">
        <label>Título:</label><br>
        <input
          v-model="formulario.titulo"
          required
          style="width: 100%; padding: 8px;"
        >
      </div>

      <div style="margin-bottom: 10px;">
        <label>Precio:</label><br>
        <input
          v-model.number="formulario.precio"
          type="number"
          required
          style="width: 100%; padding: 8px;"
        >
      </div>

      <div style="margin-bottom: 10px;">
        <label>Descripción:</label><br>
        <textarea
          v-model="formulario.descripcion"
          required
          style="width: 100%; padding: 8px;"
        />
      </div>

      <button
        type="submit"
        style="padding: 10px 20px; background: blue; color: white; border: none; cursor: pointer;"
      >
        {{ formulario.id ? 'Actualizar' : 'Guardar' }}
      </button>
      <button
        v-if="formulario.id"
        type="button"
        style="margin-left: 10px; padding: 10px;"
        @click="limpiarFormulario"
      >
        Cancelar
      </button>
    </form>

    <!-- Tabla de gestión -->
    <h2>Listado Existente</h2>
    <table
      border="1"
      width="100%"
      cellpadding="10"
      style="border-collapse: collapse;"
    >
      <thead>
        <tr>
          <th>Título</th>
          <th>Precio</th>
          <th>Acciones</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="p in propiedades"
          :key="p.id"
        >
          <td>{{ p.titulo }}</td>
          <td>${| p.precio }}</td>
          <td>
            <button
              style="background: orange; color: white; margin-right: 5px;"
              @click="cargarEdicion(p)"
            >
              Editar
            </button>
            <button
              style="background: red; color: white;"
              @click="solicitarEliminarPropiedad(p)"
            >
              Eliminar
            </button>
          </td>
        </tr>
      </tbody>
    </table>

    <UModal
      v-model:open="deleteModalOpen"
      title="Eliminar propiedad"
      description="La propiedad se eliminará de forma permanente."
    >
      <template #body>
        <p class="text-sm text-gray-600 dark:text-gray-300">
          ¿Seguro que deseas eliminar
          <strong class="font-semibold text-gray-900 dark:text-white">
            {{ propertyPendingDelete?.titulo }}
          </strong>?
        </p>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="outline"
            label="Cancelar"
            :disabled="isDeletingProperty"
            @click="deleteModalOpen = false"
          />
          <UButton
            color="error"
            icon="i-lucide-trash"
            label="Eliminar propiedad"
            :loading="isDeletingProperty"
            :disabled="!propertyPendingDelete"
            @click="eliminarPropiedad"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
