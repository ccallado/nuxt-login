// server/plugins/migrations.ts
// ◄— `db` es una variable auto-importada globalmente por Nitro (registrada por @nuxthub/core
// mediante `addServerImports({ name: 'db', from: '@nuxthub/db' })`), así que NO se importa aquí.
// El cliente Drizzle real usa el driver 'postgres-js', por lo que el migrador correcto
// es 'drizzle-orm/postgres-js/migrator' (no 'node-postgres').
import { migrate } from 'drizzle-orm/postgres-js/migrator'

const MAX_RETRIES = 15
const RETRY_DELAY_MS = 3000

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export default defineNitroPlugin(async () => {
  // @nuxthub/core ya aplica las migraciones automáticamente en modo desarrollo
  // (applyMigrationsDuringDev). Como en nuxt.config.ts tenemos
  // applyMigrationsDuringBuild: false (para evitar el error de build en Vercel),
  // este plugin se encarga de aplicarlas en producción al arrancar el servidor.
  if (import.meta.dev) return

  let lastError: unknown = null

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(`⏳ Aplicando migraciones pendientes en PostgreSQL... (intento ${attempt}/${MAX_RETRIES})`)
      // La carpeta real generada por drizzle-kit es 'server/db/migrations/postgresql'
      await migrate(db, { migrationsFolder: './server/db/migrations/postgresql' })
      console.log('✅ Migraciones aplicadas con éxito.')

      console.log('🌱 Ejecutando seed inicial...')
      const { result } = await runTask('seed')
      console.log('✅ Seed completado:', result)
      return
    } catch (error) {
      lastError = error
      console.error(`❌ Error aplicando migraciones (intento ${attempt}/${MAX_RETRIES}):`, error)
      if (attempt < MAX_RETRIES) {
        console.log(`⏳ Reintentando en ${RETRY_DELAY_MS / 1000}s...`)
        await sleep(RETRY_DELAY_MS)
      }
    }
  }

  console.error('💥 No se pudieron aplicar las migraciones después de varios intentos. Último error:', lastError)
})
