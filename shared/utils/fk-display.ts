// Qué muestra una columna de tabla dinámica que es clave foránea (availableColumns[].fkDisplay):
// - vacío: la descripción automática del registro relacionado (displayField, nombre, título…);
// - FK_DISPLAY_VALUE: el valor guardado tal cual (sin buscar en la tabla relacionada);
// - uno o varios campos de la tabla relacionada: esos campos, unidos con fkSeparator (por defecto un espacio).
export const FK_DISPLAY_VALUE = '@valor'
export const FK_DEFAULT_SEPARATOR = ' '
export const FK_MAX_DISPLAY_FIELDS = 5
export const FK_MAX_SEPARATOR_LENGTH = 10

/** Campos elegidos (fkDisplay puede ser un texto, de páginas guardadas antes, o una lista). */
export function fkDisplayFields(fkDisplay: unknown): string[] {
  const list = Array.isArray(fkDisplay) ? fkDisplay : typeof fkDisplay === 'string' ? [fkDisplay] : []
  return list.map(item => String(item).trim()).filter(Boolean)
}
