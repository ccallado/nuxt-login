// Botones con acciones ("macros") de los formularios de las páginas dinámicas.
// Son declarativos: no ejecutan código, solo abren una página o una URL construida con los valores
// del registro cargado en el formulario. Lo usan el creador de páginas, la página y la validación del servidor.

export const FORM_BUTTON_ACTIONS = {
  'open-page': 'Abrir página de la aplicación',
  'open-url': 'Abrir URL externa'
} as const

export type FormButtonAction = keyof typeof FORM_BUTTON_ACTIONS

export interface FormButton {
  id: string
  label: string
  icon?: string
  action: FormButtonAction
  /** Destino con marcadores {campo}, por ejemplo /informe?clienteId={id_cliente}. */
  target: string
  /** Abrir en una pestaña nueva (las URL externas siempre se abren en una nueva). */
  newTab?: boolean
}

/** Plantillas listas para usar desde el creador de páginas. */
export const FORM_BUTTON_TEMPLATES: { label: string, button: Omit<FormButton, 'id'> }[] = [
  {
    label: 'Informe del cliente',
    button: {
      label: 'Ver informe',
      icon: 'i-lucide-chart-no-axes-combined',
      action: 'open-page',
      target: '/informe?clienteId={id_cliente}'
    }
  }
]

const PLACEHOLDER = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g

/** Campos que usa el destino ({id_cliente} → id_cliente). */
export function macroPlaceholders(target: string): string[] {
  return [...new Set([...target.matchAll(PLACEHOLDER)].map(match => match[1]!))]
}

/**
 * ¿Es un destino válido para la acción? Las páginas deben ser rutas internas ('/algo', no '//otro-sitio');
 * las URL externas, http o https.
 */
export function isValidMacroTarget(action: FormButtonAction, target: string): boolean {
  const value = target.trim()
  if (action === 'open-page') return value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
  return /^https?:\/\/[^\s/]+/i.test(value)
}

/**
 * Construye la URL sustituyendo cada {campo} por su valor (codificado para la URL).
 * Devuelve los campos sin valor en `missing` para que la página pida seleccionar un registro.
 */
export function buildMacroUrl(button: Pick<FormButton, 'action' | 'target'>, values: Record<string, unknown>) {
  const missing: string[] = []
  const url = button.target.trim().replace(PLACEHOLDER, (_, field: string) => {
    const value = values[field]
    if (value === undefined || value === null || value === '') {
      missing.push(field)
      return ''
    }
    return encodeURIComponent(String(value))
  })
  return { url, missing, valid: isValidMacroTarget(button.action, url) }
}
