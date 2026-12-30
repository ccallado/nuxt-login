<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { es } from '@nuxt/ui/locale'

const config = useRuntimeConfig()
const { loggedIn, clear } = useUserSession()
let checkInterval: ReturnType<typeof setInterval> | null = null
let checkInProgress = false

function getStatusCode(error: unknown) {
  if (!error || typeof error !== 'object') return undefined
  if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
  if ('status' in error && typeof error.status === 'number') return error.status
  return undefined
}

// Comprueba cada cierto tiempo si la sesión sigue viva. NO cuenta como actividad: la actividad real
// (ratón, teclado, scroll...) la registra el plugin session-activity. Si el usuario no hace nada durante
// el tiempo de inactividad, el servidor da la sesión por cerrada y aquí se lleva al usuario al login.
async function checkSession() {
  if (!loggedIn.value || checkInProgress) return

  checkInProgress = true
  try {
    await $fetch('/api/auth/session-status')
  } catch (error) {
    if (getStatusCode(error) === 401) {
      await clear().catch(() => {})
      await navigateTo('/login')
    } else {
      console.warn('No se pudo comprobar la sesión', error)
    }
  } finally {
    checkInProgress = false
  }
}

onMounted(() => {
  checkInterval = setInterval(() => {
    void checkSession()
  }, config.public.intervaloTiempoSesiones)
})

onUnmounted(() => {
  if (checkInterval) {
    clearInterval(checkInterval)
  }
})
</script>

<template>
  <!-- Textos de Nuxt UI en castellano (buscador, tablas, selectores…) -->
  <UApp :locale="es">
    <!-- <UColorModeButton /> -->
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
