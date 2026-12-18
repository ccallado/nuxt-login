import { beforeEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { canSeeMenuItem, normalizeMenuPath, type MenuRow } from '../server/utils/menu-access'
import menuBack from '../server/api/admin/menu-back.get'
import { auth, loginAs, setDb, setRequest } from './helpers'

const admin = auth('ADMIN', '*')
const user = (authorizations: ReturnType<typeof auth>) => ({ id: 1, authorizations }) as Parameters<typeof canSeeMenuItem>[0]

describe('canSeeMenuItem', () => {
  it('sin objeto de autorización lo ve todo el mundo, también sin sesión', () => {
    expect(canSeeMenuItem(null, { objReq: null, actReq: null, varReq: null })).toBe(true)
  })

  it('con objeto exige sesión y la actividad (03 por defecto)', () => {
    const item = { objReq: 'CLIENTE', actReq: null, varReq: null }
    expect(canSeeMenuItem(null, item)).toBe(false)
    expect(canSeeMenuItem(user(auth('CLIENTE', '03')), item)).toBe(true)
    expect(canSeeMenuItem(user(auth('CLIENTE', '01')), item)).toBe(false)
    expect(canSeeMenuItem(user(auth('CLIENTE', '01')), { ...item, actReq: '01' })).toBe(true)
  })
})

describe('normalizeMenuPath', () => {
  it('quita barras finales y conserva la raíz', () => {
    expect(normalizeMenuPath('/admin/')).toBe('/admin')
    expect(normalizeMenuPath('/')).toBe('/')
    expect(normalizeMenuPath(null)).toBe('')
  })
})

describe('botón "Volver atrás" (menu-back)', () => {
  // A(/a) > B(sin url) > C(sin url) > [D(/d, solo ADMIN), E(/e), F(sin url) > G(/g)] ; B > H(/h)
  // X(sin url) > Y(/y, solo ADMIN) > Z(/z)
  const item = (id: number, etiqueta: string, direccion: string | null, parentId: number | null, displayOrder: number, objReq: string | null = null) =>
    ({ id, etiqueta, direccion, objReq, actReq: objReq ? '01' : null, varReq: null, parentId, isGroupTwo: false, displayOrder }) as MenuRow
  const menu = [
    item(100, 'A', '/a', null, 1), item(101, 'B', null, 100, 1), item(102, 'C', null, 101, 1),
    item(103, 'D', '/d', 102, 1, 'ADMIN'), item(104, 'E', '/e', 102, 2), item(105, 'F', null, 102, 3),
    item(106, 'G', '/g', 105, 1), item(107, 'H', '/h', 101, 2),
    item(108, 'X', null, null, 5), item(109, 'Y', '/y', 108, 1, 'ADMIN'), item(110, 'Z', '/z', 109, 1)
  ]

  beforeEach(() => {
    setDb({ select: () => ({ from: () => ({ orderBy: async () => menu }) }) })
  })

  const back = async (path: string, authorizations: ReturnType<typeof auth> | null) => {
    setRequest({ query: { path } })
    loginAs(authorizations)
    return (await menuBack({} as H3Event)).direccion
  }

  it('padre sin URL: va a su primer hijo autorizado', async () => {
    expect(await back('/g', [])).toBe('/e')
    expect(await back('/g', admin)).toBe('/d')
  })

  it('si el primer hijo autorizado es la propia página, sube al abuelo', async () => {
    expect(await back('/e', [])).toBe('/a')
    expect(await back('/d', admin)).toBe('/a')
  })

  it('sube varios niveles hasta encontrar una URL', async () => {
    expect(await back('/h', [])).toBe('/e')
  })

  it('un antecesor que el usuario no ve se salta; sin destino, a la página inicial', async () => {
    expect(await back('/z', admin)).toBe('/y')
    expect(await back('/z', [])).toBe('/')
    expect(await back('/no-esta-en-el-menu', admin)).toBe('/')
  })
})
