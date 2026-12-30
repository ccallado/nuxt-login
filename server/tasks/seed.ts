import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'csv-parse/sync'
// hub:db:schema junta server/db/schema.ts y las tablas generadas en server/db/schema/*.ts
import * as schema from 'hub:db:schema'
import { drizzle } from 'drizzle-orm/postgres-js'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { getTableColumns, is, sql } from 'drizzle-orm'
import postgres from 'postgres'

const schemaTables = schema as unknown as Record<string, PgTable | undefined>

// Las tablas generadas se exportan como table_<nombre>: también se buscan por su nombre en PostgreSQL.
const tablesBySqlName = new Map<string, PgTable>()
for (const value of Object.values(schema)) {
  if (is(value, PgTable)) tablesBySqlName.set(getTableConfig(value).name, value)
}

export default defineTask({
  meta: {
    name: 'db:seed',
    description: 'Carga automáticamente todos los archivos CSV en la base de datos de NuxtHub'
  },
  async run() {
    const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL

    if (!databaseUrl) {
      throw new Error('Missing POSTGRES_URL or DATABASE_URL environment variable')
    }

    const client = postgres(databaseUrl)
    const db = drizzle(client, { schema })

    try {
      const csvDir = path.resolve(process.cwd(), 'server/db/seeds')

      if (!fs.existsSync(csvDir)) {
        return { result: 'Error: El directorio server/db/seeds no existe' }
      }

      const files = fs.readdirSync(csvDir)
        .filter(file => file.endsWith('.csv'))
        .sort()

      if (files.length === 0) {
        return { result: 'No se encontraron archivos .csv para cargar' }
      }

      const summary: string[] = []

      for (const file of files) {
        const rawName = file.replace(/^\d+_/, '').replace(/\.csv$/, '')
        const camelName = rawName.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())
        const tableName = schemaTables[camelName] ? camelName : rawName
        const table = schemaTables[tableName] ?? tablesBySqlName.get(rawName)

        if (!table) {
          console.warn(`⚠️ No se encontró la tabla "${camelName}" (ni "${rawName}") en el esquema. Saltando ${file}...`)
          continue
        }

        const filePath = path.join(csvDir, file)
        const fileContent = fs.readFileSync(filePath, 'utf-8')

        const records = parse(fileContent, {
          columns: (header: string[]) =>
            header.map(col => col.replace(/_([a-z0-9])/gi, (_, letter) => letter.toUpperCase())),
          skip_empty_lines: true,
          // Acepta saltos de línea de Windows y de Linux mezclados (editar un CSV con otro editor
          // no debe romper el seed: con uno solo, una fila con el otro salto se pega a la siguiente).
          record_delimiter: ['\r\n', '\n'],
          trim: true,
          cast: (value, context) => {
            if (context.header) return value
            if (value === '' || value.toLowerCase() === 'null') return null
            if (value.toLowerCase() === 'true') return true
            if (value.toLowerCase() === 'false') return false
            if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
            if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value)) {
              const date = new Date(value)
              if (!isNaN(date.getTime())) return date
            }
            if (!isNaN(Number(value)) && !/^0\d+/.test(value)) return Number(value)
            return value
          }
        })

        // Columnas json/jsonb: el CSV trae el JSON como texto; sin convertirlo se guardaría un string JSON
        // ("{\"blocks\":…}") y la aplicación no encontraría ni los bloques ni los permisos (meta.obj_req).
        const jsonColumns = Object.entries(getTableColumns(table))
          .filter(([, column]) => column.dataType === 'json')
          .map(([key]) => key)
        for (const [index, record] of (records as Record<string, unknown>[]).entries()) {
          for (const key of jsonColumns) {
            const value = record[key]
            if (typeof value !== 'string') continue
            try {
              record[key] = JSON.parse(value)
            } catch {
              throw new Error(`${file}, fila ${index + 2}: la columna "${key}" no tiene un JSON válido.`)
            }
          }
        }

        if (records.length > 0) {
          const tableConfig = getTableConfig(table)
          const hasGeneratedAlways = tableConfig.columns.some(
            col => col.generatedIdentity?.type === 'always'
          )

          if (hasGeneratedAlways) {
            await db
              .insert(table)
              .overridingSystemValue()
              .values(records)
              .onConflictDoNothing()
          } else {
            await db
              .insert(table)
              .values(records)
              .onConflictDoNothing()
          }

          // Sincroniza la secuencia del id (identity o serial) con el último ID cargado; si no, el siguiente
          // registro creado desde la aplicación chocaría con un ID del CSV. Sin secuencia no hace nada.
          // Solo con id numérico (pages usa uuid y MAX(uuid) ni siquiera existe).
          if (tableConfig.columns.some(col => col.name === 'id' && (col.dataType === 'number' || col.dataType === 'bigint'))) {
            await db.execute(sql`
              SELECT setval(seq, COALESCE((SELECT MAX(id) FROM ${sql.identifier(tableConfig.name)}), 1), true)
              FROM (SELECT pg_get_serial_sequence(${`"${tableConfig.name}"`}, 'id') AS seq) AS s
              WHERE seq IS NOT NULL
            `)
          }

          const msg = `✅ ${file} -> ${records.length} registros en "${tableName}"`
          console.log(msg)
          summary.push(msg)
        }
      }

      return {
        result: 'Seed completado',
        details: summary
      }
    } finally {
      await client.end()
    }
  }
})
