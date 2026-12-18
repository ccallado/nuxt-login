<!-- eslint-disable @stylistic/no-trailing-spaces -->
<template>
  <UDashboardGroup unit="rem">
    <UDashboardSidebar
      id="default"
      v-model:open="open"
      v-model:collapsed="collapsed"
      collapsible
      resizable
      class="bg-elevated/25"
      :ui="{ footer: 'lg:border-t lg:border-default' }"
    >
      <template #header>
        <TeamsMenu :collapsed="collapsed" />
      </template>

      <template #default>
        <UDashboardSearchButton
          :collapsed="collapsed"
          class="bg-transparent ring-default"
        />

        <UNavigationMenu
          :key="`menu-group-0-${collapsed}`"
          :collapsed="collapsed"
          :items="menuItems[0]"
          orientation="vertical"
          tooltip
          popover
          :ui="{
            linkTrailingBadge: 'inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-medium bg-primary-500 text-white dark:bg-primary-600',
            linkTrailingBadgeSize: 'h-5 min-w-[1.25rem]'
          }"
        />

        <UNavigationMenu
          :key="`menu-group-1-${collapsed}`"
          :collapsed="collapsed"
          :items="menuItems[1]"
          orientation="vertical"
          tooltip
          class="mt-auto"
        />
      </template>

      <template #footer>
        <UserMenu :collapsed="collapsed" />
      </template>
    </UDashboardSidebar>

    <UDashboardSearch :groups="groups" />

    <UDashboardPanel class="flex-1 w-full min-w-0 h-full">
      <slot />
    </UDashboardPanel>
  </UDashboardGroup>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, computed, ref, provide, watch } from 'vue'
import type { NavigationMenuItem } from '@nuxt/ui'
import { useRoute } from 'vue-router'
import { useSAPAuth } from '~/composables/useSAPAuth'

const config = useRuntimeConfig()
// Estado de autenticación reactivo de Nuxt
const { loggedIn } = useUserSession()
const totalSesionesVivas = ref<number>()

// Función que consulta el contador rápido
const fetchSessionsCount = async () => {
  // Sin sesión no hay contador que mostrar (y la API respondería 401).
  if (!loggedIn.value) {
    totalSesionesVivas.value = undefined
    return
  }
  try {
    const res = await $fetch<{ total: number }>('/api/admin/sessions-count')
    if (typeof res.total === 'number') {
      totalSesionesVivas.value = res.total
    }
  } catch {
    totalSesionesVivas.value = undefined
    console.warn('No se pudo actualizar el conteo de sesiones')
  }
}

let intervalId: ReturnType<typeof setInterval> | null = null
let isRefreshingSessions = false

interface CustomNavigationItem extends NavigationMenuItem {
  objReq?: string
  actReq?: string
  varReq?: string
  badge?: string | number // 👑 CORRECCIÓN 2: Declarar explícitamente el badge en el tipo
  children?: CustomNavigationItem[]
}

const route = useRoute()
const open = ref(false)
// Estado inicial: leer desde localStorage de forma síncrona para evitar parpadeo al navegar
const collapsed = ref(
  typeof window !== 'undefined' && localStorage
    ? localStorage.getItem('sidebarCollapsed') === 'true'
    : true
)
const { checkAuthority } = useSAPAuth()

// Proporcionamos el estado del sidebar a las páginas hijas
provide('sidebarCollapsed', collapsed)
const toggleSidebar = () => {
  collapsed.value = !collapsed.value
}
provide('toggleSidebar', toggleSidebar)

// Persistir cambios de collapsed en localStorage inmediatamente
watch(collapsed, (newVal) => {
  if (typeof window !== 'undefined' && localStorage) {
    localStorage.setItem('sidebarCollapsed', String(newVal))
  }
})

onMounted(() => {
  if (intervalId) clearInterval(intervalId)

  const refreshSessions = async () => {
    if (isRefreshingSessions) return

    isRefreshingSessions = true
    try {
      await fetchSessionsCount()
    } finally {
      isRefreshingSessions = false
    }
  }

  void refreshSessions()

  intervalId = setInterval(() => {
    void refreshSessions()
  }, config.public.intervaloTiempoSesiones)

  // Escuchar evento para togglear el sidebar desde las páginas
  window.addEventListener('toggle-sidebar', () => {
    collapsed.value = !collapsed.value
  })
})

onUnmounted(() => {
  if (intervalId) {
    clearInterval(intervalId)
    intervalId = null
    if (import.meta.dev) {
      console.log('🧹 [LAYOUT] Temporizador de sesiones destruido.')
    }
  }
  window.removeEventListener('toggle-sidebar', () => {})
})
// El servidor ya devuelve solo los elementos visibles para el usuario (o, sin sesión, los que no tienen objeto).
const { data: dbMenuResponse, refresh: refreshMenu } = await useFetch<CustomNavigationItem[][]>('/api/admin/menu-items', {
  getCachedData: () => undefined
})

// Al iniciar o cerrar sesión cambia lo que se puede ver: recargamos el menú.
watch(loggedIn, () => {
  void refreshMenu()
  void fetchSessionsCount()
})

// Primera URL de la lista (en orden), buscando también en los submenús. Los hijos ya vienen filtrados por autorización.
function primeraUrl(items: NavigationMenuItem[]): NavigationMenuItem['to'] {
  for (const item of items) {
    if (item.to) return item.to
    const enHijos = item.children ? primeraUrl(item.children) : undefined
    if (enHijos) return enHijos
  }
  return undefined
}

// FUNCIÓN RECURSIVA: Filtra en el cliente los accesos no autorizados por SAP (Tu lógica intacta)
function processMenuItems(items: CustomNavigationItem[]): NavigationMenuItem[] {
  return items.flatMap((item) => {
    // Si el usuario YA ha iniciado sesión (loggedIn === true) y el enlace actual
    // apunta a '/register', 'login' o es el Home público que no debe ver dentro del panel,
    // lo removemos del array devolviendo un elemento vacío al instante.
    if (loggedIn.value) {
      const pathDestino = item.to?.toString().toLowerCase() || ''
      if (pathDestino === '/register' || pathDestino === '/login') {
        return [] // Desaparece del menú de forma automática
      }
    }

    // Misma regla que el servidor: sin objeto de autorización se ve siempre, también sin sesión.
    // Con objeto hace falta la autorización (actividad por defecto 03).
    const orgFilters = item.varReq ? { FIELD: item.varReq } : undefined
    const isAuthorized = !item.objReq || checkAuthority(item.objReq, item.actReq || '03', orgFilters)

    // Si el usuario no cumple los perfiles del registro, se remueve de la vista de forma invisible
    if (!isAuthorized) {
      return []
    }

    // 👑 CORRECCIÓN 3: Pasamos 'badge' explícitamente para asegurar que Nuxt UI v3 lo renderice
    const isSessionItem
      = item.to?.toString().toLowerCase().includes('sesion')
        || item.label?.toLowerCase().includes('sesion')

    const isProfileItem = item.label?.toLowerCase().includes('perfil')

    const processedItem: NavigationMenuItem = {
      ...item,
      badge: isSessionItem ? totalSesionesVivas.value : item.badge,
      exact: isProfileItem ? true : undefined,
      onSelect: () => {
        open.value = false
      }
    }

    // Inyectamos el cierre del drawer lateral automático para mejorar la UX móvil
    // processedItem.onSelect = () => { open.value = false }

    // Procesamos recursivamente también los hijos (children) mapeados de la tabla
    if (item.children) {
      processedItem.children = processMenuItems(item.children)

      // Un padre sin URL lleva al primer hijo (o nieto) autorizado que tenga URL.
      // Sin type 'trigger', Nuxt UI hace del padre un enlace y deja la flecha para desplegar.
      const destino = !item.to ? primeraUrl(processedItem.children) : undefined
      if (destino) {
        processedItem.to = destino
        delete processedItem.type
      }
    }

    // Sin URL propia ni ningún hijo autorizado con URL, el elemento no lleva a ningún sitio: se oculta.
    if (!processedItem.to) return []

    return [processedItem]
  })
}

// 3. 👑 CONEXIÓN EN CASCADA: Mapeamos los dos grupos ([grupoUno, grupoDos]) devueltos por el backend
const menuItems = computed<NavigationMenuItem[][]>(() => {
  if (!dbMenuResponse.value) return [[], []]
  return dbMenuResponse.value.map(group => processMenuItems(group))
})

// Mapeo plano para el buscador global de la aplicación
const groups = computed(() => [{
  id: 'links',
  etiqueta: 'Go to',
  items: menuItems.value.flat().map((item) => {
    const { chip, children, type, defaultOpen, onSelect, ...validProps } = item

    return {
      ...validProps,
      id: item.direccion?.toString() || item.etiqueta,
      chip: typeof chip === 'object' ? chip : undefined
    }
  })
},
{
  id: 'code',
  etiqueta: 'Code',
  items: [{
    id: 'source',
    label: 'View page source',
    icon: 'i-lucide-github',
    to: `https://github.com/blob/main/app/pages${route.path === '/' ? '/index' : route.path}.vue`,
    target: '_blank'
  }]
}])
</script>
