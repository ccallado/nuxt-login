<script setup lang="ts">
import type { BreadcrumbItem, NavigationMenuItem } from '@nuxt/ui'

interface BreadcrumbMenuItem extends NavigationMenuItem {
  objReq?: string
  actReq?: string
  varReq?: string
  children?: BreadcrumbMenuItem[]
}

interface MenuPathMatch {
  path: BreadcrumbMenuItem[]
  exact: boolean
  pathLength: number
}

const props = defineProps<{
  currentLabel?: string
  fallbackLabel?: string
}>()

const route = useRoute()
const { checkAuthority } = useSAPAuth()
const { data: navigationMenu } = await useFetch<BreadcrumbMenuItem[][]>('/api/admin/menu-items')

function findMenuPath(
  items: BreadcrumbMenuItem[],
  currentPath: string,
  ancestors: BreadcrumbMenuItem[] = [],
  bestMatch?: MenuPathMatch
): MenuPathMatch | undefined {
  for (const item of items) {
    const hasNoRestrictions = !item.objReq && !item.actReq && !item.varReq
    const isAuthorized = hasNoRestrictions || checkAuthority(
      item.objReq ?? '',
      item.actReq ?? '',
      item.varReq ? { FIELD: item.varReq } : undefined
    )

    if (!isAuthorized) continue

    const itemPath = typeof item.to === 'string'
      ? item.to.replace(/\/+$/, '') || '/'
      : ''
    const exact = itemPath === currentPath
    const matchesRoute = exact || (
      itemPath !== '/'
      && !itemPath.startsWith('http')
      && currentPath.startsWith(`${itemPath}/`)
    )
    const path = [...ancestors, item]

    if (matchesRoute) {
      const isBetterMatch = !bestMatch
        || (exact && !bestMatch.exact)
        || (exact === bestMatch.exact && itemPath.length > bestMatch.pathLength)
        || (
          exact === bestMatch.exact
          && itemPath.length === bestMatch.pathLength
          && exact
          && path.length > bestMatch.path.length
        )

      if (isBetterMatch) {
        bestMatch = { path, exact, pathLength: itemPath.length }
      }
    }

    if (item.children?.length) {
      bestMatch = findMenuPath(item.children, currentPath, path, bestMatch)
    }
  }

  return bestMatch
}

function normalizePath(to: unknown) {
  return typeof to === 'string' ? to.replace(/\/+$/, '') || '/' : ''
}

/** URL interna de una entrada; si no tiene, la de su primer hijo con URL (como hace el menú al pulsarla). */
function itemUrl(item: BreadcrumbMenuItem): string {
  const own = normalizePath(item.to)
  if (own) return own.startsWith('/') ? own : ''
  for (const child of item.children ?? []) {
    const url = itemUrl(child)
    if (url) return url
  }
  return ''
}

function getFallbackLabel() {
  if (props.currentLabel) return props.currentLabel
  if (props.fallbackLabel) return props.fallbackLabel
  if (typeof route.meta.title === 'string') return route.meta.title

  return route.path
    .split('/')
    .filter(Boolean)
    .at(-1)
    ?.replace(/[-_]/g, ' ')
    .replace(/\b\w/g, character => character.toUpperCase())
}

const items = computed<BreadcrumbItem[]>(() => {
  const currentPath = route.path.replace(/\/+$/, '') || '/'
  const homeLabel = 'Página Inicial'

  if (currentPath === '/') {
    return [{ label: props.currentLabel || homeLabel }]
  }

  const bestMatch = navigationMenu.value
    ?.map(group => findMenuPath(group, currentPath))
    .filter((match): match is MenuPathMatch => Boolean(match))
    .reduce<MenuPathMatch | undefined>((best, match) => {
      if (!best) return match
      if (match.exact !== best.exact) return match.exact ? match : best
      if (match.pathLength !== best.pathLength) {
        return match.pathLength > best.pathLength ? match : best
      }
      return match.exact && match.path.length > best.path.length ? match : best
    }, undefined)

  const menuPath = bestMatch?.path.filter((item) => {
    const itemPath = typeof item.to === 'string' ? item.to : ''
    return itemPath !== '/'
      && !itemPath.startsWith('http')
      && item.label?.toLowerCase() !== 'home'
  }) ?? []

  // Quita entradas repetidas (mismo padre y página con la misma URL). Las entradas sin URL propia
  // (Configuración, Páginas…) se mantienen como niveles del menú, salvo que el siguiente se llame igual.
  const breadcrumbPath = menuPath.filter((item, index) => {
    const itemPath = normalizePath(item.to)
    if (!itemPath) return item.label !== menuPath[index + 1]?.label
    const previousItem = menuPath[index - 1]
    const previousPath = normalizePath(previousItem?.to)

    return itemPath !== previousPath
      || (itemPath === currentPath && item.label !== previousItem?.label)
  })
  const breadcrumbs: BreadcrumbItem[] = [{ label: homeLabel, to: '/' }]

  for (const [index, item] of breadcrumbPath.entries()) {
    const url = itemUrl(item)
    // Sin enlace si lleva a la página en la que ya estamos.
    const itemPath = url === currentPath ? '' : url
    const isCurrentItem = bestMatch?.exact && index === breadcrumbPath.length - 1
    const label = isCurrentItem && props.currentLabel
      ? props.currentLabel
      : item.label || getFallbackLabel() || 'Página'

    breadcrumbs.push({
      label,
      ...(!isCurrentItem && itemPath ? { to: itemPath } : {})
    })
  }

  const currentLabel = bestMatch?.exact ? undefined : getFallbackLabel()
  if (currentLabel && breadcrumbs.at(-1)?.label !== currentLabel) {
    breadcrumbs.push({ label: currentLabel })
  }

  if (breadcrumbs.length === 1) {
    breadcrumbs.push({ label: getFallbackLabel() || 'Página' })
  }

  return breadcrumbs
})
</script>

<template>
  <UBreadcrumb :items="items" />
</template>
