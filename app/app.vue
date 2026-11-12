<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

const config = useRuntimeConfig()
const { loggedIn } = useUserSession()
let heartbeatInterval: ReturnType<typeof setInterval> | null = null
let heartbeatInProgress = false

async function refreshSessionActivity() {
  if (!loggedIn.value || heartbeatInProgress) return

  heartbeatInProgress = true
  try {
    await $fetch('/api/auth/sync-check')
  } catch (error) {
    console.warn('No se pudo actualizar la actividad de la sesión', error)
  } finally {
    heartbeatInProgress = false
  }
}

onMounted(() => {
  void refreshSessionActivity()
  heartbeatInterval = setInterval(() => {
    void refreshSessionActivity()
  }, config.public.intervaloTiempoSesiones)
})

onUnmounted(() => {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval)
  }
})
</script>

<template>
  <UApp>
    <!-- <UColorModeButton /> -->
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
