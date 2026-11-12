import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'csv-parse/sync'

export default defineTask({
  meta: {
    name: 'db:seed',
    description: 'Carga automáticamente todos los archivos CSV en la base de datos de NuxtHub'
  },
  async run() {
    const db = useDrizzle()
    const csvDir = path.resolve(process.cwd(), 'server/db/seeds')

    if (!fs.existsSync(csvDir)) {
      return { result: 'Error: El directorio server/db/seeds no existe' }
    }

    // Lee todos los .csv de la carpeta y los ordena alfabéticamente
    // Truco: Nómbralos como 01_users.csv, 02_products.csv para controlar el orden de claves foráneas
    const files = fs.readdirSync(csvDir)
      .filter(file => file.endsWith('.csv'))
      .sort()

    if (files.length === 0) {
      return { result: 'No se encontraron archivos .csv para cargar' }
    }

    const summary: string[] = []

    for (const file of files) {
      // Quita el prefijo numérico opcional (ej. "01_") y la extensión ".csv"
      // "01_users.csv" -> "users"
      const tableName = file.replace(/^\d+_/, '').replace(/\.csv$/, '')

      // Busca la tabla en el esquema auto-importado de NuxtHub (tables)
      const table = tables[tableName as keyof typeof tables]

      if (!table) {
        console.warn(`⚠️ No se encontró la tabla "${tableName}" en el esquema. Saltando ${file}...`)
        continue
      }

      const filePath = path.join(csvDir, file)
      const fileContent = fs.readFileSync(filePath, 'utf-8')

      const records = parse(fileContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        cast: (value, context) => {
          if (context.header) return value
          if (value === '' || value.toLowerCase() === 'null') return null
          if (value.toLowerCase() === 'true') return true
          if (value.toLowerCase() === 'false') return false
          // Convierte a número si es válido y no empieza por 0 (para respetar códigos postales o teléfonos)
          if (!isNaN(Number(value)) && !/^0\d+/.test(value)) return Number(value)
          return value
        }
      })

      if (records.length > 0) {
        await db
          .insert(table)
          .values(records)
          .onConflictDoNothing()

        const msg = `✅ ${file} -> ${records.length} registros en "${tableName}"`
        console.log(msg)
        summary.push(msg)
      }
    }

    return {
      result: 'Seed completado',
      details: summary
    }
  }
})
