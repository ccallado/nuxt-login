<script lang="ts" setup>
// Bloqueos de registros vigentes (tabla bloqueos), como la transacción SM12 de SAP: quién bloquea qué,
// desde qué sesión y desde cuándo. Un administrador puede borrar un bloqueo que se quedó colgado.
import { onMounted, onUnmounted } from 'vue'
import { getApiErrorMessage } from '~/utils/api-error-message'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['01'],
  autvar: {}
})

interface Bloqueo {
  id: number
  tabla: string
  clave: string
  tipo: string
  usuario: string
  sesion: string | null
  ventana: string | null
  dispositivo: string | null
  ip: string | null
  desde: string
  expira: string
}

const toast = useToast()
const { user } = useUserSession()
const filtro = ref('')

const { data: lista, refresh, pending, error } = await useAsyncData<Bloqueo[]>(
  'bloqueos-lista',
  () => $fetch<Bloqueo[]>('/api/bloqueos'),
  { lazy: true, default: () => [] }
)

const filtrados = computed(() => {
  const texto = filtro.value.trim().toLowerCase()
  if (!texto) return lista.value || []
  return (lista.value || []).filter(item => [item.tabla, item.clave, item.usuario, item.sesion ?? '']
    .some(valor => valor.toLowerCase().includes(texto)))
})

const fecha = (value: string) => new Date(value).toLocaleString('es-ES')

async function borrar(item: Bloqueo) {
  if (!window.confirm(`¿Borrar el bloqueo de ${item.tabla} ${item.clave} de ${item.usuario}? Su modificación dejará de estar protegida.`)) return
  try {
    await $fetch(`/api/bloqueos/${item.id}?admin`, { method: 'DELETE' })
    toast.add({ title: 'Bloqueo borrado', color: 'success' })
    await refresh()
  } catch (err) {
    toast.add({ title: 'No se pudo borrar', description: getApiErrorMessage(err, 'Inténtalo de nuevo.'), color: 'error' })
  }
}

let intervalo: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  intervalo = setInterval(() => void refresh(), 15000)
})
onUnmounted(() => {
  if (intervalo) clearInterval(intervalo)
})
</script>

<template>
  <div>
    <UPageCard
      title="Bloqueos de registros"
      description="Registros bloqueados ahora mismo: cada modificación bloquea su registro mientras dura y los formularios en modo modificar lo mantienen bloqueado. Clave con * al final = todos los registros que empiezan así; * solo = toda la tabla."
      variant="naked"
      orientation="horizontal"
      class="mb-4"
    >
      <div class="flex items-center gap-2">
        <UInput
          v-model="filtro"
          icon="i-lucide-search"
          placeholder="Tabla, clave o usuario"
        />
        <UButton
          icon="i-lucide-refresh-cw"
          color="neutral"
          variant="outline"
          label="Actualizar"
          :loading="pending"
          @click="refresh()"
        />
      </div>
    </UPageCard>

    <UPageCard
      variant="soft"
      orientation="vertical"
      class="mb-4"
    >
      <div class="divide-y border rounded-lg overflow-hidden bg-white dark:bg-neutral-900">
        <div
          v-for="item in filtrados"
          :key="item.id"
          class="flex justify-between items-center gap-4 p-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
        >
          <div class="flex items-center gap-3 min-w-0">
            <UIcon
              :name="item.clave.endsWith('*') ? 'i-lucide-lock-keyhole' : 'i-lucide-lock'"
              class="w-6 h-6 text-warning shrink-0"
            />
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <p class="font-medium text-sm text-neutral-800 dark:text-neutral-200">
                  {{ item.tabla }} · <span class="font-mono">{{ item.clave }}</span>
                </p>
                <UBadge
                  size="xs"
                  :color="item.tipo === 'edicion' ? 'info' : 'warning'"
                  variant="subtle"
                >
                  {{ item.tipo === 'edicion' ? 'En edición' : 'Modificando' }}
                </UBadge>
                <UBadge
                  v-if="item.sesion && item.sesion === user?.sessionId"
                  size="xs"
                  color="primary"
                  variant="subtle"
                >
                  Tu sesión
                </UBadge>
              </div>
              <p class="text-xs text-neutral-500">
                {{ item.usuario }}
                • Sesión: <span class="font-mono">{{ item.sesion ? item.sesion.slice(0, 8) : '—' }}</span>
                <template v-if="item.ventana">
                  • Ventana: <span class="font-mono">{{ item.ventana.slice(0, 8) }}</span>
                </template>
                <template v-if="item.dispositivo">
                  • {{ item.dispositivo }}
                </template>
                <template v-if="item.ip">
                  • IP {{ item.ip }}
                </template>
              </p>
              <p class="text-xs text-neutral-400">
                Desde {{ fecha(item.desde) }} • Caduca {{ fecha(item.expira) }}
              </p>
            </div>
          </div>
          <UButton
            color="error"
            variant="ghost"
            icon="i-lucide-lock-open"
            label="Borrar bloqueo"
            @click="borrar(item)"
          />
        </div>
        <div
          v-if="error"
          class="p-8 text-center text-sm text-error"
        >
          {{ getApiErrorMessage(error, 'No se pudieron cargar los bloqueos.') }}
        </div>
        <div
          v-else-if="!pending && !filtrados.length"
          class="p-8 text-center text-sm text-neutral-400 italic"
        >
          No hay registros bloqueados.
        </div>
      </div>
    </UPageCard>
  </div>
</template>
