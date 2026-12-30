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

const open = ref(false)
// Barra lateral plegada o no: en una cookie para que el servidor pinte lo mismo que el navegador
// (con localStorage el servidor no lo sabía y la hidratación no coincidía).
const collapsedCookie = useCookie<boolean | null>('sidebarCollapsed', { default: () => null, maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
const hadCollapsedCookie = collapsedCookie.value !== null
const collapsed = ref(collapsedCookie.value ?? true)
const { checkAuthority } = useSAPAuth()

// Proporcionamos el estado del sidebar a las páginas hijas
provide('sidebarCollapsed', collapsed)
const toggleSidebar = () => {
  collapsed.value = !collapsed.value
}
provide('toggleSidebar', toggleSidebar)

watch(collapsed, (newVal) => {
  collapsedCookie.value = newVal
})

const onToggleSidebarEvent = () => {
  collapsed.value = !collapsed.value
}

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

  // Preferencia guardada antes en localStorage: se aplica una vez, ya hidratada la página, y pasa a la cookie.
  if (!hadCollapsedCookie) {
    const legacy = localStorage.getItem('sidebarCollapsed')
    if (legacy !== null) collapsed.value = legacy === 'true'
    localStorage.removeItem('sidebarCollapsed')
  }

  // Escuchar evento para togglear el sidebar desde las páginas
  window.addEventListener('toggle-sidebar', onToggleSidebarEvent)
})

onUnmounted(() => {
  if (intervalId) {
    clearInterval(intervalId)
    intervalId = null
    if (import.meta.dev) {
      console.log('🧹 [LAYOUT] Temporizador de sesiones destruido.')
    }
  }
  window.removeEventListener('toggle-sidebar', onToggleSidebarEvent)
})
// El servidor ya devuelve solo los elementos visibles para el usuario (o, sin sesión, los que no tienen objeto).
// Al hidratar se usa el menú que ya pintó el servidor (si no, el navegador empieza con el menú vacío y no
// coincide con el HTML); en cualquier otro momento se pide de nuevo, para no quedarse con un menú viejo.
const { data: dbMenuResponse, refresh: refreshMenu } = await useFetch<CustomNavigationItem[][]>('/api/admin/menu-items', {
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined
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

      // Un padre sin URL propia con un solo hijo visible no aporta nada: se muestra el hijo en su lugar
      // (con el icono del padre si el hijo no tiene). Con URL propia el padre se queda, porque es una página.
      const [unicoHijo] = processedItem.children
      if (!item.to && processedItem.children.length === 1 && unicoHijo) {
        return [{ ...unicoHijo, icon: unicoHijo.icon || processedItem.icon }]
      }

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

// Buscador (Ctrl+K): todas las páginas del menú que el usuario puede ver, también las de los submenús
// (menuItems ya viene filtrado por autorización). Cada una lleva como sufijo dónde está en el menú.
// Un padre sin URL propia no se repite: processMenuItems le pone la de su primer hijo, que ya sale.
interface EntradaBuscador {
  id: string
  label: string
  suffix?: string
  icon?: string
  to: NavigationMenuItem['to']
  onSelect?: NavigationMenuItem['onSelect']
}

function urlsDe(items: NavigationMenuItem[]): Set<string> {
  return new Set(items.flatMap(item => [...(item.to ? [String(item.to)] : []), ...urlsDe(item.children ?? [])]))
}

function paginasDelMenu(items: NavigationMenuItem[], ruta: string[] = []): EntradaBuscador[] {
  return items.flatMap((item) => {
    const label = String(item.label ?? '')
    const hijos = item.children ?? []
    const propias: EntradaBuscador[] = []
    const urlDeUnHijo = hijos.length > 0 && urlsDe(hijos).has(String(item.to))
    if (item.to && !urlDeUnHijo) {
      propias.push({
        id: String(item.to),
        label,
        suffix: ruta.length ? ruta.join(' › ') : undefined,
        icon: item.icon,
        to: item.to,
        onSelect: item.onSelect
      })
    }
    return [...propias, ...paginasDelMenu(hijos, [...ruta, label])]
  })
}

const groups = computed(() => {
  const vistas = new Set<string>()
  const paginas = paginasDelMenu(menuItems.value.flat()).filter((pagina) => {
    if (vistas.has(pagina.id)) return false
    vistas.add(pagina.id)
    return true
  })
  return [{ id: 'paginas', label: 'Ir a', items: paginas }]
})
</script>
