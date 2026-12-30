// server/plugins/migrations.ts
// Producción: aplica las migraciones al arrancar y carga los datos iniciales (tarea seed).
// En desarrollo las aplica @nuxthub/core (applyMigrationsDuringDev); en nuxt.config.ts
// applyMigrationsDuringBuild está desactivado, así que este plugin es quien las aplica al desplegar.
//
// `db` lo auto-importa Nitro (@nuxthub/core). El driver es postgres-js, de ahí el migrador de postgres-js.
import { sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/postgres-js/migrator'

const MIGRATIONS_FOLDER = './server/db/migrations/postgresql'
const MAX_RETRIES = 15
const RETRY_DELAY_MS = 3000

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Mensaje corto de un error: la causa de PostgreSQL si la hay. Los errores de Drizzle incluyen
 * la consulta con sus parámetros (correos, hashes de contraseña…), que no deben acabar en los registros.
 */
function shortError(error: unknown): string {
  const cause = (error as { cause?: unknown })?.cause
  const { message } = errorInfo(cause ?? error)
  return message.split('\n')[0] || 'Error desconocido'
}

async function usersTableExists() {
  const [row] = await db.execute(sql`SELECT to_regclass('public.users') IS NOT NULL AS exists`) as unknown as { exists: boolean }[]
  return Boolean(row?.exists)
}

/**
 * Aplica las migraciones. Si el registro de Drizzle (drizzle.__drizzle_migrations) las da por aplicadas
 * pero faltan las tablas (porque se borraron a mano), borra ese registro y las vuelve a aplicar:
 * son idempotentes (IF NOT EXISTS) y no tocan las tablas que ya existen.
 */
async function applyMigrations() {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  if (await usersTableExists()) return

  console.warn('⚠️ El registro de migraciones las da por aplicadas, pero falta la tabla "users". Se vuelven a aplicar.')
  await db.execute(sql`DELETE FROM drizzle.__drizzle_migrations`)
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })

  if (!(await usersTableExists())) {
    throw new Error('Tras volver a aplicar las migraciones sigue sin existir la tabla "users". Revisa la base de datos.')
  }
}

export default defineNitroPlugin(async () => {
  if (import.meta.dev) return

  // 1. Migraciones, con reintentos: al arrancar con docker compose la base de datos puede tardar en aceptar conexiones.
  let migrated = false
  for (let attempt = 1; attempt <= MAX_RETRIES && !migrated; attempt++) {
    try {
      console.log(`⏳ Aplicando migraciones pendientes en PostgreSQL... (intento ${attempt}/${MAX_RETRIES})`)
      await applyMigrations()
      console.log('✅ Migraciones aplicadas con éxito.')
      migrated = true
    } catch (error) {
      console.error(`❌ Error aplicando migraciones (intento ${attempt}/${MAX_RETRIES}): ${shortError(error)}`)
      if (attempt < MAX_RETRIES) await sleep(RETRY_DELAY_MS)
    }
  }

  if (!migrated) {
    console.error('💥 No se pudieron aplicar las migraciones después de varios intentos.')
    return
  }

  // Triggers de auditoría en todas las tablas con columnas de auditoría (idempotente).
  try {
    await db.execute(sql`SELECT auditar_tablas()`)
  } catch (error) {
    console.error(`❌ No se pudieron instalar los triggers de auditoría: ${shortError(error)}`)
  }

  // 2. Datos iniciales (una sola vez: reintentar no arregla un error en los CSV).
  try {
    console.log('🌱 Ejecutando seed inicial...')
    const { result } = await runTask('seed')
    console.log('✅ Seed completado:', result)
  } catch (error) {
    console.error(`❌ Error en el seed inicial: ${shortError(error)}`)
  }
})
