import { asc } from 'drizzle-orm'
import { navigationMenu } from '#server/db/schema'
import type { MenuRow } from '#server/utils/menu-access'

const HOME = { direccion: '/', etiqueta: 'Página Inicial' }

/**
 * Destino del botón "Volver atrás" según el menú lateral (navigation_menu):
 *
 * 1. Se sube al padre del elemento de la página actual.
 * 2. Si el padre tiene URL, ese es el destino. Si no tiene, se usa la del primer hijo
 *    (o nieto…) que el usuario tenga autorizado, como hace el menú al pulsar un padre sin URL.
 * 3. Si no sale ninguna URL, o es la misma página en la que estoy, se sube otro nivel
 *    (abuelo, bisabuelo…) y se repite el paso 2.
 * 4. Si se acaba el árbol, se vuelve a la Página Inicial.
 *
 * Los elementos que el usuario no puede ver en el menú, y sus hijos, no cuentan.
 * Solo se usan rutas internas (las URLs externas del menú se ignoran).
 */
export default defineEventHandler(async (event) => {
  const currentPath = normalizeMenuPath(String(getQuery(event).path || ''))
  if (!currentPath) return { direccion: null, etiqueta: null }

  const { user } = await getUserSession(event)

  try {
    const allItems = await db.select().from(navigationMenu).orderBy(asc(navigationMenu.displayOrder), asc(navigationMenu.id))
    const visibleItems = allItems.filter(item => canSeeMenuItem(user, item))
    const byId = new Map(visibleItems.map(item => [item.id, item]))

    const internalUrl = (item: MenuRow) => {
      const url = normalizeMenuPath(item.direccion)
      return url.startsWith('/') ? url : ''
    }

    // Primera URL interna entre los hijos visibles (en orden del menú), bajando por los submenús.
    const firstChildUrl = (parentId: number, seen: Set<number>): MenuRow | null => {
      for (const child of visibleItems.filter(item => item.parentId === parentId)) {
        if (seen.has(child.id)) continue
        seen.add(child.id)
        if (internalUrl(child)) return child
        const nested = firstChildUrl(child.id, seen)
        if (nested) return nested
      }
      return null
    }

    // Elemento de la página actual (aunque no se vea en el menú, el usuario ya está en ella):
    // si la URL se repite, el que cuelga de un padre (el más específico).
    const current = allItems
      .filter(item => normalizeMenuPath(item.direccion) === currentPath)
      .sort((a, b) => Number(a.parentId === null) - Number(b.parentId === null))[0]

    let ancestorId = current?.parentId ?? null
    const visited = new Set<number>()

    while (ancestorId !== null && !visited.has(ancestorId)) {
      visited.add(ancestorId)
      const ancestor = byId.get(ancestorId)
      // Un antecesor que el usuario no ve (ni sus hijos) no sirve como destino: seguimos subiendo.
      if (!ancestor) {
        ancestorId = allItems.find(item => item.id === ancestorId)?.parentId ?? null
        continue
      }

      const target = internalUrl(ancestor) ? ancestor : firstChildUrl(ancestor.id, new Set())
      if (target && internalUrl(target) !== currentPath) {
        return { direccion: internalUrl(target), etiqueta: target.etiqueta }
      }

      ancestorId = ancestor.parentId
    }

    return HOME
  } catch (error) {
    console.error('❌ Error al obtener menú padre:', error)
    return HOME
  }
})
