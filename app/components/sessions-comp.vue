<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { getApiErrorMessage } from '~/utils/api-error-message'

interface SessionListItem {
  sesionId: string
  dispositivo: string
  direccionIp: string
  sesionCreadaEn: number
  sesionModificadaA: number
  usuarioEmail: string
}

const config = useRuntimeConfig()
const { user, clear: clearSession } = useUserSession()

const { data: list, refresh, error, pending } = await useAsyncData<SessionListItem[]>(
  `sessions-list-${user.value?.sessionId ?? 'unknown'}`,
  () => $fetch<SessionListItem[]>('/api/auth/sessions'),
  {
    lazy: true,
    default: () => []
  }
)

async function closeSession(id: string) {
  if (!id) return
  try {
    await $fetch('/api/auth/sessions', {
      method: 'DELETE',
      body: { targetSessionId: id }
    })
    await refresh()
  } catch (err) {
    console.error('Error al revocar la sesión:', err)
  }
}

let refreshInterval: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  refreshInterval = setInterval(() => {
    void refresh()
  }, config.public.intervaloTiempoSesiones)
})

onUnmounted(() => {
  if (refreshInterval) {
    clearInterval(refreshInterval)
  }
})

const listErrorMessage = computed(() => error.value
  ? error.value.statusCode === 401
    ? 'Esta sesión ya no está activa. Inicia sesión de nuevo para volver a registrarla.'
    : getApiErrorMessage(error.value, 'No se pudieron cargar las sesiones.')
  : '')

async function loginAgain() {
  await clearSession()
  await navigateTo('/login')
}
</script>

<template>
  <div class="space-y-4">
    <div class="border-b pb-2">
      <h2 class="text-xl font-bold">
        Sesiones del dispositivo
      </h2>
      <p class="text-sm text-neutral-500">
        Historial de navegadores con acceso a tu cuenta.
      </p>
    </div>

    <div class="divide-y border rounded-lg overflow-hidden bg-white dark:bg-neutral-900">
      <div
        v-for="item in (list || [])"
        :key="item.sesionId"
        class="flex justify-between items-center p-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
      >
        <div class="flex items-center gap-3">
          <UIcon
            name="i-lucide-monitor"
            class="w-6 h-6 text-neutral-400 shrink-0"
          />
          <div>
            <div class="flex items-center gap-2">
              <p class="font-medium text-sm text-neutral-800 dark:text-neutral-200">
                {{ item.dispositivo }}
              </p>
              <UBadge
                v-if="item.sesionId === user?.sessionId"
                size="xs"
                color="primary"
                variant="subtle"
              >
                Sesión actual
              </UBadge>
            </div>
            <p class="text-xs text-neutral-400">
              IP: {{ item.direccionIp }}
              • Conectado: {{ new Date(item.sesionCreadaEn).toLocaleString() }}
              • UltCambio: {{ new Date(item.sesionModificadaA).toLocaleString() }}
              • Correo: {{ item.usuarioEmail }}
            </p>
          </div>
        </div>

        <UButton
          color="error"
          variant="ghost"
          icon="i-lucide-log-out"
          label="Cerrar sesión"
          @click="closeSession(item.sesionId)"
        />
      </div>
      <!-- Estado visual si no hay sesiones vivas en el array -->
      <div
        v-if="pending"
        class="p-8 text-center text-sm text-neutral-400 italic"
      >
        Cargando sesiones activas...
      </div>
      <div
        v-else-if="listErrorMessage"
        class="flex flex-col items-center gap-3 p-8 text-center text-sm text-error"
      >
        {{ listErrorMessage }}
        <UButton
          v-if="error?.statusCode === 401"
          label="Iniciar sesión de nuevo"
          color="primary"
          @click="loginAgain"
        />
      </div>
      <div
        v-else-if="!(list || []).length"
        class="p-8 text-center text-sm text-neutral-400 italic"
      >
        No hay sesiones abiertas.
      </div>
    </div>
  </div>
</template>
