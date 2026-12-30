// Bloqueos de registros (tabla bloqueos), al estilo de los bloqueos de SAP (SM12).
//
// Toda modificación de un registro pasa por aquí: se leen los bloqueos de la tabla, si nadie más tiene el registro
// se anota el bloqueo, se hace la modificación y se borra el bloqueo (conBloqueo). Mientras un formulario está en
// modo edición, el registro queda bloqueado para las demás sesiones (bloqueo de tipo 'edicion', /api/bloqueos).
//
// Clave: la clave primaria del registro (las compuestas, con sus partes unidas por '|', ver claveRegistro).
// Con '*' al final bloquea todos los registros cuya clave empieza por lo anterior:
//   'CLI-001'  → ese registro          '7|*' → todos los de la clave compuesta que empieza por 7
//   'CLI-0*'   → CLI-001, CLI-002…      '*'   → toda la tabla
// El dueño de un bloqueo es la ventana (pestaña) del navegador dentro de su sesión (user_sessions): otra ventana,
// aunque sea de la misma sesión, recibe el aviso de quién lo tiene, en qué sesión y desde cuándo. La ventana llega en
// la cabecera x-ventana (app/plugins/ventana.client.ts). Al cerrarse o caducar la sesión, sus bloqueos se borran solos.
import type { User } from '#auth-utils'
import { and, eq, inArray, lt, sql } from 'drizzle-orm'
import { bloqueos, userSessions } from '#server/db/schema'

export type TipoBloqueo = 'escritura' | 'edicion'

export interface PropietarioBloqueo {
  userId: number | null
  usuario: string
  sessionId: string | null
  ventana: string | null
}

/** Información del bloqueo que impide la modificación (va en el error 423 y en la página de bloqueos). */
export interface InfoBloqueo {
  id: number
  tabla: string
  clave: string
  tipo: string
  usuario: string
  sesion: string | null
  ventana: string | null
  dispositivo: string | null
  ip: string | null
  desde: string
  expira: string
}

/** Segundos que dura un bloqueo si nadie lo renueva ni lo borra (por si el proceso se corta a medias). */
export const DURACION_BLOQUEO: Record<TipoBloqueo, number> = { escritura: 120, edicion: 300 }

const SEPARADOR = '|'
const COMODIN = '*'

/** Clave de un registro con clave primaria compuesta: sus partes unidas por '|' (en el orden de la clave). */
export function claveRegistro(...partes: Array<string | number>) {
  return partes.map(parte => String(parte)).join(SEPARADOR)
}

/** ¿Dos claves de la misma tabla se pisan? Con '*' al final, la clave cubre todas las que empiezan igual. */
export function solapan(a: string, b: string) {
  const comodinA = a.endsWith(COMODIN)
  const comodinB = b.endsWith(COMODIN)
  const prefijoA = comodinA ? a.slice(0, -1) : a
  const prefijoB = comodinB ? b.slice(0, -1) : b
  if (comodinA && comodinB) return prefijoA.startsWith(prefijoB) || prefijoB.startsWith(prefijoA)
  if (comodinA) return b.startsWith(prefijoA)
  if (comodinB) return a.startsWith(prefijoB)
  return a === b
}

const VENTANA = /^[A-Za-z0-9-]{8,64}$/

/** Ventana que hace la petición en curso (cabecera x-ventana), o null fuera de una petición del navegador. */
export function ventanaActual(): string | null {
  try {
    if (typeof useEvent !== 'function') return null
    const valor = getHeader(useEvent(), 'x-ventana')
    return valor && VENTANA.test(valor) ? valor : null
  } catch {
    return null
  }
}

export function propietarioDe(
  user: Pick<User, 'id'> & Partial<Pick<User, 'email' | 'name' | 'nombre' | 'sessionId'>>,
  ventana: string | null = ventanaActual()
): PropietarioBloqueo {
  const nombre = user.nombre && user.nombre !== 'vacío' ? user.nombre : user.name
  return {
    userId: user.id,
    usuario: [nombre, user.email && user.email !== nombre ? `<${user.email}>` : ''].filter(Boolean).join(' ') || `usuario ${user.id}`,
    sessionId: user.sessionId || null,
    ventana: ventana && VENTANA.test(ventana) ? ventana : null
  }
}

const dueño = (bloqueo: { sessionId: string | null, userId: number | null, ventana: string | null }) =>
  `${bloqueo.sessionId ?? `usuario:${bloqueo.userId}`}|${bloqueo.ventana ?? ''}`

/** Navegador y sistema a partir del User-Agent («Chrome · Linux»), para el aviso. */
export function resumenDispositivo(userAgent: string | null | undefined) {
  if (!userAgent) return null
  const navegador = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent) ? 'Safari' : null
  const sistema = /Windows/.test(userAgent)
    ? 'Windows'
    : /Android/.test(userAgent)
      ? 'Android'
      : /iPhone|iPad/.test(userAgent)
        ? 'iOS'
        : /Mac OS X/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent) ? 'Linux' : null
  return [navegador, sistema].filter(Boolean).join(' · ') || userAgent.slice(0, 60)
}

const fechaHora = (value: Date | string) => new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'
}).format(new Date(value))

/** Texto del aviso: quién tiene el registro, en qué sesión y desde cuándo (y si es otra ventana de la propia sesión). */
export function mensajeBloqueo(info: InfoBloqueo, solicitante?: PropietarioBloqueo) {
  const registro = info.clave === COMODIN
    ? `La tabla ${info.tabla} está bloqueada`
    : info.clave.endsWith(COMODIN)
      ? `Los registros ${info.clave} de ${info.tabla} están bloqueados`
      : `El registro ${info.clave} de ${info.tabla} está bloqueado`
  const sesion = [
    info.sesion ? `sesión ${info.sesion.slice(0, 8)}` : null,
    info.dispositivo,
    info.ip ? `IP ${info.ip}` : null
  ].filter(Boolean).join(' · ')
  const accion = info.tipo === 'edicion' ? 'está editando' : 'está modificando'
  const mismaSesion = Boolean(solicitante?.sessionId && solicitante.sessionId === info.sesion)
  const donde = mismaSesion ? ' en otra ventana de tu misma sesión' : ''
  return `${registro}: ${info.usuario}${sesion ? ` (${sesion})` : ''} ${accion}${donde} desde el ${fechaHora(info.desde)}.`
}

async function bloqueosDeTabla(executor: Pick<typeof db, 'select'>, tabla: string): Promise<Array<InfoBloqueo & { userId: number | null, sessionId: string | null }>> {
  const rows = await executor.select({
    bloqueo: bloqueos,
    dispositivo: userSessions.device,
    ip: userSessions.ipAddress
  })
    .from(bloqueos)
    .leftJoin(userSessions, eq(bloqueos.sessionId, userSessions.id))
    .where(eq(bloqueos.tabla, tabla))
  return rows.map(row => ({
    id: row.bloqueo.id,
    tabla: row.bloqueo.tabla,
    clave: row.bloqueo.clave,
    tipo: row.bloqueo.tipo,
    usuario: row.bloqueo.usuario,
    sesion: row.bloqueo.sessionId,
    ventana: row.bloqueo.ventana,
    dispositivo: resumenDispositivo(row.dispositivo),
    ip: row.ip ?? null,
    desde: new Date(row.bloqueo.createdAt).toISOString(),
    expira: new Date(row.bloqueo.expiraAt).toISOString(),
    userId: row.bloqueo.userId,
    sessionId: row.bloqueo.sessionId
  }))
}

function errorBloqueado(info: InfoBloqueo, solicitante: PropietarioBloqueo): never {
  throw createError({ statusCode: 423, message: mensajeBloqueo(info, solicitante), data: { bloqueo: info } })
}

/**
 * Bloquea un registro (o varios, con '*' al final). Si otra sesión tiene un bloqueo que se pisa, error 423 con
 * quién, en qué sesión y desde cuándo. Los bloqueos de la propia sesión no estorban. La lectura de los bloqueos
 * y el alta van en una transacción que se serializa por tabla, para que dos peticiones a la vez no se cuelen.
 */
export async function bloquear(opciones: {
  tabla: string
  clave: string
  propietario: PropietarioBloqueo
  tipo?: TipoBloqueo
  motivo?: string
  segundos?: number
}) {
  const { tabla, clave, propietario, tipo = 'escritura', motivo } = opciones
  if (!clave) throw createError({ statusCode: 400, message: 'Falta la clave del registro que se quiere bloquear.' })
  const segundos = opciones.segundos ?? DURACION_BLOQUEO[tipo]

  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`bloqueos:${tabla}`}))`)
    await tx.delete(bloqueos).where(and(eq(bloqueos.tabla, tabla), lt(bloqueos.expiraAt, sql`NOW()`)))

    const existentes = await bloqueosDeTabla(tx, tabla)
    const conflicto = existentes.find(bloqueo => solapan(bloqueo.clave, clave) && dueño(bloqueo) !== dueño(propietario))
    if (conflicto) errorBloqueado(conflicto, propietario)

    // Un bloqueo de edición que la sesión ya tenía sobre la misma clave se renueva en lugar de duplicarse.
    const mismo = tipo === 'edicion'
      ? existentes.find(bloqueo => bloqueo.tipo === 'edicion' && bloqueo.clave === clave && dueño(bloqueo) === dueño(propietario))
      : undefined
    if (mismo) {
      const [renovado] = await tx.update(bloqueos)
        .set({ expiraAt: sql`NOW() + make_interval(secs => ${segundos})` })
        .where(eq(bloqueos.id, mismo.id))
        .returning()
      return renovado!
    }

    const [nuevo] = await tx.insert(bloqueos).values({
      tabla,
      clave,
      tipo,
      userId: propietario.userId,
      usuario: propietario.usuario,
      sessionId: propietario.sessionId,
      ventana: propietario.ventana,
      motivo: motivo ?? null,
      expiraAt: sql`NOW() + make_interval(secs => ${segundos})`
    }).returning()
    return nuevo!
  })
}

/** Altas sin clave conocida (claves autonuméricas): solo se comprueba que nadie tiene bloqueada toda la tabla. */
export async function comprobarTabla(tabla: string, propietario: PropietarioBloqueo) {
  const existentes = (await bloqueosDeTabla(db, tabla)).filter(bloqueo => new Date(bloqueo.expira) > new Date())
  const conflicto = existentes.find(bloqueo => bloqueo.clave === COMODIN && dueño(bloqueo) !== dueño(propietario))
  if (conflicto) errorBloqueado(conflicto, propietario)
}

/** Borra un bloqueo. Con propietario, solo si es suyo (devuelve si se borró). */
export async function desbloquear(id: number, propietario?: PropietarioBloqueo) {
  if (propietario) {
    const [bloqueo] = await db.select().from(bloqueos).where(eq(bloqueos.id, id))
    if (!bloqueo || dueño(bloqueo) !== dueño(propietario)) return false
  }
  const deleted = await db.delete(bloqueos).where(eq(bloqueos.id, id)).returning({ id: bloqueos.id })
  return deleted.length > 0
}

/** Alarga un bloqueo de edición de la propia sesión (el formulario lo renueva mientras sigue abierto). */
export async function renovarBloqueo(id: number, propietario: PropietarioBloqueo, segundos = DURACION_BLOQUEO.edicion) {
  const [bloqueo] = await db.select().from(bloqueos).where(eq(bloqueos.id, id))
  if (!bloqueo || dueño(bloqueo) !== dueño(propietario)) return null
  const [renovado] = await db.update(bloqueos)
    .set({ expiraAt: sql`NOW() + make_interval(secs => ${segundos})` })
    .where(eq(bloqueos.id, id))
    .returning()
  return renovado ?? null
}

/** Conexión con la que se hace la modificación: la transacción de conUsuario (también vale db). */
export type Ejecutor = typeof db

/**
 * Ejecuta una modificación en una transacción que lleva el usuario (app.usuario_id): los triggers de auditoría
 * lo usan para creado_por / modificado_por y para el histórico de cambios (migración 0010).
 * Las escrituras deben hacerse con el ejecutor que recibe la función, no con db.
 */
export async function conUsuario<T>(user: { id: number } | null | undefined, modificacion: (tx: Ejecutor) => Promise<T>): Promise<T> {
  return await db.transaction(async (tx) => {
    if (user?.id) await tx.execute(sql`SELECT set_config('app.usuario_id', ${String(user.id)}, true)`)
    return await modificacion(tx as unknown as Ejecutor)
  })
}

/**
 * Hace una modificación con los registros bloqueados: bloquea cada clave (si alguna está bloqueada por otra
 * sesión, error 423 y no se toca nada), ejecuta la modificación (con conUsuario) y borra los bloqueos,
 * haya ido bien o mal. claves vacío o null: alta sin clave conocida, solo se comprueba que la tabla no está
 * bloqueada entera.
 */
export async function conBloqueo<T>(
  user: Parameters<typeof propietarioDe>[0],
  tabla: string,
  claves: string | string[] | null,
  modificacion: (tx: Ejecutor) => Promise<T>,
  motivo?: string
): Promise<T> {
  return await conBloqueos(user, [{ tabla, claves }], modificacion, motivo)
}

/** Bloqueos en varias tablas a la vez (por ejemplo, un rol y sus asignaciones), tomados en el orden indicado. */
export async function conBloqueos<T>(
  user: Parameters<typeof propietarioDe>[0],
  objetivos: Array<{ tabla: string, claves: string | string[] | null }>,
  modificacion: (tx: Ejecutor) => Promise<T>,
  motivo?: string
): Promise<T> {
  const propietario = propietarioDe(user)
  const tomados: number[] = []
  try {
    // Los bloqueos se anotan (y se confirman) antes de empezar la modificación, para que los vean las demás sesiones.
    for (const { tabla, claves } of objetivos) {
      const lista = (Array.isArray(claves) ? claves : claves === null ? [] : [claves]).filter(Boolean)
      if (lista.length === 0) await comprobarTabla(tabla, propietario)
      for (const clave of lista) {
        const bloqueo = await bloquear({ tabla, clave, propietario, tipo: 'escritura', motivo })
        tomados.push(bloqueo.id)
      }
    }
    return await conUsuario(user, modificacion)
  } finally {
    if (tomados.length > 0) {
      await db.delete(bloqueos).where(and(inArray(bloqueos.id, tomados), eq(bloqueos.tipo, 'escritura')))
    }
  }
}

/** Todos los bloqueos vigentes, con su sesión (página de administración). */
export async function listarBloqueos(): Promise<InfoBloqueo[]> {
  await db.delete(bloqueos).where(lt(bloqueos.expiraAt, sql`NOW()`))
  const rows = await db.select({ bloqueo: bloqueos, dispositivo: userSessions.device, ip: userSessions.ipAddress })
    .from(bloqueos)
    .leftJoin(userSessions, eq(bloqueos.sessionId, userSessions.id))
    .orderBy(bloqueos.tabla, bloqueos.clave)
  return rows.map(row => ({
    id: row.bloqueo.id,
    tabla: row.bloqueo.tabla,
    clave: row.bloqueo.clave,
    tipo: row.bloqueo.tipo,
    usuario: row.bloqueo.usuario,
    sesion: row.bloqueo.sessionId,
    ventana: row.bloqueo.ventana,
    dispositivo: resumenDispositivo(row.dispositivo),
    ip: row.ip ?? null,
    desde: new Date(row.bloqueo.createdAt).toISOString(),
    expira: new Date(row.bloqueo.expiraAt).toISOString()
  }))
}
