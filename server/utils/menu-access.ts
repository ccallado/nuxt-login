import type { User } from '#auth-utils'
import type { navigationMenu } from '#server/db/schema'

export type MenuRow = typeof navigationMenu.$inferSelect

/**
 * Un elemento del menú sin objeto de autorización lo ve todo el mundo, también sin sesión.
 * Con objeto, hace falta sesión y esa autorización (actividad por defecto 03).
 */
export function canSeeMenuItem(user: User | null | undefined, item: Pick<MenuRow, 'objReq' | 'actReq' | 'varReq'>) {
  if (!item.objReq) return true
  if (!user) return false
  return hasAuthority(user, item.objReq, item.actReq || '03', item.varReq ? { FIELD: item.varReq } : undefined)
}

/** Quita las barras finales; la raíz sigue siendo '/'. */
export function normalizeMenuPath(path: string | null | undefined) {
  if (!path) return ''
  return path.replace(/\/+$/, '') || '/'
}
