// Borrado lógico de las tablas de datos (las que tienen fecha_borrado, ver server/db/auditoria.ts).
// Borrar marca el registro (fecha_borrado, borrado_por) en vez de eliminarlo, siguiendo las claves foráneas
// como lo hacía el borrado físico:
//   ON DELETE CASCADE          → los hijos con borrado lógico se marcan con la misma fecha
//   RESTRICT / NO ACTION       → si hay hijos vivos, no se marca (409)
//   SET NULL                   → los hijos se quedan como están
// Las tablas sin borrado lógico (comisiones, usuarios_clientes…) no se tocan al marcar.
// Recuperar quita la marca al registro y a los hijos marcados con él (misma fecha). Borrar del todo
// solo se puede con un registro ya marcado; ahí actúan las claves foráneas de PostgreSQL de siempre.
import { sql, type SQL } from 'drizzle-orm'

export const COLUMNA_BORRADO = 'fecha_borrado'

interface Ejecutor { execute: (query: SQL) => Promise<unknown> }
type Fila = Record<string, unknown>

interface Relacion {
  hija: string
  padre: string
  /** confdeltype: c cascade, r restrict, a no action, n set null, d set default. */
  tipo: string
  columnas: string[]
  referencias: string[]
}

// postgres-js devuelve las filas como array; PGlite (tests), en .rows.
const filas = <T = Fila>(resultado: unknown) => (Array.isArray(resultado) ? resultado : (resultado as { rows?: T[] })?.rows ?? []) as T[]

/** true si la tabla marca para borrar en vez de eliminar. */
export async function tieneBorradoLogico(tabla: string) {
  const { columns } = await getTableColumns(tabla)
  return columns.has(COLUMNA_BORRADO)
}

/** Fecha de la marca con precisión de milisegundos: así se compara igual en JavaScript y en PostgreSQL. */
const fechaMarca = (valor: unknown) => new Date(valor as string).toISOString()

async function relaciones(tx: Ejecutor, tabla: string, sentido: 'hijas' | 'padres'): Promise<Relacion[]> {
  const lado = sentido === 'hijas' ? sql`c.confrelid` : sql`c.conrelid`
  const resultado = await tx.execute(sql`
    SELECT
      (SELECT relname FROM pg_class WHERE oid = c.conrelid) AS hija,
      (SELECT relname FROM pg_class WHERE oid = c.confrelid) AS padre,
      c.confdeltype::text AS tipo,
      (SELECT string_agg(a.attname, ',' ORDER BY k.o) FROM unnest(c.conkey) WITH ORDINALITY AS k(n, o)
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n) AS columnas,
      (SELECT string_agg(a.attname, ',' ORDER BY k.o) FROM unnest(c.confkey) WITH ORDINALITY AS k(n, o)
        JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n) AS referencias
    FROM pg_constraint c
    WHERE c.contype = 'f'
      AND ${lado} = (SELECT oid FROM pg_class WHERE relname = ${tabla} AND relnamespace = 'public'::regnamespace)`)
  return filas<{ hija: string, padre: string, tipo: string, columnas: string, referencias: string }>(resultado)
    .map(fila => ({ ...fila, columnas: fila.columnas.split(','), referencias: fila.referencias.split(',') }))
}

/**
 * Condición «(columnas) IN (valores de las filas)», comparando como texto.
 * Las filas sin valor en alguna columna no cuentan. Sin valores, una condición falsa.
 */
function enValores(columnas: string[], campos: string[], origen: Fila[]): SQL {
  const tuplas = origen
    .map(fila => campos.map(campo => fila[campo]))
    .filter(valores => valores.every(valor => valor !== null && valor !== undefined))
  if (tuplas.length === 0) return sql`false`
  const izquierda = sql.join(columnas.map(columna => sql`${sql.identifier(columna)}::text`), sql`, `)
  const derecha = sql.join(tuplas.map(valores => sql`(${sql.join(valores.map(valor => sql`${String(valor)}`), sql`, `)})`), sql`, `)
  return sql`(${izquierda}) IN (${derecha})`
}

/**
 * Marca para borrar las filas vivas de `tabla` que cumplen `filtro`, y en cascada sus hijos.
 * Devuelve cuántos registros quedan marcados en total (el propio y los hijos).
 */
export async function marcarParaBorrar(tx: Ejecutor, tabla: string, filtro: SQL, usuario: number | null, fecha = new Date().toISOString()): Promise<number> {
  const candidatas = filas(await tx.execute(sql`
    SELECT * FROM ${sql.identifier(tabla)} WHERE (${filtro}) AND fecha_borrado IS NULL`))
  if (candidatas.length === 0) return 0

  // Primero se comprueba que nada vivo lo impide (RESTRICT / NO ACTION), antes de marcar nada.
  const hijas: Array<Relacion & { condicion: SQL }> = []
  for (const relacion of await relaciones(tx, tabla, 'hijas')) {
    if (!await tieneBorradoLogico(relacion.hija)) continue
    const condicion = enValores(relacion.columnas, relacion.referencias, candidatas)
    if (relacion.tipo === 'r' || relacion.tipo === 'a') {
      const [vivas] = filas<{ n: number | string }>(await tx.execute(sql`
        SELECT count(*) AS n FROM ${sql.identifier(relacion.hija)} WHERE (${condicion}) AND fecha_borrado IS NULL`))
      if (Number(vivas?.n) > 0) {
        throw createError({
          statusCode: 409,
          message: `No se puede marcar para borrar: tiene ${vivas!.n} registro(s) en «${relacion.hija}» que dependen de él. Márcalos antes.`
        })
      }
    } else if (relacion.tipo === 'c') {
      hijas.push({ ...relacion, condicion })
    }
  }

  const { primaryKey } = await getTableColumns(tabla)
  const seleccion = primaryKey ? enValores([primaryKey], [primaryKey], candidatas) : filtro
  await tx.execute(sql`
    UPDATE ${sql.identifier(tabla)} SET fecha_borrado = ${fecha}::timestamptz, borrado_por = ${usuario}
    WHERE (${seleccion}) AND fecha_borrado IS NULL`)

  let total = candidatas.length
  for (const relacion of hijas) total += await marcarParaBorrar(tx, relacion.hija, relacion.condicion, usuario, fecha)
  return total
}

/**
 * Recupera las filas marcadas de `tabla` que cumplen `filtro` y los hijos que se marcaron con ellas.
 * El registro no se recupera si depende de otro que sigue marcado (409): hay que recuperar antes ese.
 */
export async function recuperar(tx: Ejecutor, tabla: string, filtro: SQL): Promise<number> {
  const marcadas = filas(await tx.execute(sql`
    SELECT * FROM ${sql.identifier(tabla)} WHERE (${filtro}) AND fecha_borrado IS NOT NULL`))
  if (marcadas.length === 0) return 0

  for (const relacion of await relaciones(tx, tabla, 'padres')) {
    if (relacion.padre === tabla || relacion.tipo === 'n' || relacion.tipo === 'd') continue
    if (!await tieneBorradoLogico(relacion.padre)) continue
    const condicion = enValores(relacion.referencias, relacion.columnas, marcadas)
    const [padre] = filas(await tx.execute(sql`
      SELECT 1 FROM ${sql.identifier(relacion.padre)} WHERE (${condicion}) AND fecha_borrado IS NOT NULL LIMIT 1`))
    if (padre) {
      throw createError({
        statusCode: 409,
        message: `No se puede recuperar: depende de un registro de «${relacion.padre}» que está marcado para borrar. Recupera antes ese.`
      })
    }
  }
  return await recuperarConHijos(tx, tabla, marcadas)
}

/** Quita la marca a las filas y, por cada fecha de marca, a los hijos en cascada marcados con esa fecha. */
async function recuperarConHijos(tx: Ejecutor, tabla: string, marcadas: Fila[]): Promise<number> {
  const { primaryKey } = await getTableColumns(tabla)
  const clave = primaryKey ? [primaryKey] : []
  if (clave.length === 0) throw createError({ statusCode: 400, message: `La tabla '${tabla}' necesita una clave primaria para recuperar registros.` })

  await tx.execute(sql`
    UPDATE ${sql.identifier(tabla)} SET fecha_borrado = NULL, borrado_por = NULL
    WHERE ${enValores(clave, clave, marcadas)}`)
  let total = marcadas.length

  const hijas = (await relaciones(tx, tabla, 'hijas')).filter(relacion => relacion.tipo === 'c')
  const porFecha = new Map<string, Fila[]>()
  for (const fila of marcadas) {
    const fecha = fechaMarca(fila[COLUMNA_BORRADO])
    porFecha.set(fecha, [...(porFecha.get(fecha) ?? []), fila])
  }
  for (const [fecha, grupo] of porFecha) {
    for (const relacion of hijas) {
      if (!await tieneBorradoLogico(relacion.hija)) continue
      const hijos = filas(await tx.execute(sql`
        SELECT * FROM ${sql.identifier(relacion.hija)}
        WHERE (${enValores(relacion.columnas, relacion.referencias, grupo)})
          AND date_trunc('milliseconds', fecha_borrado) = date_trunc('milliseconds', ${fecha}::timestamptz)`))
      if (hijos.length > 0) total += await recuperarConHijos(tx, relacion.hija, hijos)
    }
  }
  return total
}

/**
 * Borra del todo las filas que cumplen `filtro` y ya están marcadas para borrar.
 * Si otros registros dependen de ellas y la clave foránea no lo permite, 409.
 */
export async function borrarDelTodo(tx: Ejecutor, tabla: string, filtro: SQL): Promise<Fila[]> {
  try {
    return filas(await tx.execute(sql`
      DELETE FROM ${sql.identifier(tabla)} WHERE (${filtro}) AND fecha_borrado IS NOT NULL RETURNING *`))
  } catch (error) {
    const codigo = (error as { code?: string, cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code
    if (codigo === '23503') {
      throw createError({ statusCode: 409, message: 'No se puede borrar del todo: hay otros registros que dependen de él.' })
    }
    throw error
  }
}

/** Condición para las consultas: solo lo vivo, si la tabla tiene borrado lógico (columnas = las de la tabla). */
export function soloVivos(columns: Map<string, string> | Set<string>, alias?: string): SQL | null {
  if (!columns.has(COLUMNA_BORRADO)) return null
  return alias ? sql`${sql.identifier(alias)}.fecha_borrado IS NULL` : sql`fecha_borrado IS NULL`
}
