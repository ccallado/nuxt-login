import { describe, expect, it } from 'vitest'
import { buildMacroUrl, FORM_BUTTON_TEMPLATES, isValidMacroTarget, macroPlaceholders } from '#shared/utils/form-macros'
import { createPageSchema } from '#shared/zod/page.schema'

describe('botones con acciones de los formularios', () => {
  it('sustituye {campo} por su valor codificado', () => {
    expect(buildMacroUrl({ action: 'open-page', target: '/informe?clienteId={id_cliente}' }, { id_cliente: 'CLI 1&2' }))
      .toEqual({ url: '/informe?clienteId=CLI%201%262', missing: [], valid: true })
  })

  it('avisa de los campos sin valor (no hay registro cargado)', () => {
    expect(buildMacroUrl({ action: 'open-page', target: '/informe?clienteId={id_cliente}' }, { id_cliente: '' }).missing)
      .toEqual(['id_cliente'])
  })

  it('un valor no puede cambiar el destino a otro sitio', () => {
    const { url, valid } = buildMacroUrl({ action: 'open-page', target: '/{ruta}' }, { ruta: '/evil.com' })
    expect(url).toBe('/%2Fevil.com')
    expect(valid).toBe(true)
  })

  it('valida los destinos', () => {
    expect(isValidMacroTarget('open-page', '/informe')).toBe(true)
    expect(isValidMacroTarget('open-page', '//evil.com')).toBe(false)
    expect(isValidMacroTarget('open-page', 'javascript:alert(1)')).toBe(false)
    expect(isValidMacroTarget('open-page', 'https://x.com')).toBe(false)
    expect(isValidMacroTarget('open-url', 'https://x.com/?q={a}')).toBe(true)
    expect(isValidMacroTarget('open-url', 'javascript:alert(1)')).toBe(false)
  })

  it('lista los campos usados', () => {
    expect(macroPlaceholders('/a?x={id_cliente}&y={id_contrato}&z={id_cliente}')).toEqual(['id_cliente', 'id_contrato'])
  })

  it('la plantilla "Informe del cliente" abre /informe con el cliente', () => {
    const informe = FORM_BUTTON_TEMPLATES.find(template => template.label === 'Informe del cliente')!.button
    expect(buildMacroUrl(informe, { id_cliente: 'CLI-1' }).url).toBe('/informe?clienteId=CLI-1')
  })
})

describe('esquema de páginas con botones', () => {
  const page = (button: Record<string, unknown>) => ({
    slug: 'clientes',
    title: 'Clientes',
    content: { blocks: [{ id: 'b1', type: 'form-fields', title: 'Cliente', buttons: [button] }] }
  })

  it('conserva los botones al guardar', () => {
    const result = createPageSchema.safeParse(page({ id: 'x', label: 'Ver informe', action: 'open-page', target: '/informe?clienteId={id_cliente}' }))
    expect(result.success && result.data.content.blocks[0]?.buttons).toEqual([
      { id: 'x', label: 'Ver informe', action: 'open-page', target: '/informe?clienteId={id_cliente}', newTab: false }
    ])
  })

  it('rechaza destinos peligrosos o acciones desconocidas', () => {
    expect(createPageSchema.safeParse(page({ id: 'x', label: 'a', action: 'open-page', target: 'javascript:alert(1)' })).success).toBe(false)
    expect(createPageSchema.safeParse(page({ id: 'x', label: 'a', action: 'run-code', target: '/a' })).success).toBe(false)
  })
})
