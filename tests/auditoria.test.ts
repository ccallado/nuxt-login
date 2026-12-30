// Auditoría (migración 0010): creado_por / fecha_creacion, modificado_por / fecha_modificacion e histórico de
// cambios, rellenados por triggers con el usuario de conUsuario. PGlite con las migraciones reales.
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { eq, sql } from 'drizzle-orm'
import { tecnicos } from '../server/db/schema/tecnicos'
import { comisiones, users, usersToRoles } from '../server/db/schema'
import { conUsuario } from '../server/utils/bloqueos'
import historial from '../server/api/historial.get'
import { auth, request, setDb, setRequest } from './helpers'

const MIGRATIONS = new URL('../server/db/migrations/postgresql/', import.meta.url)
const client = new PGlite()
const pg = drizzle(client)
const ana = { id: 1 }
const beto = { id: 2 }

const consulta = async <T>(texto: string) => (await client.query<T>(texto)).rows
const cambios = (tabla: string, clave: string) => consulta<Record<string, unknown>>(`
  SELECT operacion, campo, valor_anterior, valor_nuevo, usuario_anterior, usuario_nuevo
  FROM historial_cambios WHERE tabla = '${tabla}' AND clave = '${clave}' ORDER BY id`)

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql')).sort()) {
    await client.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8').replaceAll('--> statement-breakpoint', ''))
  }
  await client.exec(`
    INSERT INTO users (id, name, email, nombre, password) VALUES
      (1, 'ana', 'ana@demo.test', 'Ana López', 'hash-1'), (2, 'beto', 'beto@demo.test', 'vacío', 'hash-2');
    INSERT INTO master_roles (name, description, authorizations) VALUES ('Z_ADMIN', 'Administración', '[]');
  `)
  setDb(pg)
  Object.assign(globalThis, {
    requireTableAccess: async () => request.user,
    // getTableColumns real lee db.execute como array (postgres-js); PGlite devuelve .rows.
    getTableColumns: async (tabla: string) => {
      const columnas = await consulta<{ column_name: string, data_type: string }>(
        `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${tabla}'`)
      return { columns: new Map(columnas.map(c => [c.column_name, c.data_type])), primaryKey: tabla === 'tecnicos' ? 'id' : null }
    }
  })
})
afterAll(() => client.close())
beforeEach(async () => {
  await client.exec('DELETE FROM tecnicos; DELETE FROM historial_cambios')
})

describe('sellos de creación y modificación', () => {
  it('al crear: creado_por y fecha_creacion; la modificación queda vacía', async () => {
    const [fila] = await conUsuario(ana, tx => tx.insert(tecnicos).values({ nombre: 'Luis' }).returning())
    expect(fila).toMatchObject({ creadoPor: 1, modificadoPor: null, fechaModificacion: null })
    expect(fila!.fechaCreacion).toBeInstanceOf(Date)
  })

  it('al modificar: modificado_por y fecha_modificacion; lo de creación no se puede cambiar', async () => {
    const [creado] = await conUsuario(ana, tx => tx.insert(tecnicos).values({ nombre: 'Luis' }).returning())
    const [modificado] = await conUsuario(beto, tx => tx.update(tecnicos)
      .set({ nombre: 'Luis Gil', creadoPor: 2, fechaCreacion: new Date('2000-01-01') })
      .where(eq(tecnicos.id, creado!.id)).returning())

    expect(modificado).toMatchObject({ nombre: 'Luis Gil', creadoPor: 1, modificadoPor: 2 })
    expect(modificado!.fechaCreacion).toEqual(creado!.fechaCreacion)
    expect(modificado!.fechaModificacion).toBeInstanceOf(Date)
  })

  it('si no cambia nada (o solo sellos técnicos) no cuenta como modificación', async () => {
    const [creado] = await conUsuario(ana, tx => tx.insert(tecnicos).values({ nombre: 'Luis' }).returning())
    const [igual] = await conUsuario(beto, tx => tx.update(tecnicos).set({ nombre: 'Luis' }).where(eq(tecnicos.id, creado!.id)).returning())
    expect(igual).toMatchObject({ modificadoPor: null, fechaModificacion: null })
    expect((await cambios('tecnicos', String(creado!.id))).map(c => c.operacion)).toEqual(['alta', 'alta'])

    await conUsuario(beto, tx => tx.update(users).set({ authUpdatedAt: sql`NOW()` }).where(eq(users.id, 1)))
    const [usuario] = await pg.select().from(users).where(eq(users.id, 1))
    expect(usuario!.modificadoPor).toBeNull()
  })

  it('sin usuario (procesos internos, seed) queda a NULL = sistema', async () => {
    const [creado] = await pg.insert(tecnicos).values({ nombre: 'Luis' }).returning()
    const [modificado] = await pg.update(tecnicos).set({ nombre: 'Otro' }).where(eq(tecnicos.id, creado!.id)).returning()
    expect(creado!.creadoPor).toBeNull()
    expect(modificado).toMatchObject({ modificadoPor: null })
    expect(modificado!.fechaModificacion).toBeInstanceOf(Date)
  })
})

describe('fecha de creación original', () => {
  it('la carga inicial (sin usuario) conserva la fecha que trae; un usuario crea siempre con la de ahora', async () => {
    const original = new Date('2026-11-21T15:27:23Z')
    const [seed] = await pg.insert(tecnicos).values({ nombre: 'Seed', fechaCreacion: original }).returning()
    const [usuario] = await conUsuario(ana, tx => tx.insert(tecnicos).values({ nombre: 'App', fechaCreacion: original }).returning())
    expect(seed!.fechaCreacion).toEqual(original)
    expect(usuario!.fechaCreacion!.getTime()).toBeGreaterThan(original.getTime())
  })
})

describe('histórico de cambios', () => {
  it('alta, cambio, baja (marca de borrado) y borrado definitivo con valor anterior, valor nuevo y usuarios', async () => {
    const [creado] = await conUsuario(ana, tx => tx.insert(tecnicos).values({ nombre: 'Luis' }).returning())
    const id = creado!.id
    await conUsuario(beto, tx => tx.update(tecnicos).set({ nombre: 'Luis Gil' }).where(eq(tecnicos.id, id)))
    await conUsuario(ana, tx => tx.update(tecnicos).set({ nombre: 'Luis Gil Ruiz' }).where(eq(tecnicos.id, id)))
    // tecnicos tiene borrado lógico: dar de baja es marcarlo; el DELETE es el borrado definitivo.
    await conUsuario(beto, tx => tx.update(tecnicos).set({ fechaBorrado: new Date(), borradoPor: 2 }).where(eq(tecnicos.id, id)))
    await conUsuario(beto, tx => tx.delete(tecnicos).where(eq(tecnicos.id, id)))

    expect(await cambios('tecnicos', String(id))).toEqual([
      { operacion: 'alta', campo: 'id', valor_anterior: null, valor_nuevo: String(id), usuario_anterior: null, usuario_nuevo: 1 },
      { operacion: 'alta', campo: 'nombre', valor_anterior: null, valor_nuevo: 'Luis', usuario_anterior: null, usuario_nuevo: 1 },
      { operacion: 'cambio', campo: 'nombre', valor_anterior: 'Luis', valor_nuevo: 'Luis Gil', usuario_anterior: 1, usuario_nuevo: 2 },
      { operacion: 'cambio', campo: 'nombre', valor_anterior: 'Luis Gil', valor_nuevo: 'Luis Gil Ruiz', usuario_anterior: 2, usuario_nuevo: 1 },
      { operacion: 'baja', campo: 'fecha_borrado', valor_anterior: null, valor_nuevo: expect.any(String), usuario_anterior: 1, usuario_nuevo: 2 },
      { operacion: 'eliminacion', campo: 'id', valor_anterior: String(id), valor_nuevo: null, usuario_anterior: 2, usuario_nuevo: 2 },
      { operacion: 'eliminacion', campo: 'nombre', valor_anterior: 'Luis Gil Ruiz', valor_nuevo: null, usuario_anterior: 2, usuario_nuevo: 2 },
      { operacion: 'eliminacion', campo: 'fecha_borrado', valor_anterior: expect.any(String), valor_nuevo: null, usuario_anterior: 2, usuario_nuevo: 2 }
    ])
  })

  it('clave compuesta unida con |, como en los bloqueos', async () => {
    await conUsuario(ana, tx => tx.insert(usersToRoles).values({ userId: 2, roleName: 'Z_ADMIN' }))
    expect((await cambios('users_to_roles', '2|Z_ADMIN')).map(c => c.campo)).toEqual(['user_id', 'role_name'])
  })

  it('las contraseñas se guardan como ***', async () => {
    await conUsuario(ana, tx => tx.update(users).set({ password: 'hash-nuevo', bio: 'Hola' }).where(eq(users.id, 2)))
    expect(await cambios('users', '2')).toEqual([
      expect.objectContaining({ campo: 'bio', valor_anterior: null, valor_nuevo: 'Hola' }),
      expect.objectContaining({ campo: 'password', valor_anterior: '***', valor_nuevo: '***' })
    ])
  })

  it('comisiones no guarda histórico (se recalculan enteras)', async () => {
    await client.exec(`
      INSERT INTO companhia (id, nombrecompanhia) VALUES (1, 'C');
      INSERT INTO productos (id, "nombreProducto", comanhia) VALUES (1, 'P', 1);
      INSERT INTO clientes (id_cliente, titular_1, fecha_corte) VALUES ('C1', 'Uno', '2026-12-31');
      INSERT INTO contratos_inversion (id_contrato, id_cliente, codigo_ref, fecha_inicio, cobro_fiscal, capital_inicial, id_producto)
        VALUES ('K1', 'C1', 'R', '2026-01-01', '', 1000, 1);
    `)
    const [linea] = await consulta<Record<string, unknown>>(`
      INSERT INTO comisiones (clave, id_contrato, id_cliente, id_companhia, concepto, fecha_devengo, mes_factura, base, porcentaje, bruto, retencion, neto)
      VALUES ('x', 'K1', 'C1', 1, 'produccion', '2026-01-01', '2026-01', 1, 0.1, 0.1, 0, 0.1) RETURNING id`).catch(() => [undefined])
    if (linea) expect(await cambios('comisiones', String(linea.id))).toEqual([])
    expect(await consulta(`SELECT 1 FROM pg_trigger WHERE tgname = 'auditoria_historial' AND tgrelid = 'comisiones'::regclass`)).toEqual([])
    expect(comisiones).toBeDefined()
  })

  it('auditar_tablas pone los triggers a una tabla nueva con las columnas de auditoría', async () => {
    await client.exec(`
      CREATE TABLE prueba_nueva (id serial PRIMARY KEY, dato text, creado_por integer, fecha_creacion timestamptz DEFAULT now(), modificado_por integer, fecha_modificacion timestamptz);
      SELECT auditar_tablas();
      SELECT auditar_tablas();
    `)
    await conUsuario(beto, tx => tx.execute(sql`INSERT INTO prueba_nueva (dato) VALUES ('a')`))
    expect(await consulta(`SELECT creado_por FROM prueba_nueva`)).toEqual([{ creado_por: 2 }])
    expect((await cambios('prueba_nueva', '1')).map(c => c.campo)).toEqual(['id', 'dato'])
  })
})

describe('/api/historial', () => {
  it('sellos del registro y cambios con los nombres de los usuarios', async () => {
    const [creado] = await conUsuario(ana, tx => tx.insert(tecnicos).values({ nombre: 'Luis' }).returning())
    await conUsuario(beto, tx => tx.update(tecnicos).set({ nombre: 'Luis Gil' }).where(eq(tecnicos.id, creado!.id)))
    await pg.update(tecnicos).set({ nombre: 'Luis G.' }).where(eq(tecnicos.id, creado!.id))

    request.user = { id: 1, authorizations: auth('ADMIN', '01') }
    setRequest({ query: { tabla: 'tecnicos', clave: String(creado!.id) } })
    const res = await historial({} as H3Event)

    expect(res.registro).toMatchObject({ creadoPor: 'Ana López (ana@demo.test)', modificadoPor: 'sistema' })
    expect(res.cambios.map(c => [c.operacion, c.campo, c.valorAnterior, c.valorNuevo, c.usuarioAnterior, c.usuarioNuevo])).toEqual([
      ['cambio', 'nombre', 'Luis Gil', 'Luis G.', 'beto (beto@demo.test)', 'sistema'],
      ['cambio', 'nombre', 'Luis', 'Luis Gil', 'Ana López (ana@demo.test)', 'beto (beto@demo.test)']
    ]) // las altas no se muestran: quién lo creó sale en los sellos
  })

  it('las bajas sí aparecen en el historial', async () => {
    const [creado] = await conUsuario(ana, tx => tx.insert(tecnicos).values({ nombre: 'Pepe' }).returning())
    await conUsuario(beto, tx => tx.update(tecnicos).set({ fechaBorrado: new Date(), borradoPor: 2 }).where(eq(tecnicos.id, creado!.id)))

    request.user = { id: 1, authorizations: auth('ADMIN', '01') }
    setRequest({ query: { tabla: 'tecnicos', clave: String(creado!.id) } })
    const res = await historial({} as H3Event)

    expect(res.cambios.length).toBeGreaterThan(0)
    expect(res.cambios.map(c => [c.operacion, c.campo])).toEqual([['baja', 'fecha_borrado']])
  })
})
