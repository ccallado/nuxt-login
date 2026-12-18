import { describe, expect, it } from 'vitest'
import { getFormPermissions, hasPageActivity, matchesAuthority } from '#shared/utils/form-permissions'
import { auth } from './helpers'

describe('matchesAuthority', () => {
  it('exige el objeto y la actividad, o el comodín *', () => {
    expect(matchesAuthority(auth('CLIENTE', '03'), 'CLIENTE', '03')).toBe(true)
    expect(matchesAuthority(auth('CLIENTE', '03'), 'CLIENTE', '02')).toBe(false)
    expect(matchesAuthority(auth('CLIENTE', '*'), 'CLIENTE', '02')).toBe(true)
    expect(matchesAuthority(auth('CLIENTE', '*'), 'ADMIN', '01')).toBe(false)
  })

  it('sin autorizaciones no concede nada', () => {
    expect(matchesAuthority(null, 'CLIENTE', '03')).toBe(false)
    expect(matchesAuthority([], 'CLIENTE', '03')).toBe(false)
  })

  it('comprueba los filtros organizacionales (FIELD), también con *', () => {
    const conField = (...values: string[]) => [{ object: 'CLIENTE', fields: { ACTVT: ['03'], FIELD: values } }]
    expect(matchesAuthority(conField('NORTE'), 'CLIENTE', '03', { FIELD: 'NORTE' })).toBe(true)
    expect(matchesAuthority(conField('NORTE'), 'CLIENTE', '03', { FIELD: 'SUR' })).toBe(false)
    expect(matchesAuthority(conField('*'), 'CLIENTE', '03', { FIELD: 'SUR' })).toBe(true)
    expect(matchesAuthority(auth('CLIENTE', '03'), 'CLIENTE', '03', { FIELD: 'SUR' })).toBe(false)
  })
})

describe('getFormPermissions: botones según ACTVT', () => {
  const meta = { obj_req: 'CLIENTE' }
  const casos: [string[], { create: boolean, update: boolean, delete: boolean }][] = [
    [['*'], { create: true, update: true, delete: true }],
    [['01'], { create: true, update: false, delete: false }],
    [['02'], { create: false, update: true, delete: false }],
    [['03'], { create: false, update: false, delete: false }],
    [['04'], { create: false, update: false, delete: true }],
    [['01', '02', '03'], { create: true, update: true, delete: false }]
  ]
  it.each(casos)('ACTVT %j', (activities, botones) => {
    expect(getFormPermissions(auth('CLIENTE', ...activities), meta)).toEqual(botones)
  })

  it('acepta el meta como texto JSON', () => {
    expect(getFormPermissions(auth('CLIENTE', '*'), '{"obj_req":"CLIENTE"}').create).toBe(true)
    expect(getFormPermissions(auth('CLIENTE', '*'), 'no es json').create).toBe(false)
  })
})

describe('hasPageActivity', () => {
  it('una página sin obj_req se comprueba contra ADMIN', () => {
    expect(hasPageActivity(auth('CLIENTE', '*'), {}, '01')).toBe(false)
    expect(hasPageActivity(auth('ADMIN', '01'), null, '01')).toBe(true)
  })

  it('var_req exige ese valor en FIELD', () => {
    const meta = { obj_req: 'CLIENTE', var_req: 'NORTE' }
    expect(hasPageActivity(auth('CLIENTE', '*'), meta, '01')).toBe(false)
    expect(hasPageActivity([{ object: 'CLIENTE', fields: { ACTVT: ['*'], FIELD: ['NORTE'] } }], meta, '01')).toBe(true)
  })
})
