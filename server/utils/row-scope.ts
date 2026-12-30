import type { User } from '#auth-utils'
import { sql, type SQL } from 'drizzle-orm'

/**
 * Filas que puede ver el usuario en las tablas de clientes, la misma regla que /api/informe:
 * en cualquier tabla con columna id_cliente, CLIENTE 01 (o '*') ve todos los clientes y el resto
 * solo los que tiene asociados en usuarios_clientes.
 *
 * Devuelve la condición SQL que hay que añadir al WHERE, o null si no hace falta filtrar.
 * `alias` es el nombre o alias de la tabla en la consulta (por defecto, sin prefijo).
 */
export function clientRowScope(
  user: Pick<User, 'id' | 'authorizations'>,
  columns: Map<string, string> | Set<string>,
  alias?: string
): SQL | null {
  if (!columns.has('id_cliente')) return null
  if (hasAuthority(user, 'CLIENTE', '01')) return null

  const column = alias ? sql`${sql.identifier(alias)}.${sql.identifier('id_cliente')}` : sql.identifier('id_cliente')
  return sql`${column} IN (SELECT ${sql.identifier('id_cliente')} FROM ${sql.identifier('usuarios_clientes')} WHERE ${sql.identifier('user_id')} = ${user.id})`
}
