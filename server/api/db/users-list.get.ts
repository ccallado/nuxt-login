// server/api/db/users-list.get.ts
// Lista { id, email } que usan las páginas dinámicas para mostrar el email en columnas de usuario
// (propietarioId, creado_por, modificado_por…) y para elegir un usuario en esos campos del formulario.
import { asc, inArray, sql } from 'drizzle-orm'
import { pages, users } from '#server/db/schema'

// Columnas que la pantalla trata como referencia a un usuario aunque no tengan clave foránea
// (mismos nombres que isUserReferenceField en app/pages/[...slug].vue).
const KNOWN_USER_COLUMNS = ['propietarioid', 'creado_por', 'modificado_por']

export default defineEventHandler(async (event) => {
  const user = await requireSessionUser(event)

  // El administrador ve a todos los usuarios.
  if (hasAuthority(user, 'ADMIN', '01')) {
    return db.select({ id: users.id, email: users.email }).from(users).orderBy(asc(users.email))
  }

  // El resto: solo los usuarios que aparecen en las tablas de las páginas que puede abrir, más él mismo.
  const allPages = await db.select({ meta: pages.meta, content: pages.content }).from(pages)
  const tables = new Set<string>()
  for (const page of allPages) {
    if (canOpenPage(user, page.meta ?? null)) collectPageTables(page.content, tables)
  }

  // Si puede abrir una página que lista la propia tabla de usuarios, ya los ve todos allí.
  if (tables.has('users')) {
    return db.select({ id: users.id, email: users.email }).from(users).orderBy(asc(users.email))
  }

  const tableNames = [...tables].filter(t => !CORE_TABLES.has(t) && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(t))
  const ids = new Set<number>([user.id])

  if (tableNames.length > 0) {
    // Columnas de usuario de esas tablas: claves foráneas a users y nombres conocidos.
    const columns = await db.execute(sql`
      SELECT DISTINCT kcu.table_name, kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
        AND ccu.table_name = 'users'
        AND kcu.table_name IN ${tableNames}
      UNION
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ${tableNames}
        AND lower(column_name) IN ${KNOWN_USER_COLUMNS}
    `) as unknown as { table_name: string, column_name: string }[]

    for (const { table_name: tableName, column_name: columnName } of columns) {
      const rows = await db.execute(sql`
        SELECT DISTINCT ${sql.identifier(columnName)}::text AS id
        FROM ${sql.identifier(tableName)}
        WHERE ${sql.identifier(columnName)} IS NOT NULL
      `) as unknown as { id: string }[]
      for (const row of rows) {
        const id = Number(row.id)
        if (Number.isInteger(id)) ids.add(id)
      }
    }
  }

  return db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(inArray(users.id, [...ids]))
    .orderBy(asc(users.email))
})
