import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'csv-parse/sync'
import * as schema from '#server/db/schema'
import { drizzle } from 'drizzle-orm/postgres-js'
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import postgres from 'postgres'

const schemaTables = schema as unknown as Record<string, PgTable | undefined>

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
        const table = schemaTables[tableName]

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

            // Sincroniza la secuencia de IDs de PostgreSQL con el último ID del CSV
            await db.execute(
              sql.raw(`SELECT setval(pg_get_serial_sequence('"${tableConfig.name}"', 'id'), COALESCE((SELECT MAX(id) FROM "${tableConfig.name}"), 1), true);`)
            )
          } else {
            await db
              .insert(table)
              .values(records)
              .onConflictDoNothing()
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
