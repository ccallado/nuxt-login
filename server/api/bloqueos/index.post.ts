// Bloqueo de edición: un formulario que pasa a modo edición bloquea su registro para las demás sesiones.
// Si otra sesión ya lo tiene, error 423 con el usuario, la sesión y desde cuándo (data.bloqueo).
import { z } from 'zod'
import { FORM_ACTIVITY } from '#shared/utils/form-permissions'

const bodySchema = z.object({
  tabla: z.string().trim().min(1).max(63),
  clave: z.string().trim().min(1).max(255)
})

export default defineEventHandler(async (event) => {
  const body = bodySchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, message: 'Indica la tabla y la clave del registro.' })
  const { tabla, clave } = body.data

  // Solo quien puede modificar registros de esa tabla desde un formulario puede bloquearlos.
  const user = await requireTableAccess(event, tabla, { activity: FORM_ACTIVITY.update })
  const bloqueo = await bloquear({ tabla, clave, propietario: propietarioDe(user), tipo: 'edicion', motivo: 'Edición en formulario' })
  return { id: bloqueo.id, tabla: bloqueo.tabla, clave: bloqueo.clave, expira: bloqueo.expiraAt, duracion: DURACION_BLOQUEO.edicion }
})
