<script setup lang="ts">
definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout'
  // autobj: ['ADMIN'],
  // autact: ['*'],
  // autvar: {}
})

const { user, clear: clearSession } = useUserSession()

async function logout() {
  const sessionId = user.value?.sessionId

  try {
    // Revocamos la sesión en PostgreSQL antes de borrar la cookie
    if (sessionId) {
      await $fetch('/api/auth/sessions', {
        method: 'DELETE',
        body: { targetSessionId: sessionId }
      })
    }
  } catch (error) {
    console.warn('Aviso durante el cierre de sesión (omitido para asegurar la salida):', error)
  } finally {
    // La cookie se borra siempre, aunque falle la llamada anterior
    await clearSession()
    await navigateTo('/', { replace: true })
  }
}
</script>

<template>
  <UDashboardPanel
    id="settings"
    :ui="{ body: 'lg:py-12' }"
  >
    <template #header>
      <UDashboardNavbar>
        <template #left>
          <UDashboardSidebarCollapse />
          <AppBreadcrumb current-label="Dashboard" />
        </template>
      </UDashboardNavbar>

      <!-- <UDashboardToolbar> -->
      <!-- NOTE: The `-mx-1` class is used to align with the `DashboardSidebarCollapse` button here. -->
      <!-- <UNavigationMenu :items="links" highlight class="-mx-1 flex-1" />
      </UDashboardToolbar> -->
    </template>

    <template #body>
      <div class="flex flex-col gap-4 sm:gap-6 lg:gap-12 w-full lg:max-w-2xl mx-auto">
        <h1>Bienvenido {{ user?.email }}</h1>
        <u-button @click="logout">
          Logout
        </u-button>
      </div>
    </template>
  </UDashboardPanel>
</template>
