// Identificador de esta ventana (pestaña) del navegador, nuevo en cada carga de la página. Va en la cabecera
// x-ventana de todas las peticiones a nuestro servidor: los bloqueos de registros son de la ventana, de modo que
// otra ventana de la misma sesión también recibe el aviso de «registro bloqueado» (server/utils/bloqueos.ts).
//
// Se envuelve window.fetch y no $fetch: Nuxt guarda su propia copia de $fetch al cargar sus módulos
// (useRequestFetch, useFetch…), antes de que corra este plugin, pero ofetch llama a globalThis.fetch en cada
// petición, así que por aquí pasan todas.
export default defineNuxtPlugin({
  name: 'ventana',
  enforce: 'pre',
  setup() {
    const ventana = crypto.randomUUID()
    const fetchOriginal = window.fetch.bind(window)

    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href)
      if (url.origin !== window.location.origin) return fetchOriginal(input, init)

      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      headers.set('x-ventana', ventana)
      return fetchOriginal(input, { ...init, headers })
    }

    return { provide: { ventana } }
  }
})
