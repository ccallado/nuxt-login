<script setup lang="ts">
// Botón «Histórico» del formulario: abre el histórico de modificaciones del registro cargado
// (/api/historial): quién lo creó y modificó, y cada cambio con valor anterior, valor nuevo, fecha,
// usuario anterior y usuario nuevo.
import { getApiErrorMessage } from '~/utils/api-error-message'

interface Cambio {
  id: number
  fecha: string | null
  // baja = marcado para borrar (o borrado en tablas sin borrado lógico); eliminacion = borrado del todo.
  operacion: 'alta' | 'cambio' | 'baja' | 'recuperacion' | 'eliminacion'
  campo: string
  valorAnterior: string | null
  valorNuevo: string | null
  usuarioAnterior: string | null
  usuarioNuevo: string
}
interface Historial {
  registro: { creadoPor: string, fechaCreacion: string | null, modificadoPor: string | null, fechaModificacion: string | null } | null
  cambios: Cambio[]
  limitado: boolean
}

const props = defineProps<{
  tabla: string
  clave: string | number | null | undefined
  /** Campos del formulario, para mostrar su etiqueta en lugar del nombre de la columna. */
  campos?: Array<{ id: string, label?: string }>
  disabled?: boolean
}>()

const abierto = ref(false)
const cargando = ref(false)
const error = ref('')
const datos = ref<Historial | null>(null)
const filtro = ref('')

const OPERACIONES: Record<Cambio['operacion'], { texto: string, color: 'success' | 'info' | 'error' | 'warning' }> = {
  alta: { texto: 'Alta', color: 'success' },
  cambio: { texto: 'Cambio', color: 'info' },
  baja: { texto: 'Baja', color: 'error' },
  recuperacion: { texto: 'Recuperación', color: 'warning' },
  eliminacion: { texto: 'Borrado definitivo', color: 'error' }
}

const etiquetas = computed(() => Object.fromEntries((props.campos || [])
  .filter(campo => campo?.id)
  .map(campo => [campo.id, campo.label || campo.id])))
const etiqueta = (campo: string) => etiquetas.value[campo] ?? campo

const fecha = (value: string | null) => value
  ? new Date(value).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'medium' })
  : '—'

const cambiosFiltrados = computed(() => {
  const texto = filtro.value.trim().toLowerCase()
  const lista = datos.value?.cambios || []
  if (!texto) return lista
  return lista.filter(cambio => [etiqueta(cambio.campo), cambio.campo, cambio.valorAnterior ?? '', cambio.valorNuevo ?? '', cambio.usuarioNuevo, cambio.usuarioAnterior ?? '']
    .some(valor => valor.toLowerCase().includes(texto)))
})

async function abrir() {
  if (props.clave === null || props.clave === undefined || props.clave === '') return
  abierto.value = true
  cargando.value = true
  error.value = ''
  try {
    datos.value = await $fetch<Historial>('/api/historial', { query: { tabla: props.tabla, clave: String(props.clave) } })
  } catch (err) {
    datos.value = null
    error.value = getApiErrorMessage(err, 'No se pudo cargar el histórico.')
  } finally {
    cargando.value = false
  }
}
</script>

<template>
  <UButton
    label="Histórico"
    color="neutral"
    variant="outline"
    icon="i-lucide-history"
    class="w-fit"
    :disabled="disabled || clave === null || clave === undefined || clave === ''"
    @click="abrir"
  />
  <UModal
    v-model:open="abierto"
    :title="`Histórico de ${tabla} · ${clave ?? ''}`"
    description="Modificaciones del registro, de la más reciente a la más antigua."
    :ui="{ content: 'sm:max-w-6xl' }"
  >
    <template #body>
      <div
        v-if="cargando"
        class="p-6 text-center text-sm text-neutral-400"
      >
        Cargando histórico...
      </div>
      <UAlert
        v-else-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="error"
      />
      <div
        v-else-if="datos"
        class="space-y-4"
      >
        <div
          v-if="datos.registro"
          class="grid gap-2 sm:grid-cols-2 text-sm"
        >
          <div class="rounded-md border border-default p-3">
            <p class="text-xs text-muted">
              Creado por
            </p>
            <p class="font-medium">
              {{ datos.registro.creadoPor }}
            </p>
            <p class="text-xs text-muted">
              {{ fecha(datos.registro.fechaCreacion) }}
            </p>
          </div>
          <div class="rounded-md border border-default p-3">
            <p class="text-xs text-muted">
              Modificado por
            </p>
            <p class="font-medium">
              {{ datos.registro.modificadoPor ?? 'Sin modificaciones' }}
            </p>
            <p class="text-xs text-muted">
              {{ fecha(datos.registro.fechaModificacion) }}
            </p>
          </div>
        </div>
        <p
          v-else
          class="text-sm text-muted"
        >
          El registro ya no existe: se muestra su histórico.
        </p>

        <UInput
          v-model="filtro"
          icon="i-lucide-search"
          placeholder="Buscar campo, valor o usuario"
          class="w-full sm:w-80"
        />

        <div class="overflow-x-auto rounded-md border border-default">
          <table class="w-full text-sm">
            <thead class="bg-elevated text-left text-xs text-muted">
              <tr>
                <th class="px-3 py-2 whitespace-nowrap">
                  Fecha del cambio
                </th>
                <th class="px-3 py-2">
                  Operación
                </th>
                <th class="px-3 py-2">
                  Campo
                </th>
                <th class="px-3 py-2">
                  Valor anterior
                </th>
                <th class="px-3 py-2">
                  Valor nuevo
                </th>
                <th class="px-3 py-2">
                  Usuario anterior
                </th>
                <th class="px-3 py-2">
                  Usuario nuevo
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-default">
              <tr
                v-for="cambio in cambiosFiltrados"
                :key="cambio.id"
                class="align-top"
              >
                <td class="px-3 py-2 whitespace-nowrap">
                  {{ fecha(cambio.fecha) }}
                </td>
                <td class="px-3 py-2">
                  <UBadge
                    size="sm"
                    variant="subtle"
                    :color="OPERACIONES[cambio.operacion]?.color ?? 'neutral'"
                  >
                    {{ OPERACIONES[cambio.operacion]?.texto ?? cambio.operacion }}
                  </UBadge>
                </td>
                <td
                  class="px-3 py-2 font-medium"
                  :title="cambio.campo"
                >
                  {{ etiqueta(cambio.campo) }}
                </td>
                <td class="px-3 py-2 max-w-64 break-words text-muted">
                  <span class="line-clamp-4">{{ cambio.valorAnterior ?? '—' }}</span>
                </td>
                <td class="px-3 py-2 max-w-64 break-words">
                  <span class="line-clamp-4">{{ cambio.valorNuevo ?? '—' }}</span>
                </td>
                <td class="px-3 py-2 text-muted">
                  {{ cambio.usuarioAnterior ?? '—' }}
                </td>
                <td class="px-3 py-2">
                  {{ cambio.usuarioNuevo }}
                </td>
              </tr>
              <tr v-if="!cambiosFiltrados.length">
                <td
                  colspan="7"
                  class="px-3 py-6 text-center text-muted italic"
                >
                  {{ datos.cambios.length ? 'Ningún cambio coincide con la búsqueda.' : 'Todavía no hay cambios registrados para este registro.' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p
          v-if="datos.limitado"
          class="text-xs text-muted"
        >
          Se muestran los 500 cambios más recientes.
        </p>
      </div>
    </template>
  </UModal>
</template>
