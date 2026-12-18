import { z } from 'zod'

export type Page = z.infer<typeof createPageSchema>

export type PageListItem = {
  id: string
  slug: string
  title: string
  createdAt: string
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
  'dynamic-table'
])

const formFieldSchema = z.object({
  id: z.string(),
  type: z.string(),
  label: z.string(),
  required: z.boolean().optional()
})

const availableColumnSchema = z.object({
  id: z.string(),
  label: z.string(),
  visible: z.boolean().optional().default(true)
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

const baseBlockSchema = z.object({
  id: z.string(),
  type: blockTypeSchema,
  title: z.string(),
  description: z.string().optional(),

  // Propiedades opcionales si es un Formulario
  formId: z.string().optional(),
  schemaType: z.string().optional(),
  fields: z.array(formFieldSchema).optional(),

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
  queryParamSource: z.string().optional().default('')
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
        ).optional().default([])
      })
    )
  })
})
