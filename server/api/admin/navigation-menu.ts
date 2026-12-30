import { asc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { navigationMenu } from '#server/db/schema'

const menuItemSchema = z.object({
  etiqueta: z.string().trim().min(1).max(255),
  icon: z.string().trim().max(255).transform(value => value || null).nullable(),
  direccion: z.string().trim().max(2048).transform(value => value || null).nullable(),
  objReq: z.string().trim().max(255).transform(value => value || null).nullable(),
  actReq: z.string().trim().max(255).transform(value => value || null).nullable(),
  varReq: z.string().trim().max(255).transform(value => value || null).nullable(),
  parentId: z.number().int().positive().nullable(),
  isGroupTwo: z.boolean(),
  displayOrder: z.number().int()
})

const updateSchema = menuItemSchema.extend({
  id: z.number().int().positive()
})

async function requireMenuAdmin(event: Parameters<typeof getUserSession>[0]) {
  const session = await getUserSession(event)
  if (!session.user) {
    throw createError({ statusCode: 401, message: 'No autenticado' })
  }

  const adminAuthorization = session.user.authorizations?.find(auth => auth.object === 'ADMIN')
  const activities = adminAuthorization?.fields.ACTVT
  if (!Array.isArray(activities) || (!activities.includes('01') && !activities.includes('*'))) {
    throw createError({ statusCode: 403, message: 'No tienes permiso para editar el menú.' })
  }
}

function getDescendantIds(
  items: Array<{ id: number, parentId: number | null }>,
  parentId: number
) {
  const descendants = new Set<number>()
  const parents = [parentId]

  while (parents.length > 0) {
    const currentParentId = parents.pop()!
    for (const item of items) {
      if (item.parentId === currentParentId && !descendants.has(item.id)) {
        descendants.add(item.id)
        parents.push(item.id)
      }
    }
  }

  return descendants
}

export default defineEventHandler(async (event) => {
  await requireMenuAdmin(event)
  const { user } = await requireUserSession(event)

  const method = getMethod(event)

  if (method === 'GET') {
    return await db.select()
      .from(navigationMenu)
      .orderBy(asc(navigationMenu.displayOrder), asc(navigationMenu.id))
  }

  if (method === 'POST') {
    const parsed = menuItemSchema.safeParse(await readBody(event))
    if (!parsed.success) {
      throw createError({ statusCode: 400, message: 'Los datos del elemento de menú no son válidos.' })
    }

    const parent = parsed.data.parentId === null
      ? null
      : await db.select({ id: navigationMenu.id, isGroupTwo: navigationMenu.isGroupTwo })
          .from(navigationMenu)
          .where(eq(navigationMenu.id, parsed.data.parentId))
          .then(rows => rows[0] ?? null)

    if (parsed.data.parentId !== null && !parent) {
      throw createError({ statusCode: 400, message: 'El elemento superior seleccionado no existe.' })
    }

    return await conBloqueo(user, 'navigation_menu', null, tx => tx.insert(navigationMenu)
      .values({
        ...parsed.data,
        isGroupTwo: parent?.isGroupTwo ?? parsed.data.isGroupTwo
      })
      .returning())
  }

  if (method === 'PUT') {
    const parsed = updateSchema.safeParse(await readBody(event))
    if (!parsed.success) {
      throw createError({ statusCode: 400, message: 'Los datos del elemento de menú no son válidos.' })
    }

    const { id, ...values } = parsed.data
    const items = await db.select({
      id: navigationMenu.id,
      parentId: navigationMenu.parentId,
      isGroupTwo: navigationMenu.isGroupTwo
    }).from(navigationMenu)

    if (!items.some(item => item.id === id)) {
      throw createError({ statusCode: 404, message: 'No se encontró el elemento de menú.' })
    }

    const descendants = getDescendantIds(items, id)
    if (values.parentId === id || (values.parentId !== null && descendants.has(values.parentId))) {
      throw createError({ statusCode: 400, message: 'Un elemento no puede depender de sí mismo ni de uno de sus descendientes.' })
    }

    const parent = values.parentId === null
      ? null
      : items.find(item => item.id === values.parentId)

    if (values.parentId !== null && !parent) {
      throw createError({ statusCode: 400, message: 'El elemento superior seleccionado no existe.' })
    }

    const isGroupTwo = parent?.isGroupTwo ?? values.isGroupTwo
    // Se bloquea el elemento y sus descendientes (también cambian).
    const clavesMenu = [id, ...descendants].map(String)
    const [updatedItem] = await conBloqueo(user, 'navigation_menu', clavesMenu, trx => trx.transaction(async (tx) => {
      const updated = await tx.update(navigationMenu)
        .set({ ...values, isGroupTwo })
        .where(eq(navigationMenu.id, id))
        .returning()

      if (descendants.size > 0) {
        await tx.update(navigationMenu)
          .set({ isGroupTwo })
          .where(inArray(navigationMenu.id, [...descendants]))
      }

      return updated
    }))

    return updatedItem
  }

  if (method === 'DELETE') {
    const id = Number(getQuery(event).id)
    if (!Number.isSafeInteger(id) || id < 1) {
      throw createError({ statusCode: 400, message: 'El identificador del menú no es válido.' })
    }

    const [item] = await db.select({ id: navigationMenu.id })
      .from(navigationMenu)
      .where(eq(navigationMenu.id, id))
      .limit(1)

    if (!item) {
      throw createError({ statusCode: 404, message: 'No se encontró el elemento de menú.' })
    }

    const [child] = await db.select({ id: navigationMenu.id })
      .from(navigationMenu)
      .where(eq(navigationMenu.parentId, id))
      .limit(1)

    if (child) {
      throw createError({ statusCode: 409, message: 'Mueve o elimina primero los elementos dependientes.' })
    }

    await conBloqueo(user, 'navigation_menu', String(id), tx => tx.delete(navigationMenu).where(eq(navigationMenu.id, id)))
    return { success: true }
  }

  throw createError({ statusCode: 405, message: 'Método no permitido.' })
})
