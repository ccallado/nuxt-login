import { navigationMenu, userSessions } from '#server/db/schema'
import { asc, count } from 'drizzle-orm'

interface MenuNode {
  label: string
  icon?: string
  to?: string
  objReq?: string
  actReq?: string
  varReq?: string
  badge?: number
  children?: MenuNode[]
  type?: 'trigger'
  defaultOpen?: boolean
}

// Público (ver server/middleware/session-verifier.ts): sin sesión solo devuelve los elementos sin objeto.
export default defineEventHandler(async (event) => {
  const { user } = await getUserSession(event)

  try {
    const rawDbItems = await db.select().from(navigationMenu).orderBy(asc(navigationMenu.displayOrder))
    const visibleItems = rawDbItems.filter(item => canSeeMenuItem(user, item))

    // El contador de sesiones solo se calcula para usuarios con sesión.
    const totalSesiones = user
      ? (await db.select({ total: count() }).from(userSessions))[0]?.total ?? 0
      : undefined

    // Árbol de elementos (recursivo para submenús). Si el padre no es visible, tampoco sus hijos.
    // Un elemento sin URL y sin hijos visibles no lleva a ningún sitio: se omite.
    const buildTree = (parentId: number | null, isGroupTwoBlock: boolean): MenuNode[] => {
      return visibleItems
        .filter(item => item.parentId === parentId && item.isGroupTwo === isGroupTwoBlock)
        .flatMap((item): MenuNode[] => {
          const node: MenuNode = {
            label: item.etiqueta,
            icon: item.icon || undefined,
            to: item.direccion || undefined,
            objReq: item.objReq || undefined,
            actReq: item.actReq || undefined,
            varReq: item.varReq || undefined,
            // Si es el enlace de sesiones, le inyectamos el contador en vivo
            badge: item.direccion === '/admin/settings/sesiones' ? totalSesiones : undefined
          }

          const hijos = buildTree(item.id, isGroupTwoBlock)
          if (!item.direccion && hijos.length === 0) return []
          if (hijos.length > 0) {
            node.children = hijos
            node.type = 'trigger' // Requerido por Nuxt UI para menús desplegables
            node.defaultOpen = true
          }

          return [node]
        })
    }

    // Las dos matrices ([][]) de la barra lateral: bloque superior e inferior.
    return [buildTree(null, false), buildTree(null, true)]
  } catch (error) {
    throw createError({ statusCode: 500, message: error instanceof Error ? error.message : 'Error al leer el menú.' })
  }
})
