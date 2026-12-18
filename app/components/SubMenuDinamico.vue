<!-- app/components/SubMenuDinamico.vue -->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import type { NavigationMenuItem } from '@nuxt/ui'
import { useSAPAuth } from '~/composables/useSAPAuth'

// Extendemos el tipo nativo con las restricciones SAP de navigation_menu
// (la consulta las devuelve en minúsculas: objreq, actreq, varreq)
interface CustomNavigationItem extends NavigationMenuItem {
  objreq?: string | null
  actreq?: string | null
  varreq?: string | null
  children?: CustomNavigationItem[]
}

const route = useRoute()
const { checkAuthority } = useSAPAuth()
const submenuKey = computed(() => `submenu-dynamic-component-${route.path}`)

// 1. Inyectamos la sesión del usuario del cliente
const { user } = useUserSession()

// 👑 CONSULTA EN CASCADA CON WATCH AUTOMÁTICO:
// El componente vigila route.path. Si cambias entre páginas con menú, se refresca solo.
// useRequestFetch reenvía las cookies de sesión cuando se renderiza en el servidor.
const requestFetch = useRequestFetch()
const { data: dbSubMenu } = await useAsyncData(
  submenuKey,
  () => requestFetch<CustomNavigationItem[][]>(`/api/admin/submenu-items?path=${encodeURIComponent(route.path)}`),
  { watch: [() => route.path, user] }
)

// Función recursiva para filtrar según checkAuthority de SAP.
// El servidor ya filtra con la misma regla que el menú lateral; aquí se repite con la sesión del navegador
// (por ejemplo, justo después de cambiar las autorizaciones).
function processMenuItems(items: CustomNavigationItem[]): NavigationMenuItem[] {
  return items.flatMap((item) => {
    // Sin objeto de autorización se ve siempre; con objeto, actividad por defecto 03.
    const orgFilters = item.varreq ? { FIELD: item.varreq } : undefined
    const isAuthorized = !item.objreq || checkAuthority(item.objreq, item.actreq || '03', orgFilters)

    if (!isAuthorized) return []

    // Forzamos el booleano exact estricto para evitar duplicidad de subrayados
    const isExact = item.exact === true
      || String(item.exact) === 'true'
      || String(item.exact) === '1'
      || item.to === route.path

    // Procesamos hijos de forma recursiva (Soporte para pestañas con submenús como 'Páginas')
    let processedChildren: NavigationMenuItem[] | undefined = undefined
    if (item.children && item.children.length > 0) {
      processedChildren = processMenuItems(item.children)
    }

    // Sin URL ni hijos autorizados, la pestaña no lleva a ningún sitio: se oculta.
    if (!item.to && !processedChildren?.length) return []

    return [{
      label: item.label,
      icon: item.icon,
      to: item.to || undefined,
      target: item.target || undefined,
      exact: isExact,
      children: processedChildren
    }]
  })
}

// Variable reactiva final filtrada para Nuxt UI
const links = computed<NavigationMenuItem[][]>(() => {
  if (!dbSubMenu.value) return [[], []]
  return dbSubMenu.value.map(group => processMenuItems(group))
})
</script>

<template>
  <!-- Renderizamos el menú oficial con las anulaciones de scroll del Popover para los hijos -->
  <UNavigationMenu
    :items="links"
    highlight
    class="-mx-1 w-fit"
    :ui="{ childList: 'max-h-[none]! h-auto! overflow-visible!' }"
  />
</template>
