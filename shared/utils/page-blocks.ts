// Bloques de contenido web del creador de páginas (títulos, textos, imágenes, carruseles, tarjetas…)
// y bloque de columnas. Lo usan el esquema Zod, el editor (page-creator) y la página que los pinta.

export const CONTENT_BLOCK_TYPES = ['hero', 'heading', 'text', 'image', 'carousel', 'cards', 'buttons', 'divider'] as const
export type ContentBlockType = typeof CONTENT_BLOCK_TYPES[number]

export const CONTENT_BLOCK_INFO: Record<ContentBlockType, { label: string, icon: string }> = {
  hero: { label: 'Portada (hero)', icon: 'i-lucide-panel-top' },
  heading: { label: 'Título', icon: 'i-lucide-heading' },
  text: { label: 'Texto', icon: 'i-lucide-text' },
  image: { label: 'Imagen', icon: 'i-lucide-image' },
  carousel: { label: 'Carrusel', icon: 'i-lucide-gallery-horizontal' },
  cards: { label: 'Tarjetas', icon: 'i-lucide-layout-grid' },
  buttons: { label: 'Botones', icon: 'i-lucide-mouse-pointer-click' },
  divider: { label: 'Separador', icon: 'i-lucide-minus' }
}

export const COLUMNS_BLOCK_INFO = { label: 'Columnas', icon: 'i-lucide-columns-3' }

export function isContentBlockType(type: unknown): type is ContentBlockType {
  return CONTENT_BLOCK_TYPES.includes(type as ContentBlockType)
}

export const TEXT_ALIGNS = ['left', 'center', 'right'] as const
export type TextAlign = typeof TEXT_ALIGNS[number]
export const HEADING_LEVELS = ['h1', 'h2', 'h3'] as const
export const BUTTON_VARIANTS = ['solid', 'outline', 'soft', 'ghost'] as const
export const CARD_COLUMNS = [1, 2, 3, 4] as const

// ── Enlaces e imágenes ──────────────────────────────────────────────────────
// Solo rutas internas (/…), anclas (#…) o http(s). Nada de javascript:, data: ni //otro-dominio.

export function isSafeLink(value: unknown): boolean {
  const link = String(value ?? '').trim()
  if (!link) return true
  if (link.startsWith('#')) return !/\s/.test(link)
  if (link.startsWith('/')) return !link.startsWith('//') && !link.includes('\\')
  return /^https?:\/\/[^\s/]+/i.test(link)
}

export function isExternalLink(value: unknown): boolean {
  return /^https?:\/\//i.test(String(value ?? '').trim())
}

/**
 * Corrige cómo se suele escribir una imagen de la carpeta public: "imagen1.jpg", "public/imagen1.jpg"
 * o "./imagen1.jpg" pasan a "/imagen1.jpg" (la carpeta public se sirve en la raíz de la web).
 * Las URL http(s) y cualquier cosa con esquema (javascript:, data:…) se devuelven tal cual para que
 * la validación las acepte o las rechace.
 */
export function normalizeImageUrl(value: unknown): string {
  const url = String(value ?? '').trim()
  if (!url || /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) return url
  const path = url.replace(/^\.\//, '').replace(/^\/?public\//i, '')
  return path.startsWith('/') ? path : `/${path}`
}

/** Imagen: ruta de la carpeta public (/logo.png) o URL http(s). */
export function isSafeImageUrl(value: unknown): boolean {
  const url = String(value ?? '').trim()
  if (!url) return true
  if (url.startsWith('/')) return !url.startsWith('//') && !url.includes('\\')
  return /^https?:\/\/[^\s/]+/i.test(url)
}

// ── Columnas ────────────────────────────────────────────────────────────────
// Distribución sobre una rejilla de 12: "6-6" son dos columnas iguales, "8-4" dos tercios y un tercio…

export const COLUMN_LAYOUTS = [
  { value: '12', label: '1 columna' },
  { value: '6-6', label: '2 columnas iguales' },
  { value: '8-4', label: '2 columnas (2/3 + 1/3)' },
  { value: '4-8', label: '2 columnas (1/3 + 2/3)' },
  { value: '9-3', label: '2 columnas (3/4 + 1/4)' },
  { value: '3-9', label: '2 columnas (1/4 + 3/4)' },
  { value: '4-4-4', label: '3 columnas iguales' },
  { value: '3-6-3', label: '3 columnas (estrecha, ancha, estrecha)' },
  { value: '3-3-3-3', label: '4 columnas iguales' }
] as const

export const COLUMN_SPANS = [3, 4, 6, 8, 9, 12] as const
export type ColumnSpan = typeof COLUMN_SPANS[number]

export function columnSpans(layout: unknown): ColumnSpan[] {
  const preset = COLUMN_LAYOUTS.find(item => item.value === layout) ?? COLUMN_LAYOUTS[1]
  return preset.value.split('-').map(Number) as ColumnSpan[]
}

/** Tipos que se pueden poner dentro de una columna. */
// Los bloques de datos (data-views) también: una ficha o un gráfico a cada lado.
export const COLUMN_CHILD_TYPES = [...CONTENT_BLOCK_TYPES, 'dynamic-table', 'stat-cards', 'record-summary', 'aggregate-table', 'data-chart', 'detail-list'] as const

// ── Valores iniciales de cada bloque nuevo ─────────────────────────────────

let sequence = 0
export function newBlockId(prefix = 'block') {
  sequence += 1
  return `${prefix}_${Date.now()}_${sequence}`
}

export function createContentBlock(type: ContentBlockType): Record<string, unknown> {
  const base = { id: newBlockId(), type, title: '', description: '' }
  switch (type) {
    case 'hero':
      return {
        ...base,
        title: 'Título principal',
        description: 'Una frase que explique lo que ofreces.',
        imageUrl: '',
        alt: '',
        align: 'center',
        links: [{ label: 'Empezar', link: '/', icon: 'i-lucide-arrow-right', variant: 'solid' }]
      }
    case 'heading':
      return { ...base, title: 'Nuevo título', level: 'h2', align: 'left' }
    case 'text':
      return { ...base, text: 'Escribe aquí el texto. Los saltos de línea se respetan.', align: 'left' }
    case 'image':
      return { ...base, imageUrl: '', alt: '', caption: '', align: 'center' }
    case 'carousel':
      return {
        ...base,
        autoplay: true,
        slides: [
          { imageUrl: '', title: 'Diapositiva 1', text: '', link: '' },
          { imageUrl: '', title: 'Diapositiva 2', text: '', link: '' }
        ]
      }
    case 'cards':
      return {
        ...base,
        title: 'Nuestros servicios',
        cardColumns: 3,
        items: [
          { icon: 'i-lucide-star', title: 'Tarjeta 1', text: 'Descripción breve.', imageUrl: '', link: '', linkLabel: '' },
          { icon: 'i-lucide-star', title: 'Tarjeta 2', text: 'Descripción breve.', imageUrl: '', link: '', linkLabel: '' },
          { icon: 'i-lucide-star', title: 'Tarjeta 3', text: 'Descripción breve.', imageUrl: '', link: '', linkLabel: '' }
        ]
      }
    case 'buttons':
      return { ...base, align: 'left', links: [{ label: 'Botón', link: '/', icon: '', variant: 'solid' }] }
    case 'divider':
      return { ...base, title: '' }
  }
}

export function createColumnsBlock(layout = '6-6'): Record<string, unknown> {
  return {
    id: newBlockId(),
    type: 'columns',
    title: '',
    description: '',
    layout,
    columns: columnSpans(layout).map(() => ({ id: newBlockId('col'), blocks: [] }))
  }
}

/**
 * Cambia la distribución de un bloque de columnas: crea las columnas que falten y, si sobran,
 * pasa sus bloques a la última columna que queda (no se pierde nada).
 */
export function applyColumnLayout(block: { layout?: string, columns?: Array<{ id: string, blocks: unknown[] }> }, layout: string) {
  const count = columnSpans(layout).length
  const columns = Array.isArray(block.columns) ? block.columns : []
  while (columns.length < count) columns.push({ id: newBlockId('col'), blocks: [] })
  if (columns.length > count) {
    const removed = columns.splice(count)
    columns[count - 1]!.blocks.push(...removed.flatMap(column => column.blocks))
  }
  block.columns = columns
  block.layout = layout
}
