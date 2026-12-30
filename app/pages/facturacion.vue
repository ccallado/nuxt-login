<script setup lang="ts">
// Facturación de comisiones: calcula las líneas (producción y cartera) a partir de contratos, movimientos
// y reglas_comision, emite las facturas a cada compañía y lleva lo que corresponde a cada prescriptor.
// Solo ADMIN 01. El cálculo está en server/utils/facturacion.ts.
import { estadoLinea, nombreMes } from '#shared/utils/facturacion'
import type { FacturaDocumentoDatos } from '~/components/FacturaDocumento.vue'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['01'],
  autvar: {}
})

interface Linea {
  id: number
  idContrato: string
  idMovimiento: string | null
  idCliente: string
  cliente: string
  companhia: string | null
  idCompanhia: number | null
  fechaDevengo: string
  mesFacturacion: string
  semanaProduccion: string | null
  semanaCobro: string | null
  concepto: string
  base: string
  porcentaje: string
  bruto: string
  retencionPct: string
  retencion: string
  neto: string
  esAportacionExtra: boolean
  pagoPrescriptor: string
  factura: string | null
  estado: 'Devengada' | 'Prevista'
  excluida: boolean
  motivoExclusion: string | null
  notas: string | null
}

interface Factura {
  id: number
  numero: string
  idCompanhia: number
  companhia: string | null
  mesFacturacion: string
  fechaEmision: string
  bruto: string
  retencion: string
  neto: string
  estado: 'emitida' | 'cobrada' | 'anulada'
  lineas: number
  notas: string | null
}

interface Pendiente {
  idCompanhia: number | null
  companhia: string | null
  mes: string
  lineas: number
  bruto: number
  retencion: number
  neto: number
}

interface Prescriptor {
  id: number
  nombre: string
  activo: boolean
  devengado: number
  previsto: number
  pagado: number
  pendiente: number
  ultimoPago: string | null
}

interface Pago {
  id: number
  nombre: string
  fecha: string
  importe: string
  notas: string | null
}

const route = useRoute()
const toast = useToast()

const { data: opciones, refresh: refreshOpciones } = await useFetch<{
  hoy: string
  companhias: Array<{ id: number, nombre: string }>
  meses: string[]
  parametros: { horizonte: string, porcentajePrescriptor: number }
}>('/api/facturacion/opciones')

const hoy = computed(() => opciones.value?.hoy ?? new Date().toISOString().slice(0, 10))

// ---- Filtros de las líneas
const TODAS = 'todas'
const anio = ref(hoy.value.slice(0, 4))
const mes = ref<string>(TODAS)
const companhia = ref<string>(TODAS)
const estado = ref<'todas' | 'Devengada' | 'Prevista' | 'sin-facturar' | 'excluidas'>(TODAS)

const anios = computed(() => {
  const years = new Set((opciones.value?.meses ?? []).map(item => item.slice(0, 4)))
  years.add(hoy.value.slice(0, 4))
  return [...years].sort().reverse()
})
const mesesDelAnio = computed(() => [
  { label: 'Todos los meses', value: TODAS },
  ...(opciones.value?.meses ?? []).filter(item => item.startsWith(anio.value)).map(item => ({ label: nombreMes(item), value: item }))
])
const companhiaItems = computed(() => [
  { label: 'Todas las compañías', value: TODAS },
  ...(opciones.value?.companhias ?? []).map(item => ({ label: item.nombre, value: String(item.id) }))
])
const estadoItems = [
  { label: 'Todas', value: TODAS },
  { label: 'Devengadas', value: 'Devengada' },
  { label: 'Previstas', value: 'Prevista' },
  { label: 'Devengadas sin facturar', value: 'sin-facturar' },
  { label: 'No facturables', value: 'excluidas' }
]
watch(anio, () => {
  mes.value = TODAS
})

const lineasQuery = computed(() => ({
  ...(mes.value === TODAS ? { anio: anio.value } : { mes: mes.value }),
  ...(companhia.value === TODAS ? {} : { companhia: companhia.value })
}))

const { data: lineasData, pending: lineasPending, refresh: refreshLineas } = await useFetch<{ lineas: Linea[] }>(
  '/api/facturacion/comisiones',
  { query: lineasQuery, default: () => ({ lineas: [] }) }
)
const { data: facturasData, refresh: refreshFacturas } = await useFetch<{ facturas: Factura[], pendientes: Pendiente[] }>(
  '/api/facturacion/facturas',
  { default: () => ({ facturas: [], pendientes: [] }) }
)
const { data: prescriptoresData, refresh: refreshPrescriptores } = await useFetch<{ prescriptores: Prescriptor[], pagos: Pago[] }>(
  '/api/facturacion/prescriptores',
  { default: () => ({ prescriptores: [], pagos: [] }) }
)

const lineas = computed(() => lineasData.value.lineas.filter((linea) => {
  // Las no facturables también están sin facturar: así, al marcar una, sigue en la lista para poder desmarcarla.
  if (estado.value === 'sin-facturar') return linea.estado === 'Devengada' && !linea.factura
  if (estado.value === 'excluidas') return linea.excluida
  return estado.value === TODAS || linea.estado === estado.value
}))

const sum = (items: Linea[], key: 'bruto' | 'retencion' | 'neto' | 'pagoPrescriptor') =>
  items.reduce((total, linea) => total + Number(linea[key]), 0)

const kpis = computed(() => {
  const todas = lineasData.value.lineas
  const devengadas = todas.filter(linea => linea.estado === 'Devengada')
  const previstas = todas.filter(linea => linea.estado === 'Prevista')
  const facturadas = todas.filter(linea => linea.factura)
  const sinFacturar = devengadas.filter(linea => !linea.factura && !linea.excluida)
  const excluidas = devengadas.filter(linea => linea.excluida)
  return [
    { label: 'Devengado (bruto)', value: sum(devengadas, 'bruto'), hint: `${devengadas.length} líneas`, icon: 'i-lucide-check-circle' },
    { label: 'Facturado (bruto)', value: sum(facturadas, 'bruto'), hint: `${facturadas.length} líneas`, icon: 'i-lucide-file-check' },
    { label: 'Por facturar (bruto)', value: sum(sinFacturar, 'bruto'), hint: `${sinFacturar.length} líneas devengadas${excluidas.length ? ` · ${excluidas.length} no facturables` : ''}`, icon: 'i-lucide-file-clock' },
    { label: 'Previsto (bruto)', value: sum(previstas, 'bruto'), hint: `hasta ${formatDate(opciones.value?.parametros.horizonte ?? '')}`, icon: 'i-lucide-calendar-clock' },
    { label: 'Retención IRPF', value: sum(devengadas, 'retencion'), hint: 'de lo devengado', icon: 'i-lucide-percent' },
    { label: 'Neto devengado', value: sum(devengadas, 'neto'), hint: 'bruto − retención', icon: 'i-lucide-wallet' }
  ]
})

// ---- Formatos
const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
const formatEuro = (value: number | string) => euro.format(Number(value) || 0)
const formatPct = (value: number | string) => `${(Number(value) * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`
function formatDate(value: string | null) {
  if (!value) return ''
  const [year, month, day] = value.slice(0, 10).split('-')
  return `${day}/${month}/${year}`
}

const ESTADO_FACTURA_COLOR = { emitida: 'info', cobrada: 'success', anulada: 'neutral' } as const

// ---- Acciones
const recalculando = ref(false)
const avisos = ref<string[]>([])
async function recalcular() {
  recalculando.value = true
  try {
    const result = await $fetch<{ calculadas: number, guardadas: number, yaFacturadas: number, horizonte: string, avisos: string[] }>(
      '/api/facturacion/recalcular', { method: 'POST' }
    )
    avisos.value = result.avisos
    toast.add({
      title: 'Comisiones recalculadas',
      description: `${result.guardadas} líneas por facturar o previstas hasta ${formatDate(result.horizonte)}; ${result.yaFacturadas} ya estaban facturadas.`,
      color: 'success'
    })
    await refreshTodo()
  } catch (err) {
    toast.add({ title: 'Error', description: getApiErrorMessage(err, 'No se pudieron recalcular las comisiones.'), color: 'error' })
  } finally {
    recalculando.value = false
  }
}

async function refreshTodo() {
  await Promise.all([refreshOpciones(), refreshLineas(), refreshFacturas(), refreshPrescriptores()])
}

// ---- Vista previa de la factura: qué líneas entran, cómo se agrupan y qué pasa con las que no entran.
type Agrupacion = 'una' | 'concepto' | 'cliente'
const agrupacionItems = [
  { label: 'Una sola factura', value: 'una' },
  { label: 'Una factura por concepto', value: 'concepto' },
  { label: 'Una factura por cliente', value: 'cliente' }
]
const destinoItems = [
  { label: 'Quedan por facturar (para otra factura)', value: 'pendientes' },
  { label: 'No se facturarán (no facturables)', value: 'excluir' }
]
const preview = ref<{ pendiente: Pendiente, lineas: Linea[] } | null>(null)
const previewOpen = computed({
  get: () => preview.value !== null,
  set: (value: boolean) => {
    if (!value) preview.value = null
  }
})
const previewCargando = ref<string | null>(null)
const agrupacion = ref<Agrupacion>('una')
const seleccion = ref<Record<number, boolean>>({})
const destinoNoMarcadas = ref<'pendientes' | 'excluir'>('pendientes')
const motivoExclusion = ref('')

async function prepararFactura(pendiente: Pendiente) {
  if (!pendiente.idCompanhia) return
  previewCargando.value = `${pendiente.idCompanhia}|${pendiente.mes}`
  try {
    const data = await $fetch<{ lineas: Linea[] }>('/api/facturacion/comisiones', {
      query: { mes: pendiente.mes, companhia: pendiente.idCompanhia }
    })
    const lineasPendientes = data.lineas.filter(linea => linea.estado === 'Devengada' && !linea.factura && !linea.excluida)
    seleccion.value = Object.fromEntries(lineasPendientes.map(linea => [linea.id, true]))
    agrupacion.value = 'una'
    destinoNoMarcadas.value = 'pendientes'
    motivoExclusion.value = ''
    preview.value = { pendiente, lineas: lineasPendientes }
  } catch (err) {
    toast.add({ title: 'Error', description: getApiErrorMessage(err, 'No se pudieron leer las líneas.'), color: 'error' })
  } finally {
    previewCargando.value = null
  }
}

function claveGrupo(linea: Linea) {
  if (agrupacion.value === 'concepto') return { clave: linea.concepto, titulo: linea.concepto }
  if (agrupacion.value === 'cliente') return { clave: linea.idCliente, titulo: linea.cliente }
  return { clave: 'todas', titulo: preview.value?.pendiente.companhia ?? 'Factura' }
}

// Todas las líneas, agrupadas como se emitirán; los totales cuentan solo las marcadas.
const gruposPreview = computed(() => {
  const grupos = new Map<string, { clave: string, titulo: string, lineas: Linea[], marcadas: Linea[] }>()
  for (const linea of preview.value?.lineas ?? []) {
    const { clave, titulo } = claveGrupo(linea)
    const grupo = grupos.get(clave) ?? { clave, titulo, lineas: [], marcadas: [] }
    grupo.lineas.push(linea)
    if (seleccion.value[linea.id]) grupo.marcadas.push(linea)
    grupos.set(clave, grupo)
  }
  return [...grupos.values()].sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))
})
const facturasAEmitir = computed(() => gruposPreview.value.filter(grupo => grupo.marcadas.length))
const lineasMarcadas = computed(() => facturasAEmitir.value.flatMap(grupo => grupo.marcadas))
const lineasNoMarcadas = computed(() => (preview.value?.lineas ?? []).filter(linea => !seleccion.value[linea.id]))

function marcarGrupo(grupo: { lineas: Linea[] }, valor: boolean) {
  for (const linea of grupo.lineas) seleccion.value[linea.id] = valor
}
function estadoGrupo(grupo: { lineas: Linea[], marcadas: Linea[] }) {
  if (!grupo.marcadas.length) return false
  return grupo.marcadas.length === grupo.lineas.length ? true : 'indeterminate'
}

const emitiendoPreview = ref(false)
async function emitirPreview() {
  const actual = preview.value
  if (!actual?.pendiente.idCompanhia) return
  emitiendoPreview.value = true
  const emitidas: Factura[] = []
  try {
    for (const grupo of facturasAEmitir.value) {
      emitidas.push(await $fetch<Factura>('/api/facturacion/facturas', {
        method: 'POST',
        body: { idCompanhia: actual.pendiente.idCompanhia, mes: actual.pendiente.mes, ids: grupo.marcadas.map(linea => linea.id) }
      }))
    }
    let excluidas = 0
    if (destinoNoMarcadas.value === 'excluir' && lineasNoMarcadas.value.length) {
      const res = await $fetch<{ cambiadas: number }>('/api/facturacion/comisiones/excluir', {
        method: 'POST',
        body: { ids: lineasNoMarcadas.value.map(linea => linea.id), excluida: true, motivo: motivoExclusion.value || undefined }
      })
      excluidas = res.cambiadas
    }
    toast.add({
      title: !emitidas.length
        ? 'Líneas marcadas como no facturables'
        : emitidas.length === 1 ? `Factura ${emitidas[0]!.numero} emitida` : `${emitidas.length} facturas emitidas`,
      description: [
        emitidas.length > 1 ? emitidas.map(factura => factura.numero).join(', ') : '',
        excluidas ? `${excluidas} líneas marcadas como no facturables` : ''
      ].filter(Boolean).join(' · ') || undefined,
      color: 'success'
    })
    preview.value = null
    await refreshTodo()
    if (emitidas.length === 1) await verFactura(emitidas[0]!.id)
  } catch (err) {
    toast.add({
      title: 'Error',
      description: `${emitidas.length ? `Se emitieron ${emitidas.map(factura => factura.numero).join(', ')} antes del error. ` : ''}${getApiErrorMessage(err, 'No se pudo emitir la factura.')}`,
      color: 'error'
    })
    await refreshTodo()
    if (emitidas.length) preview.value = null
  } finally {
    emitiendoPreview.value = false
  }
}

// Desde la pestaña de líneas: marcar una línea como no facturable o volver a dejarla por facturar.
const cambiandoExclusion = ref<number | null>(null)
async function cambiarExclusion(linea: Linea) {
  cambiandoExclusion.value = linea.id
  try {
    await $fetch('/api/facturacion/comisiones/excluir', { method: 'POST', body: { ids: [linea.id], excluida: !linea.excluida } })
    toast.add({ title: linea.excluida ? 'La línea vuelve a estar por facturar' : 'Línea marcada como no facturable', color: 'success' })
    await refreshTodo()
  } catch (err) {
    toast.add({ title: 'Error', description: getApiErrorMessage(err, 'No se pudo cambiar la línea.'), color: 'error' })
  } finally {
    cambiandoExclusion.value = null
  }
}

async function cambiarEstado(factura: Factura, nuevo: 'emitida' | 'cobrada' | 'anulada') {
  try {
    await $fetch(`/api/facturacion/facturas/${factura.id}`, { method: 'PATCH', body: { estado: nuevo } })
    toast.add({
      title: nuevo === 'cobrada'
        ? `Factura ${factura.numero} cobrada`
        : nuevo === 'emitida' ? `Factura ${factura.numero} pendiente de cobro` : `Factura ${factura.numero} anulada`,
      description: nuevo === 'anulada' ? 'Sus líneas vuelven a estar por facturar.' : undefined,
      color: 'success'
    })
    anularPendiente.value = null
    await refreshTodo()
    if (detalle.value?.id === factura.id) await verFactura(factura.id)
  } catch (err) {
    toast.add({ title: 'Error', description: getApiErrorMessage(err, 'No se pudo cambiar la factura.'), color: 'error' })
  }
}

const anularPendiente = ref<Factura | null>(null)
const anularOpen = computed({
  get: () => anularPendiente.value !== null,
  set: (open: boolean) => {
    if (!open) anularPendiente.value = null
  }
})

// ---- Detalle e impresión de una factura
const detalle = ref<(Omit<Factura, 'lineas'> & FacturaDocumentoDatos) | null>(null)
const detalleOpen = ref(false)
const detalleRef = ref<HTMLElement | null>(null)
async function verFactura(id: number) {
  try {
    detalle.value = await $fetch(`/api/facturacion/facturas/${id}`)
    detalleOpen.value = true
  } catch (err) {
    toast.add({ title: 'Error', description: getApiErrorMessage(err, 'No se pudo abrir la factura.'), color: 'error' })
  }
}
function imprimirFactura() {
  if (detalleRef.value && detalle.value) printArea(detalleRef.value, `Factura ${detalle.value.numero}`)
}

// ---- Pagos a prescriptores
const pago = reactive({ idPrescriptor: undefined as number | undefined, fecha: hoy.value, importe: undefined as number | undefined, notas: '' })
const guardandoPago = ref(false)
const prescriptorItems = computed(() => prescriptoresData.value.prescriptores.map(item => ({ label: item.nombre, value: item.id })))
function pagarPendiente(prescriptor: Prescriptor) {
  pago.idPrescriptor = prescriptor.id
  pago.importe = prescriptor.pendiente > 0 ? prescriptor.pendiente : undefined
}
async function guardarPago() {
  if (!pago.idPrescriptor || !pago.importe) return
  guardandoPago.value = true
  try {
    await $fetch('/api/facturacion/pagos-prescriptor', {
      method: 'POST',
      body: { idPrescriptor: pago.idPrescriptor, fecha: pago.fecha, importe: pago.importe, notas: pago.notas || undefined }
    })
    toast.add({ title: 'Pago anotado', color: 'success' })
    pago.importe = undefined
    pago.notas = ''
    await refreshPrescriptores()
  } catch (err) {
    toast.add({ title: 'Error', description: getApiErrorMessage(err, 'No se pudo anotar el pago.'), color: 'error' })
  } finally {
    guardandoPago.value = false
  }
}

const tabs = [
  { slot: 'pendiente' as const, label: 'Por facturar', icon: 'i-lucide-file-clock' },
  { slot: 'lineas' as const, label: 'Líneas de comisión', icon: 'i-lucide-list' },
  { slot: 'facturas' as const, label: 'Facturas', icon: 'i-lucide-files' },
  { slot: 'prescriptores' as const, label: 'Prescriptores', icon: 'i-lucide-users' }
]
</script>

<template>
  <UDashboardPanel
    grow
    class="flex min-h-0 w-full min-w-0 flex-col overflow-y-auto bg-transparent"
  >
    <UDashboardNavbar>
      <template #left>
        <UDashboardSidebarCollapse />
        <AppBreadcrumb current-label="Facturación" />
      </template>
      <template #right>
        <BackButton :current-path="route.path" />
      </template>
    </UDashboardNavbar>
    <UDashboardToolbar class="overflow-visible">
      <template #left>
        <SubMenuDinamico />
      </template>
    </UDashboardToolbar>

    <div class="w-full p-4 sm:p-6 space-y-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <UPageCard
          title="Facturación de comisiones"
          :description="`Producción y cartera de cada contrato según las reglas de comisión. Las líneas hasta hoy (${formatDate(hoy)}) son devengadas; las posteriores, previstas.`"
          variant="naked"
        />
        <UButton
          label="Recalcular comisiones"
          icon="i-lucide-refresh-cw"
          :loading="recalculando"
          class="shrink-0"
          @click="recalcular"
        />
      </div>

      <UAlert
        v-if="avisos.length"
        title="Datos que no entran en el cálculo"
        icon="i-lucide-triangle-alert"
        color="warning"
        variant="subtle"
        close
        @update:open="avisos = []"
      >
        <template #description>
          <ul class="list-disc ps-4 space-y-1">
            <li
              v-for="aviso in avisos"
              :key="aviso"
            >
              {{ aviso }}
            </li>
          </ul>
        </template>
      </UAlert>

      <div class="flex flex-wrap gap-2">
        <USelect
          v-model="anio"
          :items="anios"
          aria-label="Año"
          class="w-28"
        />
        <USelect
          v-model="mes"
          :items="mesesDelAnio"
          aria-label="Mes de facturación"
          class="w-48"
        />
        <USelect
          v-model="companhia"
          :items="companhiaItems"
          aria-label="Compañía"
          class="w-56"
        />
        <USelect
          v-model="estado"
          :items="estadoItems"
          aria-label="Estado de la línea"
          class="w-56"
        />
      </div>

      <div class="grid gap-3 grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
        <UPageCard
          v-for="kpi in kpis"
          :key="kpi.label"
          variant="subtle"
          :ui="{ container: 'p-4 sm:p-4 gap-y-1' }"
        >
          <div class="flex items-center gap-2 text-xs text-muted">
            <UIcon
              :name="kpi.icon"
              class="size-4"
            />
            {{ kpi.label }}
          </div>
          <p class="text-lg font-semibold text-highlighted tabular-nums">
            {{ formatEuro(kpi.value) }}
          </p>
          <p class="text-xs text-muted">
            {{ kpi.hint }}
          </p>
        </UPageCard>
      </div>

      <UTabs
        :items="tabs"
        class="w-full"
      >
        <!-- Por facturar: devengado sin factura, agrupado por compañía y mes -->
        <template #pendiente>
          <UPageCard
            variant="subtle"
            :ui="{ container: 'p-0 sm:p-0' }"
            class="mt-4"
          >
            <p
              v-if="!facturasData.pendientes.length"
              class="p-6 text-center text-sm text-muted"
            >
              No hay comisiones devengadas sin facturar. Si has cambiado contratos o movimientos, pulsa «Recalcular comisiones».
            </p>
            <div
              v-else
              class="overflow-x-auto"
            >
              <table class="w-full text-sm">
                <thead class="text-xs text-muted text-left">
                  <tr class="border-b border-default">
                    <th class="p-3">
                      Mes de facturación
                    </th>
                    <th class="p-3">
                      Compañía
                    </th>
                    <th class="p-3 text-right">
                      Líneas
                    </th>
                    <th class="p-3 text-right">
                      Bruto
                    </th>
                    <th class="p-3 text-right">
                      Retención
                    </th>
                    <th class="p-3 text-right">
                      Neto
                    </th>
                    <th class="p-3" />
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="pendiente in facturasData.pendientes"
                    :key="`${pendiente.idCompanhia}|${pendiente.mes}`"
                    class="border-b border-default last:border-b-0"
                  >
                    <td class="p-3 capitalize">
                      {{ nombreMes(pendiente.mes) }}
                    </td>
                    <td class="p-3">
                      {{ pendiente.companhia ?? 'Sin compañía' }}
                    </td>
                    <td class="p-3 text-right tabular-nums">
                      {{ pendiente.lineas }}
                    </td>
                    <td class="p-3 text-right tabular-nums">
                      {{ formatEuro(pendiente.bruto) }}
                    </td>
                    <td class="p-3 text-right tabular-nums">
                      {{ formatEuro(pendiente.retencion) }}
                    </td>
                    <td class="p-3 text-right tabular-nums font-medium">
                      {{ formatEuro(pendiente.neto) }}
                    </td>
                    <td class="p-3 text-right">
                      <UButton
                        label="Preparar factura"
                        icon="i-lucide-file-search"
                        size="sm"
                        :disabled="!pendiente.idCompanhia || (previewCargando !== null && previewCargando !== `${pendiente.idCompanhia}|${pendiente.mes}`)"
                        :loading="previewCargando === `${pendiente.idCompanhia}|${pendiente.mes}`"
                        @click="prepararFactura(pendiente)"
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </UPageCard>
        </template>

        <!-- Líneas de comisión con los filtros de arriba -->
        <template #lineas>
          <UPageCard
            variant="subtle"
            :ui="{ container: 'p-0 sm:p-0' }"
            class="mt-4"
          >
            <p
              v-if="lineasPending && !lineas.length"
              class="p-6 text-center text-sm text-muted"
            >
              Cargando…
            </p>
            <p
              v-else-if="!lineas.length"
              class="p-6 text-center text-sm text-muted"
            >
              No hay líneas con estos filtros.
            </p>
            <div
              v-else
              class="overflow-x-auto"
            >
              <table class="w-full text-sm">
                <thead class="text-xs text-muted text-left">
                  <tr class="border-b border-default">
                    <th class="p-2">
                      Devengo
                    </th>
                    <th class="p-2">
                      Factura en
                    </th>
                    <th class="p-2">
                      Cliente
                    </th>
                    <th class="p-2">
                      Contrato
                    </th>
                    <th class="p-2">
                      Compañía
                    </th>
                    <th class="p-2">
                      Concepto
                    </th>
                    <th class="p-2 text-right">
                      Base
                    </th>
                    <th class="p-2 text-right">
                      %
                    </th>
                    <th class="p-2 text-right">
                      Bruto
                    </th>
                    <th class="p-2 text-right">
                      Retención
                    </th>
                    <th class="p-2 text-right">
                      Neto
                    </th>
                    <th class="p-2 text-right">
                      Prescriptor
                    </th>
                    <th class="p-2">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="linea in lineas"
                    :key="linea.id"
                    class="border-b border-default last:border-b-0 align-top"
                    :class="linea.estado === 'Prevista' ? 'text-muted' : ''"
                  >
                    <td class="p-2 whitespace-nowrap">
                      {{ formatDate(linea.fechaDevengo) }}
                    </td>
                    <td class="p-2 whitespace-nowrap capitalize">
                      {{ nombreMes(linea.mesFacturacion) }}
                      <span
                        v-if="linea.semanaCobro"
                        class="block text-xs text-muted normal-case"
                      >cobro {{ formatDate(linea.semanaCobro) }}</span>
                    </td>
                    <td class="p-2">
                      {{ linea.cliente }}
                    </td>
                    <td class="p-2 whitespace-nowrap">
                      {{ linea.idContrato }}
                    </td>
                    <td class="p-2">
                      {{ linea.companhia }}
                    </td>
                    <td class="p-2">
                      {{ linea.concepto }}
                      <span
                        v-if="linea.notas"
                        class="block text-xs text-muted"
                      >{{ linea.notas }}</span>
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatEuro(linea.base) }}
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatPct(linea.porcentaje) }}
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatEuro(linea.bruto) }}
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatEuro(linea.retencion) }}
                    </td>
                    <td class="p-2 text-right tabular-nums font-medium">
                      {{ formatEuro(linea.neto) }}
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ Number(linea.pagoPrescriptor) ? formatEuro(linea.pagoPrescriptor) : '' }}
                    </td>
                    <td class="p-2 whitespace-nowrap">
                      <UBadge
                        v-if="linea.factura"
                        :label="linea.factura"
                        color="success"
                        variant="subtle"
                      />
                      <UBadge
                        v-else-if="linea.excluida"
                        label="No facturable"
                        color="neutral"
                        variant="outline"
                        icon="i-lucide-ban"
                        :title="linea.motivoExclusion || undefined"
                      />
                      <UBadge
                        v-else
                        :label="estadoLinea(linea.fechaDevengo, hoy)"
                        :color="linea.estado === 'Devengada' ? 'warning' : 'neutral'"
                        variant="subtle"
                      />
                      <span
                        v-if="linea.excluida && linea.motivoExclusion"
                        class="block text-xs text-muted"
                      >{{ linea.motivoExclusion }}</span>
                      <div>
                        <UButton
                          v-if="!linea.factura"
                          :label="linea.excluida ? 'Volver a facturar' : 'No facturar'"
                          :icon="linea.excluida ? 'i-lucide-undo-2' : 'i-lucide-ban'"
                          :color="linea.excluida ? 'primary' : 'neutral'"
                          :variant="linea.excluida ? 'soft' : 'ghost'"
                          class="mt-1 whitespace-nowrap"
                          size="xs"
                          :loading="cambiandoExclusion === linea.id"
                          @click="cambiarExclusion(linea)"
                        />
                      </div>
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr class="border-t border-default font-semibold">
                    <td
                      class="p-2"
                      colspan="8"
                    >
                      Total ({{ lineas.length }} líneas)
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatEuro(sum(lineas, 'bruto')) }}
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatEuro(sum(lineas, 'retencion')) }}
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatEuro(sum(lineas, 'neto')) }}
                    </td>
                    <td class="p-2 text-right tabular-nums">
                      {{ formatEuro(sum(lineas, 'pagoPrescriptor')) }}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </UPageCard>
        </template>

        <!-- Facturas emitidas -->
        <template #facturas>
          <UPageCard
            variant="subtle"
            :ui="{ container: 'p-0 sm:p-0' }"
            class="mt-4"
          >
            <p
              v-if="!facturasData.facturas.length"
              class="p-6 text-center text-sm text-muted"
            >
              Todavía no se ha emitido ninguna factura.
            </p>
            <div
              v-else
              class="overflow-x-auto"
            >
              <table class="w-full text-sm">
                <thead class="text-xs text-muted text-left">
                  <tr class="border-b border-default">
                    <th class="p-3">
                      Número
                    </th>
                    <th class="p-3">
                      Emisión
                    </th>
                    <th class="p-3">
                      Compañía
                    </th>
                    <th class="p-3">
                      Mes
                    </th>
                    <th class="p-3 text-right">
                      Líneas
                    </th>
                    <th class="p-3 text-right">
                      Bruto
                    </th>
                    <th class="p-3 text-right">
                      Retención
                    </th>
                    <th class="p-3 text-right">
                      Neto
                    </th>
                    <th class="p-3">
                      Estado
                    </th>
                    <th class="p-3" />
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="factura in facturasData.facturas"
                    :key="factura.id"
                    class="border-b border-default last:border-b-0"
                    :class="factura.estado === 'anulada' ? 'text-muted line-through' : ''"
                  >
                    <td class="p-3 font-medium whitespace-nowrap">
                      {{ factura.numero }}
                    </td>
                    <td class="p-3 whitespace-nowrap">
                      {{ formatDate(factura.fechaEmision) }}
                    </td>
                    <td class="p-3">
                      {{ factura.companhia }}
                    </td>
                    <td class="p-3 capitalize whitespace-nowrap">
                      {{ nombreMes(factura.mesFacturacion) }}
                    </td>
                    <td class="p-3 text-right tabular-nums">
                      {{ factura.lineas }}
                    </td>
                    <td class="p-3 text-right tabular-nums">
                      {{ formatEuro(factura.bruto) }}
                    </td>
                    <td class="p-3 text-right tabular-nums">
                      {{ formatEuro(factura.retencion) }}
                    </td>
                    <td class="p-3 text-right tabular-nums font-medium">
                      {{ formatEuro(factura.neto) }}
                    </td>
                    <td class="p-3">
                      <UBadge
                        :label="factura.estado"
                        :color="ESTADO_FACTURA_COLOR[factura.estado]"
                        variant="subtle"
                        class="capitalize no-underline"
                      />
                    </td>
                    <td class="p-3">
                      <div class="flex justify-end gap-1 no-underline">
                        <UButton
                          icon="i-lucide-eye"
                          size="sm"
                          color="neutral"
                          variant="ghost"
                          :aria-label="`Ver factura ${factura.numero}`"
                          @click="verFactura(factura.id)"
                        />
                        <UButton
                          v-if="factura.estado === 'emitida'"
                          label="Cobrada"
                          icon="i-lucide-badge-euro"
                          size="sm"
                          color="success"
                          variant="soft"
                          @click="cambiarEstado(factura, 'cobrada')"
                        />
                        <UButton
                          v-if="factura.estado === 'cobrada'"
                          label="Pendiente de cobro"
                          icon="i-lucide-undo-2"
                          size="sm"
                          color="neutral"
                          variant="soft"
                          title="Deshacer el cobro: la factura vuelve a estar emitida"
                          @click="cambiarEstado(factura, 'emitida')"
                        />
                        <UButton
                          v-if="factura.estado !== 'anulada'"
                          label="Anular"
                          icon="i-lucide-ban"
                          size="sm"
                          color="error"
                          variant="ghost"
                          @click="anularPendiente = factura"
                        />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </UPageCard>
        </template>

        <!-- Prescriptores: devengado, pagado y pendiente -->
        <template #prescriptores>
          <div class="mt-4 space-y-4">
            <UPageCard
              variant="subtle"
              :ui="{ container: 'p-0 sm:p-0' }"
            >
              <p
                v-if="!prescriptoresData.prescriptores.length"
                class="p-6 text-center text-sm text-muted"
              >
                No hay prescriptores.
              </p>
              <div
                v-else
                class="overflow-x-auto"
              >
                <table class="w-full text-sm">
                  <thead class="text-xs text-muted text-left">
                    <tr class="border-b border-default">
                      <th class="p-3">
                        Prescriptor
                      </th>
                      <th class="p-3 text-right">
                        Devengado
                      </th>
                      <th class="p-3 text-right">
                        Pagado
                      </th>
                      <th class="p-3 text-right">
                        Pendiente
                      </th>
                      <th class="p-3 text-right">
                        Previsto
                      </th>
                      <th class="p-3">
                        Pagos saldados hasta
                      </th>
                      <th class="p-3" />
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="prescriptor in prescriptoresData.prescriptores"
                      :key="prescriptor.id"
                      class="border-b border-default last:border-b-0"
                    >
                      <td class="p-3 font-medium">
                        {{ prescriptor.nombre }}
                      </td>
                      <td class="p-3 text-right tabular-nums">
                        {{ formatEuro(prescriptor.devengado) }}
                      </td>
                      <td class="p-3 text-right tabular-nums">
                        {{ formatEuro(prescriptor.pagado) }}
                      </td>
                      <td
                        class="p-3 text-right tabular-nums font-semibold"
                        :class="prescriptor.pendiente > 0 ? 'text-warning' : ''"
                      >
                        {{ formatEuro(prescriptor.pendiente) }}
                      </td>
                      <td class="p-3 text-right tabular-nums text-muted">
                        {{ formatEuro(prescriptor.previsto) }}
                      </td>
                      <td class="p-3 whitespace-nowrap">
                        {{ formatDate(prescriptor.ultimoPago) || '—' }}
                      </td>
                      <td class="p-3 text-right">
                        <UButton
                          v-if="prescriptor.pendiente > 0"
                          label="Pagar"
                          icon="i-lucide-hand-coins"
                          size="sm"
                          variant="soft"
                          @click="pagarPendiente(prescriptor)"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </UPageCard>

            <UPageCard
              title="Anotar un pago"
              :description="`El prescriptor cobra el ${formatPct(opciones?.parametros.porcentajePrescriptor ?? 0.25)} de la comisión bruta de sus clientes, salvo en las aportaciones extraordinarias.`"
              variant="subtle"
            >
              <div class="flex flex-wrap items-end gap-3">
                <UFormField label="Prescriptor">
                  <USelect
                    v-model="pago.idPrescriptor"
                    :items="prescriptorItems"
                    placeholder="Elige…"
                    class="w-48"
                  />
                </UFormField>
                <UFormField label="Fecha">
                  <UInput
                    v-model="pago.fecha"
                    type="date"
                  />
                </UFormField>
                <UFormField label="Importe (€)">
                  <UInputNumber
                    v-model="pago.importe"
                    :min="0"
                    :step="0.01"
                    :format-options="{ minimumFractionDigits: 2, maximumFractionDigits: 2 }"
                    class="w-40"
                  />
                </UFormField>
                <UFormField
                  label="Notas"
                  class="flex-1 min-w-48"
                >
                  <UInput
                    v-model="pago.notas"
                    class="w-full"
                  />
                </UFormField>
                <UButton
                  label="Anotar pago"
                  icon="i-lucide-save"
                  :loading="guardandoPago"
                  :disabled="!pago.idPrescriptor || !pago.importe || !pago.fecha"
                  @click="guardarPago"
                />
              </div>
            </UPageCard>

            <UPageCard
              v-if="prescriptoresData.pagos.length"
              title="Pagos anotados"
              variant="subtle"
              :ui="{ container: 'gap-y-2' }"
            >
              <table class="w-full text-sm">
                <tbody>
                  <tr
                    v-for="item in prescriptoresData.pagos"
                    :key="item.id"
                    class="border-b border-default last:border-b-0"
                  >
                    <td class="py-2 pe-3 whitespace-nowrap">
                      {{ formatDate(item.fecha) }}
                    </td>
                    <td class="py-2 pe-3">
                      {{ item.nombre }}
                    </td>
                    <td class="py-2 pe-3 text-right tabular-nums">
                      {{ formatEuro(item.importe) }}
                    </td>
                    <td class="py-2 text-muted">
                      {{ item.notas }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </UPageCard>
          </div>
        </template>
      </UTabs>
    </div>

    <!-- Detalle de una factura -->
    <!-- Vista previa: qué líneas entran en la factura, cómo se agrupan y qué pasa con las demás -->
    <UModal
      v-model:open="previewOpen"
      :title="preview ? `Preparar factura · ${preview.pendiente.companhia}` : 'Preparar factura'"
      :description="preview ? `${nombreMes(preview.pendiente.mes)} · ${preview.lineas.length} líneas devengadas sin facturar` : undefined"
      :ui="{ content: 'sm:max-w-6xl' }"
    >
      <template #body>
        <div
          v-if="preview"
          class="space-y-4"
        >
          <div class="flex flex-wrap items-end justify-between gap-4">
            <UFormField label="Agrupar en">
              <USelect
                v-model="agrupacion"
                :items="agrupacionItems"
                class="w-64"
              />
            </UFormField>
            <div class="text-right text-sm">
              <p class="font-semibold text-highlighted">
                {{ facturasAEmitir.length === 1 ? 'Se emitirá 1 factura' : `Se emitirán ${facturasAEmitir.length} facturas` }}
              </p>
              <p class="text-muted">
                {{ lineasMarcadas.length }} de {{ preview.lineas.length }} líneas · bruto {{ formatEuro(sum(lineasMarcadas, 'bruto')) }} · neto {{ formatEuro(sum(lineasMarcadas, 'neto')) }}
              </p>
            </div>
          </div>

          <div class="overflow-x-auto rounded-lg border border-default">
            <table class="w-full text-xs">
              <thead class="text-muted text-left">
                <tr class="border-b border-default">
                  <th class="p-2 w-8" />
                  <th class="p-2">
                    Devengo
                  </th>
                  <th class="p-2">
                    Cliente
                  </th>
                  <th class="p-2">
                    Contrato
                  </th>
                  <th class="p-2">
                    Concepto
                  </th>
                  <th class="p-2 text-right">
                    Base
                  </th>
                  <th class="p-2 text-right">
                    %
                  </th>
                  <th class="p-2 text-right">
                    Bruto
                  </th>
                  <th class="p-2 text-right">
                    Retención
                  </th>
                  <th class="p-2 text-right">
                    Neto
                  </th>
                </tr>
              </thead>
              <tbody
                v-for="(grupo, indiceGrupo) in gruposPreview"
                :key="grupo.clave"
              >
                <tr class="bg-elevated/50 border-b border-default font-semibold">
                  <td class="p-2">
                    <UCheckbox
                      :model-value="estadoGrupo(grupo)"
                      :aria-label="`Marcar todas las líneas de ${grupo.titulo}`"
                      @update:model-value="marcarGrupo(grupo, $event === true)"
                    />
                  </td>
                  <td
                    class="p-2"
                    colspan="6"
                  >
                    <span v-if="grupo.marcadas.length">Factura {{ facturasAEmitir.indexOf(grupo) + 1 }} · </span>
                    <span v-else>Sin facturar · </span>
                    {{ agrupacion === 'una' ? `${preview.pendiente.companhia}` : grupo.titulo }}
                    <span class="font-normal text-muted">({{ grupo.marcadas.length }} de {{ grupo.lineas.length }} líneas)</span>
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatEuro(sum(grupo.marcadas, 'bruto')) }}
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatEuro(sum(grupo.marcadas, 'retencion')) }}
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatEuro(sum(grupo.marcadas, 'neto')) }}
                  </td>
                </tr>
                <tr
                  v-for="linea in grupo.lineas"
                  :key="linea.id"
                  class="border-b border-default"
                  :class="[seleccion[linea.id] ? '' : 'text-muted line-through', indiceGrupo === gruposPreview.length - 1 ? 'last:border-b-0' : '']"
                >
                  <td class="p-2">
                    <UCheckbox
                      v-model="seleccion[linea.id]"
                      :aria-label="`Incluir ${linea.concepto} de ${linea.cliente}`"
                    />
                  </td>
                  <td class="p-2 whitespace-nowrap">
                    {{ formatDate(linea.fechaDevengo) }}
                  </td>
                  <td class="p-2">
                    {{ linea.cliente }}
                  </td>
                  <td class="p-2 whitespace-nowrap">
                    {{ linea.idContrato }}
                  </td>
                  <td class="p-2">
                    {{ linea.concepto }}
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatEuro(linea.base) }}
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatPct(linea.porcentaje) }}
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatEuro(linea.bruto) }}
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatEuro(linea.retencion) }}
                  </td>
                  <td class="p-2 text-right tabular-nums">
                    {{ formatEuro(linea.neto) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div
            v-if="lineasNoMarcadas.length"
            class="space-y-3 rounded-lg border border-default p-4"
          >
            <p class="text-sm font-medium">
              {{ lineasNoMarcadas.length === 1 ? 'La línea sin marcar' : `Las ${lineasNoMarcadas.length} líneas sin marcar` }} ({{ formatEuro(sum(lineasNoMarcadas, 'bruto')) }} bruto):
            </p>
            <URadioGroup
              v-model="destinoNoMarcadas"
              :items="destinoItems"
            />
            <UFormField
              v-if="destinoNoMarcadas === 'excluir'"
              label="Motivo (opcional)"
            >
              <UInput
                v-model="motivoExclusion"
                maxlength="200"
                placeholder="Por ejemplo: acuerdo con la compañía, error en el contrato…"
                class="w-full"
              />
            </UFormField>
            <p class="text-xs text-muted">
              Las no facturables no vuelven a salir en «Por facturar», no generan pago al prescriptor y se conservan al recalcular.
              Se pueden volver a facturar desde «Líneas de comisión».
            </p>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            label="Cancelar"
            color="neutral"
            variant="outline"
            @click="previewOpen = false"
          />
          <UButton
            :label="facturasAEmitir.length ? (facturasAEmitir.length === 1 ? 'Emitir factura' : `Emitir ${facturasAEmitir.length} facturas`) : 'Marcar como no facturables'"
            :icon="facturasAEmitir.length ? 'i-lucide-file-plus' : 'i-lucide-ban'"
            :loading="emitiendoPreview"
            :disabled="!facturasAEmitir.length && !(destinoNoMarcadas === 'excluir' && lineasNoMarcadas.length)"
            @click="emitirPreview"
          />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="detalleOpen"
      :title="detalle ? `Factura ${detalle.numero}` : 'Factura'"
      :description="detalle ? `${detalle.companhia} · ${nombreMes(detalle.mesFacturacion)}` : undefined"
      :ui="{ content: 'sm:max-w-5xl' }"
    >
      <template #body>
        <div
          v-if="detalle"
          ref="detalleRef"
          class="overflow-x-auto rounded border border-default bg-white"
        >
          <FacturaDocumento :factura="detalle" />
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            label="Cerrar"
            color="neutral"
            variant="outline"
            @click="detalleOpen = false"
          />
          <UButton
            label="Imprimir"
            icon="i-lucide-printer"
            @click="imprimirFactura"
          />
        </div>
      </template>
    </UModal>

    <!-- Confirmación de anulación -->
    <UModal
      v-model:open="anularOpen"
      title="Anular factura"
      description="Las líneas de la factura volverán a quedar por facturar."
    >
      <template #body>
        <p class="text-sm">
          ¿Seguro que quieres anular la factura <strong>{{ anularPendiente?.numero }}</strong>
          de {{ anularPendiente?.companhia }} ({{ formatEuro(anularPendiente?.bruto ?? 0) }})?
        </p>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            label="Cancelar"
            color="neutral"
            variant="outline"
            @click="anularPendiente = null"
          />
          <UButton
            label="Anular factura"
            color="error"
            icon="i-lucide-ban"
            @click="anularPendiente && cambiarEstado(anularPendiente, 'anulada')"
          />
        </div>
      </template>
    </UModal>
  </UDashboardPanel>
</template>
