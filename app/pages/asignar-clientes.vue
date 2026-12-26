<script setup lang="ts">
// Asignación de clientes a usuarios (tabla usuarios_clientes): qué clientes ve cada usuario
// con CLIENTE 03 en el informe de inversiones. Solo CLIENTE 01 (o '*').
definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['CLIENTE'],
  autact: ['01'],
  autvar: {}
})

interface AssignmentUser {
  id: number
  email: string
  nombre: string | null
  clientes: string[]
}

interface ClientOption {
  idCliente: string
  label: string
}

const route = useRoute()
const toast = useToast()

const { data, error, refresh } = await useFetch<{ users: AssignmentUser[], clientes: ClientOption[] }>(
  '/api/clientes/asignaciones',
  { default: () => ({ users: [], clientes: [] }) }
)

// Selección en pantalla de cada usuario (clave: id). Se compara con lo guardado para activar "Guardar".
const selection = reactive<Record<number, string[]>>({})
const saving = reactive<Record<number, boolean>>({})

watch(() => data.value?.users, (users) => {
  for (const user of users ?? []) selection[user.id] = [...user.clientes]
}, { immediate: true })

const search = ref('')
const filteredUsers = computed(() => {
  const term = search.value.trim().toLowerCase()
  const users = data.value?.users ?? []
  if (!term) return users
  return users.filter(user =>
    user.email.toLowerCase().includes(term) || (user.nombre ?? '').toLowerCase().includes(term)
  )
})

function hasChanges(user: AssignmentUser) {
  const current = [...(selection[user.id] ?? [])].sort()
  const saved = [...user.clientes].sort()
  return current.length !== saved.length || current.some((id, index) => id !== saved[index])
}

async function save(user: AssignmentUser) {
  saving[user.id] = true
  try {
    await $fetch('/api/clientes/asignaciones', {
      method: 'PUT',
      body: { userId: user.id, clientes: selection[user.id] ?? [] }
    })
    toast.add({ title: 'Guardado', description: `Clientes de ${user.email} actualizados.`, color: 'success' })
    await refresh()
  } catch (err) {
    toast.add({ title: 'Error', description: getApiErrorMessage(err, 'No se pudieron guardar los clientes.'), color: 'error' })
  } finally {
    saving[user.id] = false
  }
}

function undo(user: AssignmentUser) {
  selection[user.id] = [...user.clientes]
}
</script>

<template>
  <UDashboardPanel
    grow
    class="flex min-h-0 w-full min-w-0 flex-col overflow-y-auto bg-transparent"
  >
    <UDashboardNavbar>
      <template #left>
        <UDashboardSidebarCollapse />
        <AppBreadcrumb current-label="Asignar clientes" />
      </template>
      <template #right>
        <BackButton :current-path="route.path" />
      </template>
    </UDashboardNavbar>
    <UDashboardToolbar class="overflow-visible">
      <template #left>
        <SubMenuDinamico />
      </template>
    </UDashboardToolbar>

    <div class="w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
      <UPageCard
        title="Asignar clientes a usuarios"
        description="Clientes que ve cada usuario en el informe de inversiones cuando solo tiene CLIENTE 03. Con CLIENTE 01 se ven todos."
        variant="naked"
      />

      <UAlert
        v-if="error"
        title="No se pudieron cargar los datos"
        :description="getApiErrorMessage(error, 'Inténtalo de nuevo más tarde.')"
        icon="i-lucide-circle-alert"
        color="error"
        variant="subtle"
      />

      <template v-else>
        <UInput
          v-model="search"
          icon="i-lucide-search"
          placeholder="Buscar usuario por correo o nombre..."
          class="w-full sm:w-80"
        />

        <UPageCard
          variant="subtle"
          :ui="{ container: 'p-0 sm:p-0 gap-y-0' }"
        >
          <p
            v-if="!filteredUsers.length"
            class="p-6 text-center text-sm text-muted"
          >
            No hay usuarios que coincidan.
          </p>
          <div
            v-for="user in filteredUsers"
            :key="user.id"
            class="flex flex-col gap-3 p-4 border-b border-default last:border-b-0 lg:flex-row lg:items-center"
          >
            <div class="min-w-0 lg:w-64">
              <p class="truncate text-sm font-medium text-highlighted">
                {{ user.email }}
              </p>
              <p
                v-if="user.nombre && user.nombre !== 'vacío'"
                class="truncate text-xs text-muted"
              >
                {{ user.nombre }}
              </p>
            </div>

            <USelectMenu
              v-model="selection[user.id]"
              :items="data.clientes"
              value-key="idCliente"
              label-key="label"
              multiple
              searchable
              placeholder="Sin clientes asignados"
              :aria-label="`Clientes de ${user.email}`"
              class="flex-1 min-w-0"
            />

            <div class="flex gap-2 shrink-0">
              <UButton
                label="Guardar"
                icon="i-lucide-save"
                :loading="saving[user.id]"
                :disabled="!hasChanges(user)"
                @click="save(user)"
              />
              <UButton
                label="Deshacer"
                color="neutral"
                variant="ghost"
                :disabled="!hasChanges(user) || saving[user.id]"
                @click="undo(user)"
              />
            </div>
          </div>
        </UPageCard>
      </template>
    </div>
  </UDashboardPanel>
</template>
