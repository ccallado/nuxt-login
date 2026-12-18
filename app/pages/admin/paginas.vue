<script lang="ts" setup>
import { useRoute } from 'vue-router'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout'
  // autobj: ['ADMIN'],
  // autact: ['01'],
  // autvar: ['']
})

const route = useRoute()

const pageLabels: Record<string, string> = {
  '/admin/paginas/pages-list': 'Listar páginas creadas',
  '/admin/paginas/db-tables-list': 'Lista Tablas',
  '/admin/paginas/db-table-creator': 'Crear Tabla',
  '/admin/paginas/db-generator': 'Generador de Tablas',
  '/admin/paginas/page-creator': 'Crear Página'
}
const breadcrumbLabel = computed(() => pageLabels[route.path])
</script>

<template>
  <UDashboardPanel
    id="profile"
    :ui="{ body: 'lg:py-4' }"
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
      <div class="flex w-full flex-col gap-4 sm:gap-6 lg:gap-2">
        <NuxtPage />
      </div>
    </template>
  </UDashboardPanel>
</template>
