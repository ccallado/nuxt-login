// server/api/pages/[...slug].get.ts
// import { db } from '~/server/database/db'
import { pages } from '../../db/schema'
import { eq } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  const user = await requireSessionUser(event)

  // 1. Forzar a que la respuesta del servidor sea estrictamente un JSON
  setHeader(event, 'Content-Type', 'application/json')

  const rawSlug = getRouterParam(event, 'slug')

  if (!rawSlug) {
    throw createError({ statusCode: 400, message: 'Slug requerido por el servidor.' })
  }

  // Limpiar barras iniciales o finales (ej: "/propiedadess/" -> "propiedadess")
  const cleanSlug = rawSlug.replace(/^\/+|\/+$/g, '')

  try {
    // 2. Consulta directa a PostgreSQL a través del ORM Drizzle
    const [page] = await db
      .select()
      .from(pages)
      .where(eq(pages.slug, cleanSlug))
      .limit(1)

    // Si la consulta en Postgres no arroja resultados
    if (!page) {
      throw createError({
        statusCode: 404,
        message: `La interfaz con el slug '${cleanSlug}' no existe en PostgreSQL.`
      })
    }

    // 3. Misma comprobación de permisos (obj_req/act_req/var_req) que el middleware del cliente
    if (!canOpenPage(user, page.meta ?? null)) {
      throw createError({ statusCode: 403, message: 'No tienes permiso para ver esta página.' })
    }

    // 4. Devolvemos el registro limpio (Drizzle row object)
    return page
  } catch (error) {
    const err = errorInfo(error)
    console.error('❌ Error crítico en Drizzle:', err.message)
    throw createError({
      statusCode: err.statusCode || 500,
      message: err.message || 'Error al conectar con la base de datos Postgres.'
    })
  }
})
