// Permisos de los formularios de las páginas dinámicas (bloque form-fields).
// Se usa igual en el cliente (qué botones se ven) y en el servidor (qué escrituras se aceptan).

/** Actividades (ACTVT) de los formularios. '*' en el rol concede todas. */
export const FORM_ACTIVITY = {
  create: '01',
  update: '02',
  display: '03',
  delete: '04'
} as const

export type FormActivity = typeof FORM_ACTIVITY[keyof typeof FORM_ACTIVITY]

interface AuthorizationLike {
  object: string
  fields?: Record<string, unknown>
}

/** Misma regla que checkAuthority: objeto, actividad (o '*') y filtros organizacionales. */
export function matchesAuthority(
  authorizations: readonly AuthorizationLike[] | null | undefined,
  objectName: string,
  activity: string,
  orgFilters?: Record<string, string>
): boolean {
  const authObject = authorizations?.find(auth => auth.object === objectName)
  if (!authObject?.fields) return false

  const activities = authObject.fields.ACTVT
  if (!Array.isArray(activities) || (!activities.includes(activity) && !activities.includes('*'))) {
    return false
  }

  for (const [fieldName, requiredValue] of Object.entries(orgFilters ?? {})) {
    const allowedValues = authObject.fields[fieldName]
    if (!Array.isArray(allowedValues)) return false
    if (!allowedValues.includes(requiredValue) && !allowedValues.includes('*')) return false
  }

  return true
}

/** El meta de una página puede llegar como objeto o como texto JSON. */
function parseMeta(meta: unknown): Record<string, unknown> {
  if (typeof meta === 'string') {
    try {
      const parsed = JSON.parse(meta || '{}')
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
  return meta && typeof meta === 'object' ? meta as Record<string, unknown> : {}
}

/**
 * ¿Tiene el usuario esta actividad sobre el objeto de autorización de la página (obj_req + var_req)?
 * Las páginas antiguas sin obj_req se comprueban contra el objeto ADMIN.
 */
export function hasPageActivity(
  authorizations: readonly AuthorizationLike[] | null | undefined,
  meta: unknown,
  activity: FormActivity
): boolean {
  const parsed = parseMeta(meta)
  const objReq = typeof parsed.obj_req === 'string' && parsed.obj_req ? parsed.obj_req : 'ADMIN'
  const varReq = typeof parsed.var_req === 'string' && parsed.var_req ? { FIELD: parsed.var_req } : undefined
  return matchesAuthority(authorizations, objReq, activity, varReq)
}

/** Botones que se muestran en los formularios de una página. */
export function getFormPermissions(authorizations: readonly AuthorizationLike[] | null | undefined, meta: unknown) {
  return {
    create: hasPageActivity(authorizations, meta, FORM_ACTIVITY.create),
    update: hasPageActivity(authorizations, meta, FORM_ACTIVITY.update),
    delete: hasPageActivity(authorizations, meta, FORM_ACTIVITY.delete)
  }
}
