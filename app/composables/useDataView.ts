import type { DataRow, DataViewRequest } from '#shared/utils/data-views'

/**
 * Filas de un bloque genérico de datos (/api/db/data-view). `request` devuelve null mientras el bloque
 * no deba consultar (por ejemplo, si espera el valor del selector de registro). Se vuelve a pedir al
 * cambiar la petición (otro registro en el selector, otra configuración).
 */
export function useDataView(key: string, request: () => DataViewRequest | null) {
  const requestFetch = useRequestFetch()
  const body = computed(request)
  const bodyKey = computed(() => JSON.stringify(body.value))

  const { data, status, error } = useAsyncData(
    () => `data-view-${key}-${bodyKey.value}`,
    async () => {
      if (!body.value) return [] as DataRow[]
      const result = await requestFetch<{ rows: DataRow[] }>('/api/db/data-view', { method: 'POST', body: body.value })
      return result.rows
    },
    { default: () => [] as DataRow[] }
  )

  const errorMessage = computed(() => {
    const payload = error.value?.data as { message?: unknown } | undefined
    return typeof payload?.message === 'string' ? payload.message : (error.value ? 'No se pudieron cargar los datos.' : '')
  })

  return { rows: data, status, error, errorMessage, waiting: computed(() => body.value === null) }
}
