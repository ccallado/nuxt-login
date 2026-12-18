import { eq, sql } from 'drizzle-orm'
import { userSessions, users } from '#server/db/schema'
import { cleanupInactiveSessions } from '~~/server/utils/cleanup-inactive-sessions'

export default defineEventHandler(async (event) => {
  // 1. CONTROL DE ACCESO
  const config = useRuntimeConfig()
  const intervaloExpiracion = config.public.intervaloSesionesInactivas
  const method = getMethod(event)

  // 📋 MÉTODO GET: Listar dispositivos activos con Drizzle ORM estricto
  if (method === 'GET') {
    // Lista las sesiones de todos los usuarios: solo administradores.
    await requireAdmin(event, 'No tienes permiso para gestionar sesiones.')
    await cleanupInactiveSessions(intervaloExpiracion)

    // 👑 3. CONSULTA RELACIONAL ADAPTADA A SESSIONS-COMP.VUE
    // Mapeamos tus columnas reales de Drizzle hacia las llaves que espera tu frontend
    return await db
      .select({
        // Campos de la Sesión
        sesionId: userSessions.id,
        dispositivo: userSessions.device, // userSessions.device ➔ dispositivo
        direccionIp: userSessions.ipAddress, // userSessions.ipAddress ➔ direccionIp
        sesionCreadaEn: sql<number>`(EXTRACT(EPOCH FROM (${userSessions.createdAt} AT TIME ZONE current_setting('TimeZone'))) * 1000)::double precision`,
        sesionModificadaA: sql<number>`(EXTRACT(EPOCH FROM (${userSessions.modifiedAt} AT TIME ZONE current_setting('TimeZone'))) * 1000)::double precision`,

        // Campos del Usuario Relacionado
        usuarioId: users.id,
        usuarioName: users.name,
        usuarioEmail: users.email,
        usuarioNombreReal: users.nombre,
        usuarioAvatar: users.avatar,
        permisosActualizadosEn: users.authUpdatedAt
      })
      .from(userSessions)
      // Unimos las tablas comparando la Clave Foránea mediante eq()
      .innerJoin(users, eq(userSessions.userId, users.id))
  }

  // ❌ MÉTODO DELETE: Cerrar sesión manualmente
  if (method === 'DELETE') {
    const { targetSessionId } = await readBody(event)

    if (!targetSessionId) {
      throw createError({ statusCode: 400, message: 'Falta el ID de la sesión' })
    }

    // Cualquier usuario puede cerrar su propia sesión (logout); las de otros, solo un administrador.
    const user = await requireSessionUser(event)
    if (targetSessionId !== user.sessionId) {
      await requireAdmin(event, 'No tienes permiso para gestionar sesiones.')
    }

    await db
      .delete(userSessions)
      .where(eq(userSessions.id, targetSessionId))

    return { success: true, message: 'Sesión cerrada correctamente' }
  }

  throw createError({ statusCode: 405, message: 'Método no permitido.' })
})
