<script lang="ts" setup>
import { useRoute } from 'vue-router'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['USUARIO'],
  autact: ['03'],
  autvar: ['']
})

const route = useRoute()

const settingsPageLabels: Record<string, string> = {
  '/admin/settings': 'Mi perfil',
  '/admin/settings/members': 'Usuarios',
  '/admin/settings/sesiones': 'Sesiones',
  '/admin/settings/bloqueos': 'Bloqueos',
  '/admin/settings/roles': 'Roles',
  '/admin/settings/security': 'Cambio de Contraseña',
  '/admin/settings/create-role': 'Crear Rol',
  '/admin/settings/sap-objects': 'Objetos SAP',
  '/admin/settings/sap-fields': 'Campos SAP',
  '/admin/settings/profile': 'Perfil',
  '/admin/settings/navigation': 'Menú lateral'
}

const breadcrumbLabel = computed(() => {
  return settingsPageLabels[route.path]
    ?? (route.path.startsWith('/admin/settings/roles/')
      ? `Rol ${route.path.split('/').at(-1)?.replace(/[-_]/g, ' ')}`
      : '')
})
</script>

<template>
  <UDashboardPanel
    id="profile"
    :ui="{ body: 'lg:py-12' }"
  >
    <template #header>
      <UDashboardNavbar>
        <template #left>
          <UDashboardSidebarCollapse />
          <AppBreadcrumb :current-label="breadcrumbLabel" />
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
    </template>

    <template #body>
      <div class="flex w-full flex-col gap-4 sm:gap-6 lg:gap-12">
        <NuxtPage />
      </div>
    </template>
  </UDashboardPanel>
</template>
