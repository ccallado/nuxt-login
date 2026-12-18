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
// Objetos de autorización del catálogo (sap_objects_master) para el desplegable "Objeto".
const { data: objetosSap } = await useFetch<{ objectName: string }[]>('/api/admin/sap-objects-master', {
  default: () => []
})
const objetosSapItems = computed(() => {
  const nombres = new Set((objetosSap.value ?? []).map(o => o.objectName))
  // Si el elemento guarda un objeto que ya no está en el catálogo, lo mantenemos visible.
  if (form.objReq) nombres.add(form.objReq)
  return [...nombres].sort()
})
// Actividades (ACTVT) para el desplegable "Actividad".
const ACTIVIDADES = [
  { value: '01', label: '01 · Crear' },
  { value: '02', label: '02 · Modificar' },
  { value: '03', label: '03 · Visualizar' },
  { value: '04', label: '04 · Borrar' },
  { value: '*', label: '* · Todas' }
]
const actividadesItems = computed(() => {
  // Si el elemento guarda una actividad distinta, la mantenemos visible.
  if (form.actReq && !ACTIVIDADES.some(a => a.value === form.actReq)) {
    return [...ACTIVIDADES, { value: form.actReq, label: form.actReq }]
  }
  return ACTIVIDADES
})
const editingId = ref<number | null>(null)
const saving = ref(false)
const deleteModalOpen = ref(false)
const itemPendingDelete = ref<NavigationMenuRecord | null>(null)
const isDeletingItem = ref(false)

watch(deleteModalOpen, (isOpen) => {
  if (!isOpen && !isDeletingItem.value) {
    itemPendingDelete.value = null
  }
})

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

const sortedItems = computed(() => {
  const items = menuItems.value ?? []
  const byId = new Map(items.map(item => [item.id, item]))
  const children = new Map<number, NavigationMenuRecord[]>()

  for (const item of items) {
    children.set(item.id, [])
  }

  const roots: NavigationMenuRecord[] = []
  for (const item of items) {
    const parentId = item.parentId ?? null
    if (parentId !== null && byId.has(parentId)) {
      children.get(parentId)!.push(item)
    } else {
      roots.push(item)
    }
  }

  const sortFn = (a: NavigationMenuRecord, b: NavigationMenuRecord) =>
    Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0) || a.id - b.id

  roots.sort(sortFn)
  for (const kids of children.values()) {
    kids.sort(sortFn)
  }

  const result: (NavigationMenuRecord & { level: number })[] = []
  function append(node: NavigationMenuRecord, level = 0) {
    result.push({ ...node, level })
    const kids = children.get(node.id) || []
    for (const kid of kids) {
      append(kid, level + 1)
    }
  }

  for (const root of roots) {
    append(root)
  }

  return result
})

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
    objReq: (form.objReq ?? '').trim(),
    actReq: (form.actReq ?? '').trim(),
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

function requestDeleteItem(item: NavigationMenuRecord) {
  if (isDeletingItem.value) return
  itemPendingDelete.value = item
  deleteModalOpen.value = true
}

async function deleteItem() {
  const item = itemPendingDelete.value
  if (!item) return

  isDeletingItem.value = true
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
    deleteModalOpen.value = false
    itemPendingDelete.value = null
  } catch (deleteError) {
    console.error('Error al eliminar un elemento del menú:', deleteError)
    toast.add({
      title: 'No se pudo eliminar',
      description: errorDescription(deleteError, 'Comprueba que no tenga elementos dependientes.'),
      icon: 'i-lucide-x',
      color: 'error'
    })
  } finally {
    isDeletingItem.value = false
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
            <USelectMenu
              v-model="form.objReq"
              :items="objetosSapItems"
              placeholder="Sin restricción"
              icon="i-lucide-shield-check"
              searchable
              search-placeholder="Buscar objeto..."
              clear
              class="w-full"
              @clear="form.objReq = ''"
            />
          </UFormField>
          <UFormField label="Actividad">
            <USelectMenu
              v-model="form.actReq"
              :items="actividadesItems"
              value-key="value"
              placeholder="Sin restricción"
              icon="i-lucide-key-round"
              clear
              class="w-full"
              @clear="form.actReq = ''"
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
          :class="item.level > 0 ? 'pl-8 border-l-2 border-gray-200 dark:border-gray-800' : 'bg-gray-50 dark:bg-gray-800/50'"
          :style="{ paddingLeft: (item.level || 0) * 16 + 'px' }"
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
              :loading="isDeletingItem && itemPendingDelete?.id === item.id"
              :disabled="isDeletingItem"
              @click="requestDeleteItem(item)"
            />
          </div>
        </div>
      </div>
    </UCard>

    <UModal
      v-model:open="deleteModalOpen"
      title="Eliminar elemento del menú"
      description="El elemento se eliminará de la navegación."
    >
      <template #body>
        <p class="text-sm text-gray-600 dark:text-gray-300">
          ¿Seguro que quieres eliminar
          <strong class="font-semibold text-gray-900 dark:text-white">
            {{ itemPendingDelete?.etiqueta }}
          </strong>?
        </p>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="outline"
            label="Cancelar"
            :disabled="isDeletingItem"
            @click="deleteModalOpen = false"
          />
          <UButton
            color="error"
            icon="i-lucide-trash"
            label="Eliminar elemento"
            :loading="isDeletingItem"
            :disabled="!itemPendingDelete"
            @click="deleteItem"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
