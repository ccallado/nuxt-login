// Bloques de contenido web y columnas del creador de páginas: validación Zod y utilidades.
import { describe, expect, it } from 'vitest'
import { createPageSchema } from '../shared/zod/page.schema'
import {
  CONTENT_BLOCK_TYPES, applyColumnLayout, columnSpans, createColumnsBlock, createContentBlock,
  isSafeImageUrl, isSafeLink, normalizeImageUrl
} from '../shared/utils/page-blocks'

type ColumnsBlock = { layout: string, columns: Array<{ id: string, blocks: Array<Record<string, unknown>> }> }
const ids = (block: ColumnsBlock) => block.columns.map(column => column.blocks.map(item => item.id))

function page(blocks: unknown[]) {
  return createPageSchema.safeParse({
    slug: 'web/inicio',
    title: 'Inicio',
    meta: { obj_req: 'ADMIN', act_req: '03' },
    content: { blocks }
  })
}

describe('enlaces e imágenes', () => {
  it('admite rutas internas, anclas y http(s); rechaza javascript:, data: y //otro-dominio', () => {
    for (const ok of ['', '/clientes', '/informe?clienteId=1', '#productos', 'https://altaresp.es', 'http://x.es/a']) {
      expect(isSafeLink(ok), ok).toBe(true)
    }
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', '//malo.com', '/\\malo.com', 'mailto:a@b.c', '# a']) {
      expect(isSafeLink(bad), bad).toBe(false)
    }
    expect(isSafeImageUrl('/alae-horizonte.png')).toBe(true)
    expect(isSafeImageUrl('https://cdn.es/a.jpg')).toBe(true)
    expect(isSafeImageUrl('#x')).toBe(false)
    expect(isSafeImageUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe(false)
  })
})

describe('rutas de imágenes de la carpeta public', () => {
  it('"imagen1.jpg", "public/imagen1.jpg", "/public/…" y "./…" pasan a "/imagen1.jpg"', () => {
    for (const input of ['imagen1.jpg', 'public/imagen1.jpg', '/public/imagen1.jpg', './imagen1.jpg', ' Public/imagen1.jpg ']) {
      expect(normalizeImageUrl(input), input).toBe('/imagen1.jpg')
    }
    expect(normalizeImageUrl('fotos/a.png')).toBe('/fotos/a.png')
    expect(normalizeImageUrl('/imagen1.jpg')).toBe('/imagen1.jpg')
    expect(normalizeImageUrl('https://cdn.es/a.jpg')).toBe('https://cdn.es/a.jpg')
    expect(normalizeImageUrl('')).toBe('')
  })

  it('no convierte en ruta algo con esquema: javascript: y data: siguen rechazándose', () => {
    expect(normalizeImageUrl('javascript:alert(1)')).toBe('javascript:alert(1)')
    expect(normalizeImageUrl('//malo.com/a.png')).toBe('//malo.com/a.png')
    expect(isSafeImageUrl(normalizeImageUrl('javascript:alert(1)'))).toBe(false)
  })

  it('el esquema guarda la ruta corregida', () => {
    const carousel = { ...createContentBlock('carousel'), slides: [{ imageUrl: 'public/imagen1.jpg' }, { imageUrl: 'imagen2.jpg' }] }
    const result = page([carousel])
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true)
    expect(result.data!.content.blocks[0]!.slides!.map(slide => slide.imageUrl)).toEqual(['/imagen1.jpg', '/imagen2.jpg'])
  })
})

describe('esquema de la página', () => {
  it('cada bloque de contenido nuevo pasa la validación sin perder sus datos', () => {
    const blocks = CONTENT_BLOCK_TYPES.map(type => createContentBlock(type))
    const result = page(blocks)
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true)
    const saved = result.data!.content.blocks
    expect(saved.find(block => block.type === 'cards')?.items).toHaveLength(3)
    expect(saved.find(block => block.type === 'carousel')?.slides).toHaveLength(2)
    expect(saved.find(block => block.type === 'hero')?.links?.[0]?.link).toBe('/')
    expect(saved.find(block => block.type === 'heading')?.level).toBe('h2')
    expect(saved.find(block => block.type === 'text')?.text).toContain('Escribe aquí')
  })

  it('rechaza un enlace javascript: en botones, tarjetas o diapositivas, y una imagen data:', () => {
    const hero = { ...createContentBlock('hero'), links: [{ label: 'X', link: 'javascript:alert(1)' }] }
    expect(page([hero]).success).toBe(false)
    const cards = { ...createContentBlock('cards'), items: [{ title: 'X', link: 'javascript:alert(1)' }] }
    expect(page([cards]).success).toBe(false)
    const carousel = { ...createContentBlock('carousel'), slides: [{ imageUrl: 'data:image/png;base64,AAAA' }] }
    expect(page([carousel]).success).toBe(false)
  })

  it('las columnas guardan sus bloques; admiten contenido, tablas y métricas, pero no formularios', () => {
    const columns = createColumnsBlock('8-4') as unknown as ColumnsBlock
    columns.columns[0].blocks.push(createContentBlock('heading'))
    columns.columns[1].blocks.push({ id: 't', type: 'dynamic-table', title: 'Tabla', tableName: 'propiedades' })
    const result = page([columns])
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true)
    const saved = result.data!.content.blocks[0]!
    expect(saved.layout).toBe('8-4')
    expect(saved.columns?.[0]?.blocks[0]?.title).toBe('Nuevo título')
    expect(saved.columns?.[1]?.blocks[0]?.type).toBe('dynamic-table')

    columns.columns[1].blocks.push({ id: 'f', type: 'form-fields', title: 'Formulario', fields: [] })
    expect(page([columns]).success).toBe(false)
  })

  it('rechaza una distribución de columnas desconocida', () => {
    expect(page([{ ...createColumnsBlock(), layout: '5-7' }]).success).toBe(false)
  })
})

describe('distribución de columnas', () => {
  it('traduce la distribución a anchos sobre 12', () => {
    expect(columnSpans('8-4')).toEqual([8, 4])
    expect(columnSpans('3-3-3-3')).toEqual([3, 3, 3, 3])
    expect(columnSpans('desconocida')).toEqual([6, 6])
  })

  it('al quitar columnas sus bloques pasan a la última; al añadir, salen vacías', () => {
    const block = createColumnsBlock('4-4-4') as unknown as ColumnsBlock
    block.columns[0].blocks.push({ id: 'a' })
    block.columns[1].blocks.push({ id: 'b' })
    block.columns[2].blocks.push({ id: 'c' })

    applyColumnLayout(block, '6-6')
    expect(block.layout).toBe('6-6')
    expect(ids(block)).toEqual([['a'], ['b', 'c']])

    applyColumnLayout(block, '3-3-3-3')
    expect(block.columns).toHaveLength(4)
    expect(block.columns[3].blocks).toEqual([])

    applyColumnLayout(block, '12')
    expect(ids(block)).toEqual([['a', 'b', 'c']])
  })
})
