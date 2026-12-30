import { z } from 'zod'
import { FORM_BUTTON_ACTIONS, isValidMacroTarget, type FormButtonAction } from '../utils/form-macros'
import { FK_MAX_DISPLAY_FIELDS, FK_MAX_SEPARATOR_LENGTH } from '../utils/fk-display'
import {
  BUTTON_VARIANTS, COLUMN_CHILD_TYPES, COLUMN_LAYOUTS, CONTENT_BLOCK_TYPES, HEADING_LEVELS, TEXT_ALIGNS,
  isSafeImageUrl, isSafeLink, normalizeImageUrl
} from '../utils/page-blocks'
import {
  CHART_TYPES, DATA_VIEW_BLOCK_TYPES, GROUP_MODES, MAX_FIELD_COLUMNS, MAX_VIEW_FIELDS, SUMMARY_LAYOUTS, VIEW_FORMATS
} from '../utils/data-views'

export type Page = z.infer<typeof createPageSchema>

export type PageListItem = {
  id: string
  slug: string
  title: string
  fechaCreacion: string | null
  layout: {
    middleware?: string[]
    layout?: string
    autobj?: string[]
    autact?: string[]
    autvar?: Record<string, unknown>
  }
}

// shared/zod/page.schema.ts

const blockTypeSchema = z.enum([
  'form-fields',
  'form-fields-tabs',
  'sap-tabs',
  'stat-cards',
  'sap-logs',
  'code-viewer',
  'dynamic-table',
  // Contenido web (shared/utils/page-blocks.ts) y columnas
  ...CONTENT_BLOCK_TYPES,
  'columns',
  // Bloques genéricos de datos (shared/utils/data-views.ts)
  ...DATA_VIEW_BLOCK_TYPES
])

// Enlaces e imágenes de los bloques de contenido: rutas internas, anclas o http(s); nunca javascript: ni data:
const linkField = z.string().max(2000).optional().default('')
  .refine(isSafeLink, 'Enlace no válido: usa una ruta que empiece por /, un ancla #… o una URL http(s).')
const imageField = z.preprocess(normalizeImageUrl, z.string().max(2000))
  .refine(isSafeImageUrl, 'Imagen no válida: usa el nombre de un archivo de public (imagen.png) o una URL http(s).')

const linkButtonSchema = z.object({
  label: z.string().max(120),
  link: linkField,
  icon: z.string().max(80).optional().default(''),
  variant: z.enum(BUTTON_VARIANTS).optional().default('solid')
})

const slideSchema = z.object({
  imageUrl: imageField,
  title: z.string().max(200).optional().default(''),
  text: z.string().max(2000).optional().default(''),
  link: linkField
})

const cardSchema = z.object({
  icon: z.string().max(80).optional().default(''),
  title: z.string().max(200).optional().default(''),
  text: z.string().max(4000).optional().default(''),
  imageUrl: imageField,
  link: linkField,
  linkLabel: z.string().max(120).optional().default('')
})

const formFieldSchema = z.object({
  id: z.string(),
  type: z.string(),
  label: z.string(),
  required: z.boolean().optional()
})

// Botón con acción de un formulario (ver shared/utils/form-macros.ts)
const formButtonSchema = z.object({
  id: z.string(),
  label: z.string().min(1, 'El botón necesita un texto.'),
  icon: z.string().optional(),
  action: z.enum(Object.keys(FORM_BUTTON_ACTIONS) as [FormButtonAction, ...FormButtonAction[]]),
  target: z.string().min(1, 'El botón necesita un destino.'),
  newTab: z.boolean().optional().default(false)
}).refine(button => isValidMacroTarget(button.action, button.target), {
  message: 'Destino no válido: una página debe empezar por / y una URL externa por http:// o https://.',
  path: ['target']
})

const availableColumnSchema = z.object({
  id: z.string(),
  label: z.string(),
  visible: z.boolean().optional().default(true),
  // Columna clave foránea: qué mostrar del registro relacionado (ver shared/utils/fk-display.ts)
  fkDisplay: z.union([z.string(), z.array(z.string()).max(FK_MAX_DISPLAY_FIELDS)]).optional(),
  // Separador entre los campos cuando fkDisplay tiene varios
  fkSeparator: z.string().max(FK_MAX_SEPARATOR_LENGTH).optional()
})

const statSchema = z.object({
  label: z.string(),
  value: z.string(),
  change: z.string().optional(),
  icon: z.string().optional()
})

const logSchema = z.object({
  admin: z.string(),
  action: z.string(),
  user: z.string().optional().default('Todos'),
  date: z.string()
})

// Bloques genéricos de datos (block.view). El servidor vuelve a validar cada columna contra la tabla real
// en /api/db/data-view: aquí solo se exige que sean identificadores y se acotan los tamaños.
// Los desplegables vacíos del editor llegan como '' o null: cuentan como "sin valor".
const emptyToUndefined = (value: unknown) => (value === '' || value === null ? undefined : value)
const viewIdentifier = z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'Nombre de tabla o columna no válido.').max(63)
const optionalIdentifier = z.preprocess(emptyToUndefined, viewIdentifier.optional())
const viewSeparator = z.string().max(FK_MAX_SEPARATOR_LENGTH).optional()
const viewColumns = z.array(viewIdentifier).max(MAX_FIELD_COLUMNS)

const viewFieldSchema = z.object({
  id: z.string().max(60),
  label: z.string().max(150).optional().default(''),
  columns: viewColumns.min(1, 'Cada campo necesita al menos una columna.'),
  denominator: viewColumns.optional(),
  separator: viewSeparator,
  format: z.enum(VIEW_FORMATS).optional().default('text'),
  color: z.preprocess(emptyToUndefined, z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color no válido (#rrggbb).').optional())
})
const viewFieldsSchema = z.array(viewFieldSchema).max(MAX_VIEW_FIELDS)
const orderDirSchema = z.preprocess(emptyToUndefined, z.enum(['asc', 'desc']).optional())

const dataViewSchema = z.object({
  tableName: viewIdentifier,
  filterColumn: optionalIdentifier,
  filterParam: optionalIdentifier,
  yearColumn: optionalIdentifier,
  year: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1900).max(2200).optional()),
  orderBy: optionalIdentifier,
  orderDir: orderDirSchema,
  groupBy: z.object({
    column: viewIdentifier,
    mode: z.enum(GROUP_MODES),
    labelColumns: viewColumns.optional(),
    labelSeparator: viewSeparator,
    label: z.string().max(150).optional()
  }).optional(),
  fields: viewFieldsSchema.optional().default([]),
  layout: z.enum(SUMMARY_LAYOUTS).optional(),
  chartType: z.enum(CHART_TYPES).optional(),
  showTotals: z.boolean().optional(),
  highlightLast: z.boolean().optional(),
  note: z.string().max(2000).optional(),
  pickerParam: optionalIdentifier,
  valueColumn: optionalIdentifier,
  labelColumns: viewColumns.optional(),
  labelSeparator: viewSeparator,
  pickerLabel: z.string().max(100).optional(),
  showPrint: z.boolean().optional(),
  titleFields: viewFieldsSchema.optional(),
  subtitleFields: viewFieldsSchema.optional(),
  badgeColumn: optionalIdentifier,
  detail: z.object({
    tableName: viewIdentifier,
    linkColumn: viewIdentifier,
    parentColumn: viewIdentifier,
    title: z.string().max(150).optional(),
    fields: viewFieldsSchema.optional().default([]),
    orderBy: optionalIdentifier,
    orderDir: orderDirSchema
  }).optional()
})

const baseBlockSchema = z.object({
  id: z.string(),
  type: blockTypeSchema,
  title: z.string(),
  description: z.string().optional(),

  // Propiedades opcionales si es un Formulario
  formId: z.string().optional(),
  schemaType: z.string().optional(),
  fields: z.array(formFieldSchema).optional(),
  buttons: z.array(formButtonSchema).optional().default([]),

  // Propiedades opcionales si es Gestión SAP
  tableTitle: z.string().optional(),
  assignTitle: z.string().optional(),

  // Tabla Dinámica Universal
  tableName: z.string().optional().default('propiedades'),
  availableColumns: z.array(availableColumnSchema).optional().default([]),

  // Indicadores (stat-cards)
  stats: z.array(statSchema).optional().default([]),

  // Historial de Auditoría (sap-logs)
  logs: z.array(logSchema).optional().default([]),

  code: z.string().optional().default(''),
  apiPut: z.string().optional().default('/api/db/save-form?table=propiedades'),

  // Acción al hacer clic en una fila de la tabla dinámica
  onRowClickAction: z.enum(['fill-form', 'open-page']).optional().default('fill-form'),
  targetPage: z.string().optional().default(''),
  targetParam: z.string().optional().default('id'),

  // Filtrar la tabla dinámica por un parámetro de la URL (query param)
  filterByQueryParam: z.boolean().optional().default(false),
  queryParamField: z.string().optional().default(''),
  queryParamSource: z.string().optional().default(''),

  // Bloques de contenido web (hero, heading, text, image, carousel, cards, buttons, divider)
  level: z.enum(HEADING_LEVELS).optional(),
  align: z.enum(TEXT_ALIGNS).optional(),
  text: z.string().max(20000).optional(),
  imageUrl: imageField.optional(),
  alt: z.string().max(300).optional(),
  caption: z.string().max(500).optional(),
  autoplay: z.boolean().optional(),
  slides: z.array(slideSchema).max(30).optional(),
  items: z.array(cardSchema).max(48).optional(),
  cardColumns: z.number().int().min(1).max(4).optional(),
  links: z.array(linkButtonSchema).max(12).optional(),

  // Bloques genéricos de datos: tabla, filtros, campos y opciones de cada tipo
  view: dataViewSchema.optional(),

  // Bloque de columnas: distribución sobre 12 (ver COLUMN_LAYOUTS)
  layout: z.enum(COLUMN_LAYOUTS.map(item => item.value) as [string, ...string[]]).optional()
})

// Dentro de una columna: contenido web, tablas dinámicas y métricas (no formularios ni otras columnas)
const columnChildSchema = baseBlockSchema.refine(
  block => (COLUMN_CHILD_TYPES as readonly string[]).includes(block.type),
  { message: 'Este tipo de bloque no se puede poner dentro de una columna.', path: ['type'] }
)

const columnSchema = z.object({
  id: z.string(),
  blocks: z.array(columnChildSchema).optional().default([])
})

export const createPageSchema = z.object({
  slug: z.string().min(1).regex(/^[a-zA-Z0-9\-_/]+$/),
  title: z.string().min(1),
  meta: z.object({
    layout: z.string().optional().default('default'),
    middleware: z.array(z.string()).optional().default([]),
    obj_req: z.string().min(1, 'El objeto de autorización (obj_req) es obligatorio'),
    act_req: z.string().min(2, 'La actividad SAP (act_req) debe tener 2 caracteres') // Ej: '01', '02', '03'
  }).optional(),
  content: z.object({
    blocks: z.array(
      baseBlockSchema.extend({
        tabs: z.array(
          z.object({
            id: z.string(),
            label: z.string(),
            icon: z.string().optional(),
            blocks: z.array(baseBlockSchema).optional().default([])
          })
        ).optional().default([]),
        columns: z.array(columnSchema).max(4).optional()
      })
    )
  })
})
