import { beforeEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { canOpenPage, requireTableAccess, stripSensitiveColumns } from '../server/utils/table-access'
import { auth, loginAs, setDb, statusOf } from './helpers'

const event = {} as H3Event

// Páginas de prueba: lo que devolvería SELECT meta, content FROM pages.
const pages = [
  {
    // Formulario sobre clientes (en una pestaña) y tabla de solo lectura de contratos.
    meta: { obj_req: 'CLIENTE', act_req: '03' },
    content: {
      blocks: [
        { type: 'tabs', tabs: [{ blocks: [{ type: 'form-fields', apiPut: '/api/db/save-form?table=clientes', tableName: 'otra' }] }] },
        { type: 'dynamic-table', tableName: 'contratos', apiPut: '/api/db/save-form?table=contratos' }
      ]
    }
  },
  {
    // Página mal configurada con formularios sobre tablas del núcleo: aun así no se pueden escribir.
    meta: { obj_req: 'CLIENTE' },
    content: { blocks: ['users', 'pages', 'navigation_menu', 'master_roles'].map(table => ({ type: 'form-fields', tableName: table })) }
  },
  {
    // Solo la abre quien tenga INFORME 03.
    meta: { obj_req: 'INFORME' },
    content: { blocks: [{ type: 'form-fields', tableName: 'informes' }] }
  }
]

const access = (table: string, activity?: '01' | '02' | '04') => statusOf(requireTableAccess(event, table, { activity }))

describe('canOpenPage', () => {
  it('sin obj_req la abre cualquiera; sin act_req exige 03', () => {
    expect(canOpenPage({ authorizations: [] }, null)).toBe(true)
    expect(canOpenPage({ authorizations: auth('INFORME', '03') }, { obj_req: 'INFORME' })).toBe(true)
    expect(canOpenPage({ authorizations: auth('INFORME', '01') }, { obj_req: 'INFORME' })).toBe(false)
  })
})

describe('requireTableAccess', () => {
  beforeEach(() => {
    setDb({ select: () => ({ from: async () => pages }) })
    loginAs(null)
  })

  it('sin sesión responde 401 y un nombre de tabla raro 400', async () => {
    expect(await access('clientes')).toBe(401)
    loginAs(auth('CLIENTE', '*'))
    expect(await access('clientes; DROP TABLE users')).toBe(400)
  })

  it('lectura: tablas de páginas que el usuario puede abrir', async () => {
    loginAs(auth('CLIENTE', '03'))
    expect(await access('clientes')).toBe('ok')
    expect(await access('contratos')).toBe('ok')
    expect(await access('informes')).toBe(403)
    expect(await access('otra_tabla')).toBe(403)
  })

  it('escritura: cada actividad exige su ACTVT en el objeto de la página', async () => {
    loginAs(auth('CLIENTE', '01', '03'))
    expect([await access('clientes', '01'), await access('clientes', '02'), await access('clientes', '04')]).toEqual(['ok', 403, 403])
    loginAs(auth('CLIENTE', '02', '03'))
    expect([await access('clientes', '01'), await access('clientes', '02'), await access('clientes', '04')]).toEqual([403, 'ok', 403])
    loginAs(auth('CLIENTE', '04', '03'))
    expect([await access('clientes', '01'), await access('clientes', '02'), await access('clientes', '04')]).toEqual([403, 403, 'ok'])
    loginAs(auth('CLIENTE', '*'))
    expect([await access('clientes', '01'), await access('clientes', '02'), await access('clientes', '04')]).toEqual(['ok', 'ok', 'ok'])
  })

  it('una tabla que solo aparece en un bloque de tabla, no de formulario, no se puede escribir', async () => {
    loginAs(auth('CLIENTE', '*'))
    expect(await access('contratos', '01')).toBe(403)
  })

  it('con 01 pero sin poder abrir la página no se escribe', async () => {
    loginAs(auth('INFORME', '01'))
    expect(await access('informes', '01')).toBe(403)
  })

  it('administrador: lee cualquier tabla que no sea del núcleo, pero no escribe sin permiso de página', async () => {
    loginAs(auth('ADMIN', '*'))
    expect(await access('cualquier_tabla')).toBe('ok')
    expect(await access('account')).toBe(403)
    expect(await access('clientes', '01')).toBe(403)
  })

  it('las tablas del núcleo nunca se escriben', async () => {
    loginAs([...auth('ADMIN', '*'), ...auth('CLIENTE', '*')])
    for (const table of ['users', 'pages', 'navigation_menu', 'master_roles']) {
      expect(await access(table, '01')).toBe(403)
    }
  })
})

describe('stripSensitiveColumns', () => {
  it('quita la contraseña de users', () => {
    expect(stripSensitiveColumns('users', [{ id: 1, email: 'a@b.c', password: 'hash' }])).toEqual([{ id: 1, email: 'a@b.c' }])
    expect(stripSensitiveColumns('clientes', [{ id: 1, password: 'x' }])).toEqual([{ id: 1, password: 'x' }])
  })
})
