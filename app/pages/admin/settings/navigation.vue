<script setup lang="ts">
import { navigationIconOptions } from '#shared/utils/navigation-icons'

interface NavigationMenuRecord {
  id: number
  etiqueta: string
  icon: string | null
  direccion: string | null
  objReq: string | null
  actReq: string | null
  varReq: string | null
  parentId: number | null
  isGroupTwo: boolean
  displayOrder: number
}

interface NavigationMenuForm {
  etiqueta: string
  icon: string
  direccion: string
  objReq: string
  actReq: string
  varReq: string
  parentId: number | null
  isGroupTwo: boolean
  displayOrder: number
}

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['01'],
  autvar: {}
})

const toast = useToast()
const { data: menuItems, pending, error, refresh } = await useFetch<NavigationMenuRecord[]>('/api/admin/navigation-menu')
const editingId = ref<number | null>(null)
const saving = ref(false)

const blankForm = (): NavigationMenuForm => ({
  etiqueta: '',
  icon: '',
  direccion: '',
  objReq: '',
  actReq: '',
  varReq: '',
  parentId: null,
  isGroupTwo: false,
  displayOrder: 0
})

const form = reactive<NavigationMenuForm>(blankForm())

const parentOptions = computed(() => {
  const items = menuItems.value ?? []
  const excludedIds = new Set<number>()

  if (editingId.value !== null) {
    const parents = [editingId.value]
    while (parents.length > 0) {
      const parentId = parents.pop()!
      for (const item of items) {
        if (item.parentId === parentId && !excludedIds.has(item.id)) {
          excludedIds.add(item.id)
          parents.push(item.id)
        }
      }
    }
    excludedIds.add(editingId.value)
  }

  return [
    { label: 'Sin elemento superior', value: null },
    ...items
      .filter(item => !excludedIds.has(item.id))
      .map(item => ({ label: `#${item.id} · ${item.etiqueta}`, value: item.id }))
  ]
})

const sortedItems = computed(() => [...(menuItems.value ?? [])]
  .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id))

const parentLabels = computed(() => new Map(
  (menuItems.value ?? []).map(item => [item.id, item.etiqueta])
))

function editItem(item: NavigationMenuRecord) {
  editingId.value = item.id
  Object.assign(form, {
    etiqueta: item.etiqueta,
    icon: item.icon ?? '',
    direccion: item.direccion ?? '',
    objReq: item.objReq ?? '',
    actReq: item.actReq ?? '',
    varReq: item.varReq ?? '',
    parentId: item.parentId,
    isGroupTwo: item.isGroupTwo,
    displayOrder: item.displayOrder
  })
}

function resetForm() {
  editingId.value = null
  Object.assign(form, blankForm())
}

function errorDescription(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = error.data
    if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') {
      return data.message
    }
  }

  return fallback
}

async function saveItem() {
  saving.value = true
  const payload = {
    ...form,
    icon: form.icon.trim(),
    direccion: form.direccion.trim(),
    objReq: form.objReq.trim(),
    actReq: form.actReq.trim(),
    varReq: form.varReq.trim()
  }

  try {
    if (editingId.value === null) {
      await $fetch('/api/admin/navigation-menu', { method: 'POST', body: payload })
    } else {
      await $fetch('/api/admin/navigation-menu', {
        method: 'PUT',
        body: { id: editingId.value, ...payload }
      })
    }

    toast.add({
      title: 'Menú guardado',
      description: 'Los cambios se han aplicado a navigation_menu.',
      icon: 'i-lucide-check',
      color: 'success'
    })
    resetForm()
    await Promise.all([refresh(), refreshNuxtData()])
  } catch (saveError) {
    console.error('Error al guardar el menú de navegación:', saveError)
    toast.add({
      title: 'No se pudo guardar',
      description: errorDescription(saveError, 'Revisa los datos e inténtalo de nuevo.'),
      icon: 'i-lucide-x',
      color: 'error'
    })
  } finally {
    saving.value = false
  }
}

async function deleteItem(item: NavigationMenuRecord) {
  if (!window.confirm(`¿Eliminar "${item.etiqueta}" del menú?`)) return

  try {
    await $fetch('/api/admin/navigation-menu', {
      method: 'DELETE',
      query: { id: item.id }
    })
    toast.add({
      title: 'Elemento eliminado',
      description: 'El elemento se ha eliminado de navigation_menu.',
      icon: 'i-lucide-check',
      color: 'success'
    })
    if (editingId.value === item.id) resetForm()
    await Promise.all([refresh(), refreshNuxtData()])
  } catch (deleteError) {
    console.error('Error al eliminar un elemento del menú:', deleteError)
    toast.add({
      title: 'No se pudo eliminar',
      description: errorDescription(deleteError, 'Comprueba que no tenga elementos dependientes.'),
      icon: 'i-lucide-x',
      color: 'error'
    })
  }
}

function retryLoad() {
  void refresh()
}
</script>

<template>
  <div class="space-y-6">
    <UPageCard
      title="Editar menú lateral"
      description="Los cambios se guardan en la tabla navigation_menu."
      variant="naked"
    />

    <UCard>
      <template #header>
        <h2 class="font-semibold">
          {{ editingId === null ? 'Añadir elemento' : `Editar elemento #${editingId}` }}
        </h2>
      </template>

      <form
        class="space-y-4"
        @submit.prevent="saveItem"
      >
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField
            label="Etiqueta"
            required
          >
            <UInput
              v-model="form.etiqueta"
              required
              maxlength="255"
              class="w-full"
            />
          </UFormField>
          <UFormField
            label="Icono"
            description="Busca un icono o escribe su identificador, por ejemplo i-lucide-house."
          >
            <USelectMenu
              v-model="form.icon"
              :items="navigationIconOptions"
              value-key="value"
              label-key="label"
              searchable
              create-item="always"
              placeholder="Busca o escribe un icono..."
              class="w-full"
            >
              <template #leading>
                <UIcon
                  v-if="form.icon"
                  :name="form.icon"
                />
              </template>
              <template #item="{ item }">
                <UIcon
                  :name="item.value"
                  class="size-4"
                />
                <span>{{ item.label }}</span>
              </template>
            </USelectMenu>
          </UFormField>
          <UFormField label="Ruta o URL">
            <UInput
              v-model="form.direccion"
              placeholder="/admin/settings"
              maxlength="2048"
              class="w-full"
            />
          </UFormField>
          <UFormField label="Elemento superior">
            <USelect
              v-model="form.parentId"
              :items="parentOptions"
              value-key="value"
              class="w-full"
            />
          </UFormField>
          <UFormField label="Orden">
            <UInput
              v-model.number="form.displayOrder"
              type="number"
              step="1"
              required
              class="w-full"
            />
          </UFormField>
          <UFormField
            v-if="form.parentId === null"
            label="Grupo inferior del menú"
            description="Actívalo para ubicar este elemento en el bloque inferior."
          >
            <USwitch v-model="form.isGroupTwo" />
          </UFormField>
        </div>

        <USeparator label="Restricciones SAP (opcionales)" />

        <div class="grid gap-4 sm:grid-cols-3">
          <UFormField label="Objeto">
            <UInput
              v-model="form.objReq"
              placeholder="ADMIN"
              class="w-full"
            />
          </UFormField>
          <UFormField label="Actividad">
            <UInput
              v-model="form.actReq"
              placeholder="01"
              class="w-full"
            />
          </UFormField>
          <UFormField label="Filtro organizativo">
            <UInput
              v-model="form.varReq"
              placeholder="1000"
              class="w-full"
            />
          </UFormField>
        </div>

        <div class="flex flex-wrap gap-2">
          <UButton
            type="submit"
            :label="editingId === null ? 'Añadir al menú' : 'Guardar cambios'"
            icon="i-lucide-save"
            :loading="saving"
          />
          <UButton
            v-if="editingId !== null"
            label="Cancelar"
            color="neutral"
            variant="outline"
            @click="resetForm"
          />
        </div>
      </form>
    </UCard>

    <UCard>
      <template #header>
        <h2 class="font-semibold">
          Elementos actuales
        </h2>
      </template>

      <div
        v-if="pending"
        class="py-6 text-center text-sm text-muted"
      >
        Cargando menú...
      </div>
      <div
        v-else-if="error"
        class="flex flex-col items-center gap-3 py-6 text-center"
      >
        <p class="text-sm text-error">
          No se pudo cargar el menú.
        </p>
        <UButton
          label="Reintentar"
          color="neutral"
          variant="outline"
          @click="retryLoad"
        />
      </div>
      <div
        v-else-if="!sortedItems.length"
        class="py-6 text-center text-sm text-muted"
      >
        No hay elementos configurados.
      </div>
      <div
        v-else
        class="divide-y divide-default"
      >
        <div
          v-for="item in sortedItems"
          :key="item.id"
          class="flex flex-wrap items-center justify-between gap-3 py-3"
        >
          <div class="flex min-w-0 items-center gap-3">
            <UIcon
              v-if="item.icon"
              :name="item.icon"
              class="size-5 shrink-0 text-muted"
            />
            <div class="min-w-0">
              <p class="truncate font-medium">
                {{ item.etiqueta }}
                <span class="font-mono text-xs text-muted">#{{ item.id }}</span>
              </p>
              <p class="truncate text-xs text-muted">
                <span v-if="item.parentId !== null">
                  {{ parentLabels.get(item.parentId) }} ·
                </span>
                {{ item.direccion || 'Sin ruta' }}
                · Orden {{ item.displayOrder }}
                · {{ item.isGroupTwo ? 'Grupo inferior' : 'Grupo principal' }}
              </p>
              <p
                v-if="item.objReq || item.actReq || item.varReq"
                class="truncate text-xs text-muted"
              >
                SAP: {{ item.objReq || '—' }} / {{ item.actReq || '—' }} / {{ item.varReq || '—' }}
              </p>
            </div>
          </div>
          <div class="flex shrink-0 gap-1">
            <UButton
              icon="i-lucide-pencil"
              color="neutral"
              variant="ghost"
              aria-label="Editar elemento"
              @click="editItem(item)"
            />
            <UButton
              icon="i-lucide-trash-2"
              color="error"
              variant="ghost"
              aria-label="Eliminar elemento"
              @click="deleteItem(item)"
            />
          </div>
        </div>
      </div>
    </UCard>
  </div>
</template>
