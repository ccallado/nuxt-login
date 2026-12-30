<script setup lang="ts">
definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['CLIENTE'],
  autact: ['03'],
  autvar: {}
})

const route = useRoute()
const { data, status, error } = await useFetch('/api/informe', {
  default: () => ({ reports: [] })
})

// Cliente elegido: el de la URL (?clienteId=…, por ejemplo desde un botón de formulario) o el selector.
const clienteIdDeRuta = () => {
  const value = route.query.clienteId
  return typeof value === 'string' ? value : ''
}
const selectedClientId = ref(clienteIdDeRuta())
watch(() => route.query.clienteId, () => {
  selectedClientId.value = clienteIdDeRuta()
})

const reports = computed(() => data.value?.reports ?? [])
const report = computed(() =>
  reports.value.find(item => item.cliente.idCliente === selectedClientId.value)
  ?? reports.value[0]
)
// Se pidió un cliente que este usuario no tiene asociado: se avisa en lugar de mostrar otro sin decir nada.
const clienteNoDisponible = computed(() =>
  Boolean(selectedClientId.value)
  && reports.value.length > 0
  && !reports.value.some(item => item.cliente.idCliente === selectedClientId.value)
)

const currency = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR'
})

const formatMoney = (value: string | number | null | undefined) =>
  currency.format(Number(value ?? 0))

const formatDate = (value: string | Date | null | undefined) => {
  if (!value) return '—'
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  return new Intl.DateTimeFormat('es-ES').format(date)
}

const formatPercent = (value: string | number) =>
  `${Number(value).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`

const movimientosDeContrato = (idContrato: string) =>
  report.value?.movimientos.filter(movimiento => movimiento.idContrato === idContrato) ?? []

const sumInCents = (values: Array<string | number | null | undefined>) =>
  values.reduce<number>((total, value) => total + Math.round(Number(value ?? 0) * 100), 0) / 100

const interesesAcumulados = computed(() =>
  sumInCents(report.value?.contratos.map(contrato => contrato.interesBrutoAcum) ?? [])
)

const errorMessage = computed(() => {
  const payload = error.value?.data
  if (typeof payload === 'object' && payload !== null && 'message' in payload && typeof payload.message === 'string') {
    return payload.message
  }

  return error.value?.statusMessage || 'Inténtalo de nuevo más tarde.'
})

const totalesAnuales = computed(() => {
  const totals = new Map<number, {
    interesBruto: number
    retencion: number
    impuesto: number
    neto: number
  }>()

  for (const movimiento of report.value?.movimientos ?? []) {
    const year = Number(String(movimiento.fechaMov).slice(0, 4))
    const total = totals.get(year) ?? { interesBruto: 0, retencion: 0, impuesto: 0, neto: 0 }
    total.interesBruto += Math.round(Number(movimiento.interesBruto) * 100)
    total.retencion += Math.round(Number(movimiento.retencionPracticada) * 100)
    total.impuesto += Math.round(Number(movimiento.impuestoDeclarar) * 100)
    total.neto += Math.round(Number(movimiento.netoEstimado) * 100)
    totals.set(year, total)
  }

  return [...totals.entries()]
    .sort(([yearA], [yearB]) => yearA - yearB)
    .map(([year, total]) => ({
      year,
      interesBruto: total.interesBruto / 100,
      retencion: total.retencion / 100,
      impuesto: total.impuesto / 100,
      neto: total.neto / 100
    }))
})

const meses2026 = computed(() => {
  const names = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
  const totals = new Map<number, { interes: number, retencion: number, neto: number }>()

  for (const movimiento of report.value?.movimientos ?? []) {
    if (!String(movimiento.fechaMov).startsWith('2026')) continue
    const month = Number(String(movimiento.fechaMov).slice(5, 7))
    const total = totals.get(month) ?? { interes: 0, retencion: 0, neto: 0 }
    total.interes += Math.round(Number(movimiento.interesBruto) * 100)
    total.retencion += Math.round(Number(movimiento.retencionPracticada) * 100)
    total.neto += Math.round(Number(movimiento.netoEstimado) * 100)
    totals.set(month, total)
  }

  // De enero al último mes con datos, también los meses sin movimientos (eje continuo).
  const last = Math.max(0, ...totals.keys())
  return Array.from({ length: last }, (_, index) => {
    const month = index + 1
    const total = totals.get(month) ?? { interes: 0, retencion: 0, neto: 0 }
    return {
      month,
      name: names[index],
      interes: total.interes / 100,
      retencion: total.retencion / 100,
      neto: total.neto / 100
    }
  })
})

const maximoMensualGrafico = computed(() => {
  const maximum = Math.max(0, ...meses2026.value.map(total => total.neto + total.retencion))
  return maximum > 0 ? Math.ceil(maximum / 500) * 500 : 1
})

const datosCapitalHoy = computed(() =>
  (report.value?.contratos ?? [])
    .filter(contrato => Number(contrato.capitalHoy) > 0)
    .map(contrato => ({
      producto: contrato.producto,
      valor: Number(contrato.capitalHoy)
    }))
)

const totalCapitalHoy = computed(() =>
  sumInCents(datosCapitalHoy.value.map(item => item.valor))
)

const repartoCapitalHoyStyle = computed(() => {
  const items = datosCapitalHoy.value
  if (items.length === 0) return { background: '#e5e7eb' }

  let cursor = 0
  const segments = items.map((item, index) => {
    const start = cursor
    const end = cursor + (totalCapitalHoy.value > 0 ? item.valor / totalCapitalHoy.value * 100 : 0)
    cursor = end
    const color = index % 2 === 0 ? '#c79a48' : '#5d79a8'
    return `${color} ${start}% ${end}%`
  })

  return { background: `conic-gradient(${segments.join(', ')})` }
})

const datosCapitalHerramientas = computed(() =>
  (report.value?.contratos ?? []).map(contrato => ({
    producto: contrato.producto,
    aportado: Number(contrato.capitalInicial) + Number(contrato.ampliaciones),
    intereses: Number(contrato.interesBrutoAcum)
  }))
)

const maximoHerramientasGrafico = computed(() =>
  Math.max(1, ...datosCapitalHerramientas.value.map(item => item.aportado + item.intereses))
)

const anchoBarra = (valor: number | string, maximo: number) => {
  const importe = Number(valor)
  if (maximo <= 0 || importe <= 0) return '0%'
  return `${Math.max(importe / maximo * 100, 1.5)}%`
}

const altoBarra = (valor: number, maximo: number) => {
  if (maximo <= 0 || valor <= 0) return '0%'
  return `${valor / maximo * 100}%`
}

const totalesContrato2026 = (idContrato: string) => {
  const movimientos = movimientosDeContrato(idContrato).filter(
    movimiento => String(movimiento.fechaMov).startsWith('2026')
  )

  return {
    interes: sumInCents(movimientos.map(movimiento => movimiento.interesBruto)),
    retencion: sumInCents(movimientos.map(movimiento => movimiento.retencionPracticada)),
    impuesto: sumInCents(movimientos.map(movimiento => movimiento.impuestoDeclarar)),
    neto: sumInCents(movimientos.map(movimiento => movimiento.netoEstimado))
  }
}

const porcentajeGanancia = (capital: string, ampliaciones: string, intereses: string) => {
  const aportado = Number(capital) + Number(ampliaciones)
  return aportado > 0 ? Number(intereses) / aportado * 100 : 0
}

const imprimirInforme = () => {
  const source = document.querySelector('.report-document')
  if (!source) return

  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.position = 'fixed'
  frame.style.right = '0'
  frame.style.bottom = '0'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  document.body.appendChild(frame)

  const frameDocument = frame.contentDocument
  if (!frameDocument) {
    frame.remove()
    return
  }

  const styles = [...document.querySelectorAll('style')]
    .map(style => style.textContent ?? '')
    .join('\n')

  frameDocument.open()
  frameDocument.write(`<!doctype html>
    <html lang="es">
      <head>
        <meta charset="utf-8">
        <base href="${window.location.origin}/">
        <title>Informe de inversiones</title>
        <style>${styles}</style>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          html, body {
            width: 100%;
            height: auto;
            margin: 0;
            padding: 0;
            background: #fff;
            overflow: visible;
          }
          body, body * { visibility: visible !important; }
          .report-document {
            position: static;
            display: block;
            width: 100%;
            max-width: none;
            margin: 0;
            padding: 0;
            color: #111;
            background: #fff;
            border: 0;
            border-radius: 0;
          }
          .report-heading { margin: 0 0 3mm; padding: 0 0 2mm; }
          .company-logo { width: 42mm; max-height: 25mm; }
          .eyebrow { display: none; }
          .report-heading h2 { font-size: 16pt; }
          .client-name { margin-top: 2mm; font-size: 10pt; }
          .report-section { margin-top: 3mm; }
          .report-section:not(.contract-section),
          .chart-card,
          .report-section h3, .report-section h4,
          .contract-heading, .contract-metrics div, tr {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .report-section h3, .report-section h4 { break-after: avoid-page; }
          thead { display: table-header-group; }
          .table-wrap { overflow: visible; }
          table { font-size: 8pt; table-layout: auto; }
          th, td { padding: 4pt; }
          .chart-card {
            background: #fff;
            border-color: #bbb;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        </style>
      </head>
      <body>${source.outerHTML}</body>
    </html>`)
  frameDocument.close()

  window.setTimeout(() => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    window.setTimeout(() => frame.remove(), 1000)
  }, 300)
}
</script>

<template>
  <UDashboardPanel
    grow
    class="report-panel flex min-h-0 w-full min-w-0 flex-col overflow-y-auto bg-transparent"
  >
    <!-- Misma cabecera que el resto de páginas: miga de pan, Volver atrás y submenú del grupo -->
    <UDashboardNavbar>
      <template #left>
        <UDashboardSidebarCollapse />
        <AppBreadcrumb current-label="Informe de inversiones" />
      </template>
      <template #right>
        <!-- Destino calculado a partir del menú lateral (ver server/api/admin/menu-back.get.ts) -->
        <BackButton :current-path="route.path" />
      </template>
    </UDashboardNavbar>
    <UDashboardToolbar class="overflow-visible">
      <template #left>
        <SubMenuDinamico />
      </template>
    </UDashboardToolbar>

    <main class="report-page">
      <header class="page-actions">
        <div>
          <h1>Informe de inversiones</h1>
          <p>Resumen de la situación y movimientos del cliente.</p>
        </div>
        <div class="action-buttons">
          <label
            v-if="reports.length > 1"
            class="client-picker"
          >
            Cliente
            <select v-model="selectedClientId">
              <option
                v-for="item in reports"
                :key="item.cliente.idCliente"
                :value="item.cliente.idCliente"
              >
                {{ item.cliente.titular1 }}{{ item.cliente.titular2 ? ` y ${item.cliente.titular2}` : '' }}
              </option>
            </select>
          </label>
          <UButton
            v-if="report"
            icon="i-lucide-printer"
            label="Imprimir / Guardar PDF"
            @click="imprimirInforme"
          />
        </div>
      </header>

      <UAlert
        v-if="clienteNoDisponible"
        title="Cliente no disponible"
        :description="`El cliente ${selectedClientId} no está disponible para tu usuario. Se muestra otro cliente.`"
        icon="i-lucide-triangle-alert"
        color="warning"
        variant="subtle"
        class="mb-4"
      />

      <UAlert
        v-if="status === 'pending'"
        title="Cargando informe"
        description="Estamos consultando los datos de los clientes."
        icon="i-lucide-loader-circle"
        color="neutral"
        variant="subtle"
      />

      <UAlert
        v-else-if="error"
        title="No se pudo cargar el informe"
        :description="errorMessage"
        icon="i-lucide-circle-alert"
        color="error"
        variant="subtle"
      />

      <UAlert
        v-else-if="!report"
        title="No hay un cliente asociado"
        description="Pide al administrador que vincule tu usuario con el cliente correspondiente."
        icon="i-lucide-user-round-x"
        color="warning"
        variant="subtle"
      />

      <article
        v-else
        class="report-document"
      >
        <div class="report-heading">
          <div class="company-lockup">
            <img
              class="company-logo"
              src="/alae-horizonte.png"
              alt="Alae Horizonte"
            >
            <div class="heading-copy">
              <p class="eyebrow">
                Alae Horizonte
              </p>
              <h2>Informe de seguimiento de inversiones</h2>
              <p class="client-name">
                {{ report.cliente.titular1 }}<template v-if="report.cliente.titular2">
                  y {{ report.cliente.titular2 }}
                </template>
              </p>
              <p class="report-caption">
                Situación a {{ formatDate(report.cliente.fechaCorte) }} · Importes estimados
              </p>
              <p class="draft-label">
                {{ report.cliente.estadoInforme }}
              </p>
            </div>
          </div>
        </div>

        <section class="report-section">
          <h3>Su situación de un vistazo</h3>
          <div class="table-wrap">
            <table>
              <tbody>
                <tr>
                  <th scope="row">
                    Capital aportado en total (partida + ampliaciones)
                  </th>
                  <td>{{ formatMoney(report.cliente.capitalAportadoHist) }}</td>
                </tr>
                <tr>
                  <th scope="row">
                    Capital invertido hoy
                  </th>
                  <td>{{ formatMoney(report.cliente.capitalVivoHoy) }}</td>
                </tr>
                <tr>
                  <th scope="row">
                    Intereses brutos generados desde el inicio
                  </th>
                  <td>{{ formatMoney(interesesAcumulados) }}</td>
                </tr>
                <tr>
                  <th scope="row">
                    Intereses brutos de 2026
                  </th>
                  <td>{{ formatMoney(report.cliente.interesBruto2026) }}</td>
                </tr>
                <tr>
                  <th scope="row">
                    Retención practicada en 2026
                  </th>
                  <td>{{ formatMoney(report.cliente.retencion2026) }}</td>
                </tr>
                <tr>
                  <th scope="row">
                    Impuesto estimado pendiente de 2026
                  </th>
                  <td>{{ formatMoney(report.cliente.impuestoPendiente2026) }}</td>
                </tr>
                <tr class="total-row">
                  <th scope="row">
                    Neto estimado de 2026
                  </th>
                  <td>{{ formatMoney(report.cliente.netoEstimado2026) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="report-section point-section">
          <h3>Punto de partida y ganancia por producto</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Inicio</th>
                  <th>Capital inicial</th>
                  <th>Ampliaciones</th>
                  <th>Intereses brutos generados</th>
                  <th>Ganancia sobre aportado</th>
                  <th>Capital hoy</th>
                  <th>Neto estimado acumulado</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="contrato in report.contratos"
                  :key="contrato.idContrato"
                >
                  <td>{{ contrato.producto }}</td>
                  <td>{{ formatDate(contrato.fechaInicio) }}</td>
                  <td>{{ formatMoney(contrato.capitalInicial) }}</td>
                  <td>{{ formatMoney(contrato.ampliaciones) }}</td>
                  <td>{{ formatMoney(contrato.interesBrutoAcum) }}</td>
                  <td>{{ formatPercent(porcentajeGanancia(contrato.capitalInicial, contrato.ampliaciones, contrato.interesBrutoAcum)) }}</td>
                  <td>{{ formatMoney(contrato.capitalHoy) }}</td>
                  <td>{{ formatMoney(contrato.netoEstAcum) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="table-note">
            La ganancia sobre lo aportado es el interés bruto acumulado dividido por el capital inicial más las ampliaciones.
          </p>
        </section>

        <section class="report-section result-section">
          <h3>Resultado de 2026 por producto</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Entidad</th>
                  <th>Cómo cobra</th>
                  <th>Interés bruto</th>
                  <th>Retención</th>
                  <th>Impuesto estimado</th>
                  <th>Neto estimado</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="contrato in report.contratos"
                  :key="contrato.idContrato"
                >
                  <td>{{ contrato.producto }}</td>
                  <td>{{ contrato.entidad }}</td>
                  <td>{{ contrato.cobroFiscal }}</td>
                  <td>{{ formatMoney(totalesContrato2026(contrato.idContrato).interes) }}</td>
                  <td>{{ formatMoney(totalesContrato2026(contrato.idContrato).retencion) }}</td>
                  <td>{{ formatMoney(totalesContrato2026(contrato.idContrato).impuesto) }}</td>
                  <td>{{ formatMoney(totalesContrato2026(contrato.idContrato).neto) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="report-section evolution-section">
          <h3>Evolución año a año</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Año</th>
                  <th>Interés bruto</th>
                  <th>Retención practicada</th>
                  <th>Impuesto estimado</th>
                  <th>Neto estimado</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="total in totalesAnuales"
                  :key="total.year"
                >
                  <td>{{ total.year }}</td>
                  <td>{{ formatMoney(total.interesBruto) }}</td>
                  <td>{{ formatMoney(total.retencion) }}</td>
                  <td>{{ formatMoney(total.impuesto) }}</td>
                  <td>{{ formatMoney(total.neto) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="report-section charts-section">
          <h3>Gráficos del informe</h3>
          <div class="charts-grid">
            <figure class="chart-card">
              <figcaption>Reparto del capital hoy</figcaption>
              <div class="capital-donut-wrap">
                <div
                  class="capital-donut"
                  :style="repartoCapitalHoyStyle"
                  role="img"
                  :aria-label="`Capital hoy: ${formatMoney(totalCapitalHoy)}`"
                >
                  <div class="capital-donut-center">
                    <span>Capital hoy</span>
                    <strong>{{ formatMoney(totalCapitalHoy) }}</strong>
                  </div>
                </div>
              </div>
              <div class="chart-legend capital-legend">
                <span
                  v-for="(item, index) in datosCapitalHoy"
                  :key="`capital-legend-${item.producto}`"
                  class="legend-item"
                >
                  <i
                    class="legend-swatch"
                    :class="index % 2 === 0 ? 'capital-legend-interest' : 'capital-legend-current'"
                  />
                  {{ item.producto }}: {{ formatMoney(item.valor) }}
                  <strong>
                    {{ totalCapitalHoy > 0 ? formatPercent(item.valor / totalCapitalHoy * 100) : '0 %' }}
                  </strong>
                </span>
              </div>
            </figure>

            <figure class="chart-card">
              <figcaption>De cuánto partió y cuánto ha ganado en cada herramienta</figcaption>
              <div class="chart-legend">
                <span class="legend-item"><i class="legend-swatch capital" />Capital aportado</span>
                <span class="legend-item"><i class="legend-swatch accumulated" />Intereses acumulados</span>
              </div>
              <div
                v-for="item in datosCapitalHerramientas"
                :key="`herramienta-${item.producto}`"
                class="tool-chart-group"
              >
                <strong class="tool-chart-label">{{ item.producto }}</strong>
                <div class="tool-chart-row">
                  <div
                    class="tool-chart-track"
                    aria-label="Capital aportado e intereses acumulados"
                  >
                    <span
                      class="tool-chart-capital"
                      :style="{ width: anchoBarra(item.aportado, maximoHerramientasGrafico) }"
                    />
                    <span
                      class="tool-chart-interest"
                      :style="{ width: anchoBarra(item.intereses, maximoHerramientasGrafico) }"
                    />
                  </div>
                  <strong class="tool-chart-value">+{{ formatMoney(item.intereses) }}</strong>
                </div>
              </div>
            </figure>

            <figure class="chart-card monthly-chart-card">
              <figcaption>Intereses brutos de 2026 por mes y retención</figcaption>
              <div class="chart-legend">
                <span class="legend-item"><i class="legend-swatch net" />Neto estimado</span>
                <span class="legend-item"><i class="legend-swatch gross" />Retención practicada</span>
              </div>
              <div
                class="monthly-chart"
                role="img"
                aria-label="Intereses brutos de 2026 por mes"
              >
                <div class="monthly-axis">
                  <span>{{ formatMoney(maximoMensualGrafico) }}</span>
                  <span>{{ formatMoney(maximoMensualGrafico / 2) }}</span>
                  <span>0 €</span>
                </div>
                <div class="monthly-columns">
                  <div
                    v-for="total in meses2026"
                    :key="`mes-${total.month}`"
                    class="monthly-column"
                  >
                    <div class="monthly-stack">
                      <span
                        class="monthly-retention"
                        :style="{ height: altoBarra(total.retencion, maximoMensualGrafico) }"
                        :title="`Retención: ${formatMoney(total.retencion)}`"
                      />
                      <span
                        class="monthly-net"
                        :style="{ height: altoBarra(total.neto, maximoMensualGrafico) }"
                        :title="`Neto: ${formatMoney(total.neto)}`"
                      />
                    </div>
                    <strong>{{ total.name }}</strong>
                  </div>
                </div>
              </div>
            </figure>
          </div>
        </section>

        <section
          v-for="contrato in report.contratos"
          :key="`detalle-${contrato.idContrato}`"
          class="contract-section report-section"
        >
          <h3>Detalle por contrato</h3>
          <div class="contract-heading">
            <div>
              <strong>{{ [contrato.producto, contrato.entidad].filter(Boolean).join(' · ') }}</strong>
              <span>{{ [`Contrato ${contrato.codigoRef}`, contrato.tipoInteres, contrato.periodicidad].filter(Boolean).join(' · ') }}</span>
            </div>
            <span class="contract-status">{{ contrato.estado }}</span>
          </div>
          <p class="contract-description">
            {{ contrato.cobroFiscal }} · Inicio {{ formatDate(contrato.fechaInicio) }}
            <template v-if="contrato.proxVencimiento">
              · Próximo vencimiento {{ formatDate(contrato.proxVencimiento) }}:
              {{ formatMoney(contrato.estProxBruto) }} brutos estimados
            </template>
          </p>

          <div class="contract-metrics">
            <div>
              <span>Capital inicial</span>
              <strong>{{ formatMoney(contrato.capitalInicial) }}</strong>
            </div>
            <div>
              <span>Ampliaciones</span>
              <strong>{{ formatMoney(contrato.ampliaciones) }}</strong>
            </div>
            <div>
              <span>Intereses brutos</span>
              <strong>{{ formatMoney(contrato.interesBrutoAcum) }}</strong>
            </div>
            <div>
              <span>Neto estimado acumulado</span>
              <strong>{{ formatMoney(contrato.netoEstAcum) }}</strong>
            </div>
            <div>
              <span>Capital hoy</span>
              <strong>{{ formatMoney(contrato.capitalHoy) }}</strong>
            </div>
          </div>

          <h4>Movimientos desde el inicio</h4>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Periodo</th>
                  <th>Capital base</th>
                  <th>Interés bruto</th>
                  <th>Operación</th>
                  <th>Rescate bruto</th>
                  <th>Retención</th>
                  <th>Impuesto est.</th>
                  <th>Neto est.</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="movimiento in movimientosDeContrato(contrato.idContrato)"
                  :key="movimiento.idMov"
                >
                  <td>{{ formatDate(movimiento.fechaMov) }}</td>
                  <td>{{ movimiento.periodo }}</td>
                  <td>{{ formatMoney(movimiento.capitalBase) }}</td>
                  <td>{{ formatMoney(movimiento.interesBruto) }}</td>
                  <td>
                    {{ movimiento.tipoOperacion }}
                    <small v-if="movimiento.notasAuditoria">{{ movimiento.notasAuditoria }}</small>
                  </td>
                  <td>{{ formatMoney(movimiento.importeRescateBruto) }}</td>
                  <td>{{ formatMoney(movimiento.retencionPracticada) }}</td>
                  <td>{{ formatMoney(movimiento.impuestoDeclarar) }}</td>
                  <td>{{ formatMoney(movimiento.netoEstimado) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <footer class="report-footer">
          <strong>Nota importante</strong>
          <p>
            Este informe es informativo y se basa en los datos y estimaciones registrados para el cliente.
            No constituye asesoramiento financiero o fiscal. Consulte la documentación contractual y a un
            profesional para valorar su situación particular.
          </p>
          <span>Informe estimativo · {{ formatDate(report.cliente.fechaCorte) }}</span>
        </footer>
      </article>
    </main>
  </UDashboardPanel>
</template>

<style scoped>
.report-page {
  max-width: 1440px;
  margin: 0 auto;
  padding: 1.5rem;
}

.page-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.page-actions h1 {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
}

.page-actions p,
.contract-description,
.table-note {
  color: var(--ui-text-muted);
}

.page-actions p {
  margin: 0.25rem 0 0;
}

.action-buttons,
.client-picker {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.client-picker select {
  min-width: 13rem;
  padding: 0.5rem;
  border: 1px solid var(--ui-border);
  border-radius: 0.5rem;
  background: var(--ui-bg);
}

.report-document {
  max-width: 1100px;
  margin: 0 auto;
  padding: 2rem;
  background: var(--ui-bg);
  border: 1px solid var(--ui-border);
  border-radius: 0.75rem;
}

.report-heading {
  padding: 0.25rem 0 1.25rem;
  border-bottom: 2px solid var(--ui-border);
}

.company-lockup {
  display: flex;
  align-items: center;
  gap: 1.25rem;
}

.company-logo {
  width: 190px;
  max-height: 105px;
  object-fit: contain;
  flex: 0 0 auto;
}

.heading-copy {
  min-width: 0;
  flex: 1;
  text-align: left;
}

.eyebrow {
  margin: 0 0 0.5rem;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.report-heading h2 {
  margin: 0;
  font-size: 1.75rem;
  font-weight: 700;
}

.client-name {
  margin: 0.5rem 0 0;
  font-size: 1.15rem;
  font-weight: 600;
}

.report-caption,
.draft-label {
  margin: 0.35rem 0 0;
  color: var(--ui-text-muted);
  font-size: 0.875rem;
}

.draft-label {
  display: inline-block;
  margin-top: 0.75rem;
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--ui-border);
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
}

.report-section {
  margin-top: 1.75rem;
}

.report-section h3 {
  margin: 0 0 0.75rem;
  font-size: 1.1rem;
  font-weight: 700;
}

.report-section h4 {
  margin: 1.25rem 0 0.5rem;
  font-size: 0.95rem;
  font-weight: 700;
}

.table-wrap {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
}

th,
td {
  padding: 0.55rem 0.6rem;
  border-bottom: 1px solid var(--ui-border);
  text-align: left;
  vertical-align: top;
}

td:not(:first-child),
thead th:not(:first-child) {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

thead th,
tbody td {
  overflow-wrap: break-word;
}

thead th {
  background: var(--ui-bg-elevated);
  font-weight: 700;
}

tbody th {
  font-weight: 500;
}

td:not(:first-child),
tbody td:last-child {
  white-space: nowrap;
}

.total-row {
  font-weight: 700;
}

.table-note {
  margin: 0.5rem 0 0;
  font-size: 0.75rem;
}

.charts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: 1rem;
}

.monthly-chart-card {
  grid-column: 1 / -1;
}

.chart-card {
  min-width: 0;
  margin: 0;
  padding: 1rem;
  border: 1px solid var(--ui-border);
  border-radius: 0.75rem;
  background: var(--ui-bg-elevated);
}

.chart-card figcaption {
  margin-bottom: 0.75rem;
  font-size: 0.9rem;
  font-weight: 700;
}

.chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.legend-swatch {
  display: inline-block;
  width: 0.65rem;
  height: 0.65rem;
  border-radius: 2px;
}

.gross {
  background-color: #c79a48;
}

.net {
  background-color: #173b73;
}

.capital {
  background-color: #f59e0b;
}

.accumulated {
  background-color: #8b5cf6;
}

.chart-group {
  padding: 0.6rem 0;
  border-top: 1px solid var(--ui-border);
}

.chart-category {
  display: block;
  margin-bottom: 0.35rem;
  font-size: 0.8rem;
}

.chart-bars {
  display: grid;
  gap: 0.35rem;
}

.chart-row {
  display: grid;
  grid-template-columns: 5rem minmax(2rem, 1fr) max-content;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.7rem;
}

.chart-row > strong {
  font-variant-numeric: tabular-nums;
}

.chart-track {
  height: 0.65rem;
  overflow: hidden;
  background: var(--ui-bg);
  border-radius: 999px;
}

.chart-bar {
  height: 100%;
  border-radius: inherit;
}

.capital-donut-wrap {
  display: flex;
  justify-content: center;
  padding: 0.25rem 0 0.75rem;
}

.capital-donut {
  display: grid;
  width: 210px;
  height: 210px;
  place-items: center;
  border-radius: 50%;
}

.capital-donut-center {
  display: grid;
  width: 138px;
  height: 138px;
  place-content: center;
  gap: 0.25rem;
  text-align: center;
  border-radius: 50%;
  background: var(--ui-bg-elevated);
  box-shadow: 0 0 0 1px var(--ui-border);
}

.capital-donut-center span {
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}

.capital-donut-center strong {
  font-size: 1rem;
  font-variant-numeric: tabular-nums;
}

.capital-legend {
  justify-content: center;
}

.capital-legend-interest {
  background: #c79a48;
}

.capital-legend-current {
  background: #5d79a8;
}

.tool-chart-group {
  display: grid;
  grid-template-columns: 6.5rem minmax(0, 1fr);
  align-items: center;
  gap: 0.75rem;
  min-height: 3.25rem;
  border-top: 1px solid var(--ui-border);
}

.tool-chart-label {
  font-size: 0.78rem;
}

.tool-chart-row {
  display: grid;
  grid-template-columns: minmax(3rem, 1fr) max-content;
  align-items: center;
  gap: 0.5rem;
}

.tool-chart-track {
  display: flex;
  height: 1.45rem;
  align-items: stretch;
  border-bottom: 1px solid #7a7a7a;
}

.tool-chart-capital {
  background: #173b73;
}

.tool-chart-interest {
  background: #c79a48;
}

.tool-chart-value {
  color: #c79a48;
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.monthly-chart {
  display: grid;
  grid-template-columns: 4.5rem minmax(0, 1fr);
  height: 230px;
  padding-top: 0.25rem;
  border-bottom: 1px solid #333;
}

.monthly-axis {
  display: flex;
  height: 190px;
  flex-direction: column;
  justify-content: space-between;
  padding-right: 0.5rem;
  color: var(--ui-text-muted);
  font-size: 0.68rem;
  text-align: right;
}

.monthly-columns {
  display: grid;
  grid-template-columns: repeat(12, minmax(1.8rem, 1fr));
  align-items: end;
  height: 210px;
  border-left: 1px solid #333;
}

.monthly-column {
  display: grid;
  height: 210px;
  grid-template-rows: 190px 20px;
  justify-items: center;
  align-items: end;
  font-size: 0.68rem;
}

.monthly-column strong {
  align-self: end;
  line-height: 20px;
}

.monthly-stack {
  display: flex;
  width: 42%;
  height: 190px;
  flex-direction: column;
  justify-content: flex-end;
  align-items: stretch;
  flex-shrink: 0;
  border-top: 0;
}

.monthly-net,
.monthly-retention {
  display: block;
  min-height: 0;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-bottom: 0;
}

.monthly-net {
  background: #173b73;
}

.monthly-retention {
  background: #c79a48;
}

.contract-heading {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 1rem;
  background: var(--ui-bg-elevated);
  border-radius: 0.5rem;
}

.contract-heading div {
  display: grid;
  gap: 0.25rem;
}

.contract-heading span,
.contract-description,
.contract-metrics span {
  font-size: 0.8rem;
}

.contract-status {
  align-self: flex-start;
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--ui-border);
  border-radius: 999px;
  white-space: nowrap;
}

.contract-description {
  margin: 0.5rem 0;
}

.contract-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.75rem;
  margin: 0.75rem 0;
}

.contract-metrics div {
  display: grid;
  gap: 0.25rem;
  padding: 0.7rem;
  border: 1px solid var(--ui-border);
  border-radius: 0.5rem;
}

.contract-metrics span {
  color: var(--ui-text-muted);
}

td small {
  display: block;
  max-width: 18rem;
  margin-top: 0.2rem;
  color: var(--ui-text-muted);
  white-space: normal;
}

.contract-section td:nth-child(5),
.contract-section td:nth-child(6),
.contract-section td:nth-child(7),
.contract-section td:nth-child(8),
.contract-section td:nth-child(9) {
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.contract-section td:nth-child(5) {
  text-align: left;
  white-space: normal;
}

.report-footer {
  margin-top: 2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--ui-border);
  font-size: 0.8rem;
}

.report-footer p {
  margin: 0.35rem 0 0.75rem;
  color: var(--ui-text-muted);
}

.report-footer span {
  color: var(--ui-text-muted);
}

@media (max-width: 760px) {
  .report-page {
    padding: 1rem;
  }

  .company-lockup {
    align-items: flex-start;
  }

  .company-logo {
    width: 100px;
  }

  .page-actions {
    align-items: flex-start;
    flex-direction: column;
  }

  .action-buttons {
    width: 100%;
    justify-content: space-between;
  }

  .report-document {
    padding: 1rem;
  }

  .tool-chart-group {
    grid-template-columns: 5.25rem minmax(0, 1fr);
  }

  .monthly-chart {
    grid-template-columns: 3.5rem minmax(0, 1fr);
  }

  .monthly-columns {
    grid-template-columns: repeat(12, minmax(1.25rem, 1fr));
  }
}

@media print {
  @page {
    size: A4 portrait;
    margin: 12mm;
  }

  html,
  body {
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
  }

  .report-panel {
    position: static !important;
    display: block !important;
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
  }

  :global(main.report-page) {
    max-width: none !important;
    width: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  .page-actions,
  [role="alert"] {
    display: none !important;
  }

  /* Solo mientras el informe está en la página: este CSS sigue cargado al navegar a otras páginas
     y, sin el :has, al imprimirlas saldrían en blanco. */
  :global(body:has(.report-document) *) {
    visibility: hidden;
  }

  :global(.report-document),
  :global(.report-document *) {
    visibility: visible;
  }

  :global(.report-document) {
    position: static;
    display: block;
    width: 100%;
    max-width: none;
    margin: 0;
    padding: 0;
    color: #111;
    background: #fff;
    border: 0;
    border-radius: 0;
  }

  .report-heading {
    margin: 0 0 3mm;
    padding: 0 0 2mm;
  }

  .company-lockup {
    gap: 8mm;
  }

  .company-logo {
    width: 42mm;
    max-height: 25mm;
  }

  .eyebrow {
    display: none;
  }

  .report-heading h2 {
    font-size: 16pt;
  }

  .client-name {
    margin-top: 2mm;
    font-size: 10pt;
  }

  .report-caption,
  .draft-label {
    margin-top: 1mm;
  }

  .draft-label {
    padding: 1mm 3mm;
  }

  .report-section {
    margin-top: 3mm;
  }

  .report-section h3,
  .report-section h4,
  .contract-heading,
  .contract-metrics div,
  tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .report-section:not(.contract-section),
  .chart-card {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .report-heading,
  .report-footer {
    break-inside: avoid;
  }

  .report-section h3,
  .report-section h4 {
    break-after: avoid-page;
  }

  thead {
    display: table-header-group;
  }

  .table-wrap {
    overflow: visible;
  }

  table {
    font-size: 8pt;
  }

  th,
  td {
    padding: 4pt;
  }

  .chart-card {
    background: #fff;
    border-color: #bbb;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
</style>
