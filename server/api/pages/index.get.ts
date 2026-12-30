// server/api/pages/index.get.ts
// import { db } from '~/server/database/db'
import { pages } from '#server/db/schema'
import { asc } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  try {
    // Recuperamos las columnas principales para el listado de control
    const allPages = await db
      .select({
        id: pages.id,
        slug: pages.slug,
        title: pages.title,
        fechaCreacion: pages.fechaCreacion,
        layout: pages.meta
      })
      .from(pages)
      .orderBy(asc(pages.slug)) // por slug: las páginas de una misma sección quedan juntas

    return {
      success: true,
      data: allPages
    }
  } catch (error) {
    console.error('Error al listar páginas:', error)
    throw createError({
      statusCode: 500,
      message: 'No se pudo cargar el listado de páginas.'
    })
  }
})
