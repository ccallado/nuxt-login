// Esquemas Zod para la tabla técnicos
import { z } from 'zod'

export const tecnicosInsertSchema = z.object({
  nombre: z.string().min(1, 'El nombre es obligatorio').max(255)
})

export const tecnicosSelectSchema = tecnicosInsertSchema.extend({
  id: z.number().int()
})

export type TecnicosInsert = z.output<typeof tecnicosInsertSchema>
export type TecnicosSelect = z.output<typeof tecnicosSelectSchema>
