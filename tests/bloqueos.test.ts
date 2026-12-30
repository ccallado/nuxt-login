// Bloqueos de registros (server/utils/bloqueos.ts y /api/bloqueos) contra PGlite con las migraciones reales.
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { bloquear, comprobarTabla, conBloqueo, desbloquear, listarBloqueos, propietarioDe, renovarBloqueo, solapan } from '../server/utils/bloqueos'
import { bloqueos } from '../server/db/schema'
import tomarBloqueo from '../server/api/bloqueos/index.post'
import borrarBloqueo from '../server/api/bloqueos/[id].delete'
import { auth, setDb, setRequest, request, statusOf } from './helpers'

const MIGRATIONS = new URL('../server/db/migrations/postgresql/', import.meta.url)
const client = new PGlite()
const CHROME_LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'

// Ana tiene dos sesiones (Chrome en Linux y otra); Beto, una.
const ana = { id: 1, name: 'ana', nombre: 'Ana López', email: 'ana@demo.test', sessionId: 'aaaaaaaa-1111-4000-8000-000000000001' }
const anaMovil = { ...ana, sessionId: 'aaaaaaaa-2222-4000-8000-000000000002' }
const beto = { id: 2, name: 'beto', nombre: 'Beto Ruiz', email: 'beto@demo.test', sessionId: 'bbbbbbbb-1111-4000-8000-000000000003' }

let routerId = ''

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql')).sort()) {
    await client.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8').replaceAll('--> statement-breakpoint', ''))
  }
  await client.exec(`
    INSERT INTO users (id, name, email, nombre) VALUES (1, 'ana', 'ana@demo.test', 'Ana López'), (2, 'beto', 'beto@demo.test', 'Beto Ruiz');
    INSERT INTO user_sessions (id, user_id, device, ip_address) VALUES
      ('${ana.sessionId}', 1, '${CHROME_LINUX}', '10.0.0.5'),
      ('${anaMovil.sessionId}', 1, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', '10.0.0.9'),
      ('${beto.sessionId}', 2, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0', '10.0.0.7');
  `)
  setDb(drizzle(client))
  Object.assign(globalThis, {
    getRouterParam: () => routerId,
    // El permiso sobre la tabla se prueba en table-access.test.ts.
    requireTableAccess: async () => request.user
  })
})
afterAll(() => client.close())
beforeEach(async () => {
  await client.exec('DELETE FROM bloqueos')
})

const errorDe = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    return error as { statusCode: number, message: string, data?: { bloqueo?: Record<string, unknown> } }
  }
  throw new Error('No dio error')
}
const claves = async () => (await listarBloqueos()).map(bloqueo => `${bloqueo.tabla}:${bloqueo.clave}`)

describe('regla de solape de claves', () => {
  it('exactas, con comodín al final y toda la tabla', () => {
    expect(solapan('CLI-001', 'CLI-001')).toBe(true)
    expect(solapan('CLI-001', 'CLI-002')).toBe(false)
    expect(solapan('CLI-0*', 'CLI-001')).toBe(true)
    expect(solapan('CLI-001', 'CLI-0*')).toBe(true)
    expect(solapan('CLI-1*', 'CLI-001')).toBe(false)
    expect(solapan('7|*', '7|ADMIN')).toBe(true)
    expect(solapan('7|*', '8|ADMIN')).toBe(false)
    expect(solapan('7|*', '71|ADMIN')).toBe(false)
    expect(solapan('1*', '12*')).toBe(true)
    expect(solapan('12*', '13*')).toBe(false)
    expect(solapan('*', 'lo-que-sea')).toBe(true)
  })
})

describe('bloquear y desbloquear', () => {
  it('otra sesión recibe 423 con el usuario, la sesión y desde cuándo', async () => {
    await bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(ana), tipo: 'edicion' })
    const error = await errorDe(bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(beto) }))

    expect(error.statusCode).toBe(423)
    expect(error.message).toMatch(/^El registro CLI-001 de clientes está bloqueado: Ana López <ana@demo\.test> \(sesión aaaaaaaa · Chrome · Linux · IP 10\.0\.0\.5\) está editando desde el \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}:\d{2}\.$/)
    expect(error.data?.bloqueo).toMatchObject({ usuario: 'Ana López <ana@demo.test>', sesion: ana.sessionId, dispositivo: 'Chrome · Linux', ip: '10.0.0.5', tipo: 'edicion' })
    expect(typeof error.data?.bloqueo?.desde).toBe('string')
  })

  it('la misma sesión puede volver a bloquear lo suyo; otra sesión del mismo usuario no', async () => {
    await bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(ana), tipo: 'edicion' })
    await bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(ana), tipo: 'edicion' })
    expect(await claves()).toEqual(['clientes:CLI-001'])
    expect(await statusOf(bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(ana) }))).toBe('ok')
    expect(await statusOf(bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(anaMovil) }))).toBe(423)
  })

  it('dos ventanas de la misma sesión se bloquean entre sí; la misma ventana no', async () => {
    const ventanaA = propietarioDe(ana, 'ventana-a-0001')
    const ventanaB = propietarioDe(ana, 'ventana-b-0002')
    await bloquear({ tabla: 'clientes', clave: 'CLI-118', propietario: ventanaA, tipo: 'edicion' })
    expect(await statusOf(bloquear({ tabla: 'clientes', clave: 'CLI-118', propietario: ventanaA, tipo: 'edicion' }))).toBe('ok')
    const error = await errorDe(bloquear({ tabla: 'clientes', clave: 'CLI-118', propietario: ventanaB, tipo: 'edicion' }))
    expect(error.statusCode).toBe(423)
    expect(error.message).toContain('está editando en otra ventana de tu misma sesión desde el')
    expect(error.data?.bloqueo).toMatchObject({ ventana: 'ventana-a-0001', sesion: ana.sessionId })
    // Una modificación desde la otra ventana tampoco pasa; desde la ventana que edita, sí.
    expect(await statusOf(bloquear({ tabla: 'clientes', clave: 'CLI-118', propietario: ventanaB }))).toBe(423)
    expect(await statusOf(bloquear({ tabla: 'clientes', clave: 'CLI-118', propietario: ventanaA }))).toBe('ok')
  })

  it('la ventana llega en la cabecera x-ventana de la petición', async () => {
    Object.assign(globalThis, { useEvent: () => ({}), getHeader: () => 'ventana-desde-cabecera' })
    try {
      expect(propietarioDe(ana).ventana).toBe('ventana-desde-cabecera')
    } finally {
      Object.assign(globalThis, { useEvent: undefined, getHeader: undefined })
    }
    expect(propietarioDe(ana).ventana).toBeNull()
    expect(propietarioDe(ana, '<script>').ventana).toBeNull()
  })

  it('el comodín bloquea todas las claves que empiezan igual y * la tabla entera', async () => {
    await bloquear({ tabla: 'usuarios_clientes', clave: '1|*', propietario: propietarioDe(ana) })
    expect(await statusOf(bloquear({ tabla: 'usuarios_clientes', clave: '1|CLI-9', propietario: propietarioDe(beto) }))).toBe(423)
    expect(await statusOf(bloquear({ tabla: 'usuarios_clientes', clave: '2|CLI-9', propietario: propietarioDe(beto) }))).toBe('ok')
    // Misma clave en otra tabla: no se pisan.
    expect(await statusOf(bloquear({ tabla: 'users', clave: '1|CLI-9', propietario: propietarioDe(beto) }))).toBe('ok')

    await bloquear({ tabla: 'comisiones', clave: '*', propietario: propietarioDe(ana) })
    expect(await statusOf(comprobarTabla('comisiones', propietarioDe(beto)))).toBe(423)
    expect(await statusOf(comprobarTabla('comisiones', propietarioDe(ana)))).toBe('ok')
    const error = await errorDe(bloquear({ tabla: 'comisiones', clave: '15', propietario: propietarioDe(beto) }))
    expect(error.message).toMatch(/^La tabla comisiones está bloqueada: Ana López/)
  })

  it('los bloqueos caducados no cuentan y se borran', async () => {
    await bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(ana), segundos: -1 })
    expect(await statusOf(bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(beto) }))).toBe('ok')
    expect((await listarBloqueos()).map(bloqueo => bloqueo.usuario)).toEqual(['Beto Ruiz <beto@demo.test>'])
  })

  it('renovar y desbloquear solo lo suyo; al cerrarse la sesión desaparecen sus bloqueos', async () => {
    const bloqueo = await bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(ana), tipo: 'edicion' })
    expect(await renovarBloqueo(bloqueo.id, propietarioDe(beto))).toBeNull()
    expect(await renovarBloqueo(bloqueo.id, propietarioDe(ana))).not.toBeNull()
    expect(await desbloquear(bloqueo.id, propietarioDe(beto))).toBe(false)
    expect(await claves()).toEqual(['clientes:CLI-001'])

    await client.exec(`DELETE FROM user_sessions WHERE id = '${ana.sessionId}'`)
    expect(await claves()).toEqual([])
    await client.exec(`INSERT INTO user_sessions (id, user_id, device, ip_address) VALUES ('${ana.sessionId}', 1, '${CHROME_LINUX}', '10.0.0.5')`)
  })
})

describe('conBloqueo', () => {
  it('bloquea mientras dura la modificación y lo borra al terminar, aunque falle', async () => {
    let durante: string[] = []
    await conBloqueo(ana, 'clientes', 'CLI-001', async (tx) => {
      // Dentro de la modificación se lee con su transacción (PGlite tiene una sola conexión).
      durante = (await tx.select().from(bloqueos)).map(bloqueo => `${bloqueo.tabla}:${bloqueo.clave}`)
    })
    expect(durante).toEqual(['clientes:CLI-001'])
    expect(await claves()).toEqual([])

    expect(await statusOf(conBloqueo(ana, 'clientes', 'CLI-001', async () => {
      throw new Error('fallo')
    }))).toBeInstanceOf(Error)
    expect(await claves()).toEqual([])
  })

  it('no modifica si otra sesión tiene el registro en edición; la propia sesión sí', async () => {
    await bloquear({ tabla: 'clientes', clave: 'CLI-001', propietario: propietarioDe(ana), tipo: 'edicion' })
    let modificado = 0
    expect(await statusOf(conBloqueo(beto, 'clientes', 'CLI-001', async () => modificado++))).toBe(423)
    expect(modificado).toBe(0)
    await conBloqueo(ana, 'clientes', 'CLI-001', async () => modificado++)
    expect(modificado).toBe(1)
    // El bloqueo de edición sigue: lo libera el formulario al salir del modo edición.
    expect(await claves()).toEqual(['clientes:CLI-001'])
  })

  it('con varias claves no deja ninguna bloqueada si una está ocupada', async () => {
    await bloquear({ tabla: 'navigation_menu', clave: '7', propietario: propietarioDe(beto) })
    expect(await statusOf(conBloqueo(ana, 'navigation_menu', ['5', '6', '7'], async () => 'x'))).toBe(423)
    expect(await claves()).toEqual(['navigation_menu:7'])
  })
})

describe('/api/bloqueos', () => {
  it('el formulario bloquea al entrar en edición y otra sesión recibe el aviso', async () => {
    request.user = { ...ana, authorizations: auth('CLIENTE', '02') }
    setRequest({ method: 'POST', body: { tabla: 'clientes', clave: 'CLI-001' } })
    const bloqueo = await tomarBloqueo({} as H3Event)
    expect(bloqueo).toMatchObject({ tabla: 'clientes', clave: 'CLI-001', duracion: 300 })

    request.user = { ...beto, authorizations: auth('CLIENTE', '02') }
    setRequest({ method: 'POST', body: { tabla: 'clientes', clave: 'CLI-001' } })
    const error = await errorDe(tomarBloqueo({} as H3Event))
    expect(error.statusCode).toBe(423)
    expect(error.message).toContain('Ana López')

    // Beto no puede liberar el de Ana; Ana sí.
    routerId = String(bloqueo.id)
    setRequest({ method: 'DELETE' })
    expect(await borrarBloqueo({} as H3Event)).toEqual({ borrado: false })
    request.user = { ...ana, authorizations: auth('CLIENTE', '02') }
    expect(await borrarBloqueo({} as H3Event)).toEqual({ borrado: true })
  })

  it('un administrador puede borrar el bloqueo de otro (?admin)', async () => {
    const bloqueo = await bloquear({ tabla: 'clientes', clave: 'CLI-002', propietario: propietarioDe(ana), tipo: 'edicion' })
    routerId = String(bloqueo.id)
    request.user = { ...beto, authorizations: auth('CLIENTE', '02') }
    setRequest({ method: 'DELETE', query: { admin: '' } })
    expect(await statusOf(borrarBloqueo({} as H3Event))).toBe(403)
    request.user = { ...beto, authorizations: auth('ADMIN', '01') }
    setRequest({ method: 'DELETE', query: { admin: '' } })
    expect(await borrarBloqueo({} as H3Event)).toEqual({ borrado: true })
  })
})
