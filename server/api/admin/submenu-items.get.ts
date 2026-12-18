// server/api/admin/submenu-items.get.ts
import { sql } from 'drizzle-orm'
// import { db } from '../../database/db'

// Fila del submenú tal como la devuelve la consulta (alias sin comillas: Postgres los pasa a minúsculas).
interface SubmenuRow {
  id: number
  label: string
  icon: string | null
  to: string | null
  exact: boolean
  objreq: string | null
  actreq: string | null
  varreq: string | null
  is_group_two: boolean
  parentid: number | null
}

type SubmenuNode = SubmenuRow & { children: SubmenuNode[] }

export default defineEventHandler(async (event) => {
  setHeader(event, 'Content-Type', 'application/json')

  const query = getQuery(event)
  const currentPath = query.path as string

  if (!currentPath) {
    return [[], []]
  }

  // Función interna para descargar tanto las pestañas principales como sus subelementos (hijos)
  async function fetchMenuTree(path: string): Promise<SubmenuRow[]> {
    // 1. Localizamos primero el ID del menú raíz (ej: '/admin/settings')
    const parentLookup = await db.execute(sql`
      WITH RECURSIVE ancestors (id, parent_id, depth, visited) AS (
        SELECT menu.id, menu.parent_id, 0, ARRAY[menu.id]
        FROM "navigation_menu" AS menu
        WHERE menu.direccion = ${path}

        UNION ALL

        SELECT parent.id, parent.parent_id, ancestors.depth + 1, ancestors.visited || parent.id
        FROM "navigation_menu" AS parent
        JOIN ancestors ON parent.id = ancestors.parent_id
        WHERE NOT parent.id = ANY(ancestors.visited)
      )
      SELECT ancestor.id
      FROM ancestors AS ancestor
      WHERE EXISTS (
        SELECT 1
        FROM "navigation_menu" AS child
        WHERE child.parent_id = ancestor.id
      )
      ORDER BY ancestor.depth ASC, ancestor.id ASC
      LIMIT 1
    `)
    // console.log({ path })
    // console.log({ parentLookup })
    const parentRows = parentLookup
    const rootId = Number(parentRows[0]?.id)
    if (!Number.isFinite(rootId)) return []

    // 2. CONSULTA EN CASCADA COMPLETA:
    // Seleccionamos las pestañas que cuelgan del nodo raíz O que cuelgan de un hijo del nodo raíz
    const result = await db.execute(sql`
      SELECT
        id, etiqueta as label, icon, direccion as to, true as exact, obj_req as objReq, act_req as actReq, var_req as varReq, is_group_two, parent_id as parentid
      FROM "navigation_menu"
      WHERE parent_id = ${rootId}
         OR parent_id IN (SELECT id FROM "navigation_menu" WHERE parent_id = ${rootId})
      ORDER BY display_order ASC
    `)

    return result as unknown as SubmenuRow[]
  }
  try {
    let lookupPath = currentPath.replace(/\/+$/, '')
    let rawItems: SubmenuRow[] = []

    while (lookupPath) {
      rawItems = await fetchMenuTree(lookupPath)
      if (rawItems.length > 0) break

      const lastSlashIdx = lookupPath.lastIndexOf('/')
      if (lastSlashIdx <= 0) break
      lookupPath = lookupPath.substring(0, lastSlashIdx)
    }

    if (rawItems.length === 0) return [[], []]

    // Misma regla que el menú lateral (server/utils/menu-access.ts): sin objeto se ve siempre;
    // con objeto hace falta la autorización. Si un elemento no se ve, tampoco sus hijos.
    const { user } = await getUserSession(event)
    const hiddenIds = new Set(rawItems
      .filter(item => !canSeeMenuItem(user, { objReq: item.objreq, actReq: item.actreq, varReq: item.varreq }))
      .map(item => item.id))
    rawItems = rawItems.filter(item => !hiddenIds.has(item.id) && !(item.parentid !== null && hiddenIds.has(item.parentid)))

    // 3. 👑 CONSTRUCCIÓN DINÁMICA DEL ÁRBOL RECURSIVO (JS)
    const menuMap = new Map<number, SubmenuNode>()
    const processedTree: SubmenuNode[] = []

    // Mapeamos temporalmente todos los registros inicializando su array de hijos vacío
    rawItems.forEach((item) => {
      // console.log({ item })
      menuMap.set(item.id, { ...item, children: [] })
    })
    // console.log({ menuMap })
    // Recorremos el mapa para anidar el registro 15 dentro del 16 si coincide el parentId
    rawItems.forEach((item) => {
      // console.log({ item })
      const mappedItem = menuMap.get(item.id)!
      const pId = item.parentid

      // Si el elemento tiene un padre en este grupo (que no es la raíz global), va a su sub-array

      if (pId && menuMap.has(pId)) {
        menuMap.get(pId)!.children.push(mappedItem)
      } else {
        // Si no tiene padre en esta tanda, es una pestaña principal de primer nivel
        processedTree.push(mappedItem)
        // console.log({ processedTree })
      }
    })
    // 3. Clasificamos las filas en los dos grupos que exige Nuxt UI (Menú superior y Menú inferior/Documentación)
    const grupoUno = processedTree.filter(r => r.is_group_two === false)
    const grupoDos = processedTree.filter(r => r.is_group_two === true)

    return [grupoUno, grupoDos]
  } catch (error) {
    const err = errorInfo(error)
    console.error('❌ Error al descargar submenú dinámico:', err.message)
    return [[], []] // Fallback seguro
  }
})
