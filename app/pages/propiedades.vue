<script lang="ts" setup>
definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['PROPIEDADES'],
  autact: ['01'],
  autvar: ['']
})

const route = useRoute()

const propertyPageLabels: Record<string, string> = {
  '/propiedades/propiedadesCrud': 'Listado',
  '/propiedades/formulario': 'Formulario'
}
const breadcrumbLabel = computed(() => propertyPageLabels[route.path])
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
      </UDashboardNavbar>

      <UDashboardToolbar
        class="overflow-visible"
      >
        <SubMenuDinamico />        <!-- NOTE: El array reactivo computado 'links' filtrará las pestañas automáticamente aquí -->
      </UDashboardToolbar>
    </template>

    <template #body>
      <div class="flex w-full flex-col gap-4 sm:gap-6 lg:gap-12">
        <NuxtPage />
      </div>
    </template>
  </UDashboardPanel>
</template>
