// server/plugins/migrations.ts
// ◄— `db` es una variable auto-importada globalmente por Nitro (registrada por @nuxthub/core
// mediante `addServerImports({ name: 'db', from: '@nuxthub/db' })`), así que NO se importa aquí.
// El cliente Drizzle real usa el driver 'postgres-js', por lo que el migrador correcto
// es 'drizzle-orm/postgres-js/migrator' (no 'node-postgres').
import { migrate } from 'drizzle-orm/postgres-js/migrator'

export default defineNitroPlugin(async () => {
  // @nuxthub/core ya aplica las migraciones automáticamente en modo desarrollo
  // (applyMigrationsDuringDev). Como en nuxt.config.ts tenemos
  // applyMigrationsDuringBuild: false (para evitar el error de build en Vercel),
  // este plugin se encarga de aplicarlas en producción al arrancar el servidor.
  if (import.meta.dev) return

  try {
    console.log('⏳ Aplicando migraciones pendientes en PostgreSQL...')
    // La carpeta real generada por drizzle-kit es 'server/db/migrations/postgresql'
    await migrate(db, { migrationsFolder: './server/db/migrations/postgresql' })
    console.log('✅ Migraciones aplicadas con éxito.')
  } catch (error) {
    console.error('❌ Error aplicando migraciones en el arranque:', error)
  }
})
