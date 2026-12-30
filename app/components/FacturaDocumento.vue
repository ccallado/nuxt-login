<script setup lang="ts">
// Factura con formato de documento (para verla e imprimirla). Los datos de la empresa emisora y de la
// destinataria salen de la tabla empresas (Facturación › Datos de la empresa); nada va escrito aquí.

export interface EmpresaFactura {
  nombre: string
  nif: string | null
  direccion: string | null
  localidad: string | null
  codigoPostal: string | null
  provincia: string | null
  telefono: string | null
  email: string | null
  iban: string | null
  titularCuenta: string | null
  formaPago: string | null
  logo: string | null
  conceptoFactura: string | null
}

export interface LineaFactura {
  id: number
  idContrato: string
  concepto: string
  /** Referencia del representado (la del contrato en la compañía). */
  referencia: string | null
  ordinalCartera: number | null
  cliente: string
  bruto: string
  retencionPct: string
}

export interface FacturaDocumentoDatos {
  numero: string
  fechaEmision: string
  companhia: string | null
  bruto: string
  retencion: string
  neto: string
  estado: string
  emisor: EmpresaFactura | null
  destinatario: EmpresaFactura | null
  clientes: string[]
  lineas: LineaFactura[]
}

const props = defineProps<{ factura: FacturaDocumentoDatos }>()

const CONCEPTO_POR_DEFECTO = 'Servicio de intermediación financiera exento de IVA (art. 20.1.18.º de la Ley 37/1992) referente a:'

const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
const formatEuro = (value: number | string) => euro.format(Number(value) || 0)
function formatDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-')
  return `${day}/${month}/${year}`
}

const emisor = computed(() => props.factura.emisor)
const destinatario = computed(() => props.factura.destinatario)
const localidadEmisor = computed(() => {
  const e = emisor.value
  if (!e) return ''
  const lugar = [e.codigoPostal, e.localidad].filter(Boolean).join(' ')
  return e.provincia && e.provincia !== e.localidad ? `${lugar} (${e.provincia})` : lugar
})

function descripcion(linea: LineaFactura) {
  const referencia = linea.referencia ?? ''
  if (linea.ordinalCartera) return `${linea.ordinalCartera}ª Factura Contrato Referencia: ${referencia}`
  return `${linea.concepto} · Contrato Referencia: ${referencia}`
}
const sinReferencia = computed(() => [...new Set(props.factura.lineas.filter(linea => !linea.referencia).map(linea => linea.idContrato))])

// Si todas las líneas tienen la misma retención, se muestra su porcentaje.
const porcentajeIrpf = computed(() => {
  const porcentajes = [...new Set(props.factura.lineas.map(linea => Number(linea.retencionPct)))]
  return porcentajes.length === 1 ? `${(porcentajes[0]! * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })}%` : ''
})
</script>

<template>
  <div class="factura-documento mx-auto max-w-[210mm] bg-white p-8 text-[13px] leading-snug text-gray-900">
    <p
      v-if="!emisor"
      class="no-print mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-amber-900"
    >
      Faltan los datos de la empresa emisora: rellénalos en Facturación › Datos de la empresa (marcando «Es la empresa emisora»).
    </p>

    <p
      v-if="sinReferencia.length"
      class="no-print mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-amber-900"
    >
      Sin referencia del representado: {{ sinReferencia.join(', ') }}. Rellénala en el contrato («Referencia del representado»).
    </p>

    <!-- Cabecera: emisora y número -->
    <div class="flex items-start justify-between gap-6">
      <div class="flex items-start gap-4">
        <img
          v-if="emisor?.logo"
          :src="emisor.logo"
          alt=""
          class="max-h-20 max-w-40 object-contain"
        >
        <div
          v-if="emisor"
          class="italic"
        >
          <p class="font-semibold uppercase">
            {{ emisor.nombre }}
          </p>
          <p v-if="emisor.nif">
            N.I.F.: {{ emisor.nif }}
          </p>
          <p v-if="emisor.direccion">
            {{ emisor.direccion }}
          </p>
          <p v-if="localidadEmisor">
            {{ localidadEmisor }}
          </p>
        </div>
      </div>
      <p class="whitespace-nowrap">
        <span class="mr-8 font-semibold text-teal-600">Nº de factura</span>
        <span class="font-bold">{{ factura.numero }}</span>
      </p>
    </div>

    <h1 class="mt-4 text-2xl font-bold tracking-wide">
      FACTURA
      <span
        v-if="factura.estado === 'anulada'"
        class="ml-2 align-middle text-base font-semibold text-red-600"
      >(ANULADA)</span>
    </h1>

    <!-- Cliente (compañía) y varios -->
    <div class="mt-2 grid grid-cols-1 gap-6 sm:grid-cols-[3fr_2fr]">
      <div class="border-t-4 border-r-2 border-gray-900 pr-4">
        <p class="pt-1 font-semibold text-teal-600">
          Cliente
        </p>
        <dl class="mt-1 grid grid-cols-[6rem_1fr] gap-x-2 gap-y-0.5">
          <dt>Nombre</dt>
          <dd class="text-base uppercase underline">
            {{ destinatario?.nombre ?? factura.companhia }}
          </dd>
          <dt>Dirección</dt>
          <dd class="uppercase underline">
            {{ destinatario?.direccion }}
          </dd>
          <dt>Localidad</dt>
          <dd class="flex justify-between gap-4 uppercase">
            <span class="underline">{{ destinatario?.localidad }}</span>
            <span v-if="destinatario?.codigoPostal">CP <span class="underline">{{ destinatario.codigoPostal }}</span></span>
          </dd>
          <dt>CIF</dt>
          <dd class="uppercase underline">
            {{ destinatario?.nif }}
          </dd>
        </dl>
        <p
          v-if="!destinatario"
          class="no-print mt-2 text-xs text-amber-700"
        >
          Sin datos fiscales de {{ factura.companhia }}: añádelos en Datos de la empresa enlazados a la compañía.
        </p>
      </div>
      <div class="border-t-4 border-r-2 border-gray-900 pr-4">
        <p class="pt-1 font-semibold text-teal-600">
          Varios
        </p>
        <dl class="mt-1 grid grid-cols-[7rem_1fr] gap-x-2 gap-y-0.5">
          <dt>Fecha</dt>
          <dd class="underline">
            {{ formatDate(factura.fechaEmision) }}
          </dd>
          <dt>Forma de pago</dt>
          <dd class="underline">
            {{ emisor?.formaPago || 'Transferencia' }}
          </dd>
        </dl>
        <p
          v-if="factura.clientes.length"
          class="mt-2"
        >
          Cliente: <span class="text-xs">{{ factura.clientes.join(' / ') }}</span>
        </p>
      </div>
    </div>

    <!-- Líneas -->
    <table class="mt-10 w-full border-collapse border border-gray-900">
      <thead>
        <tr class="text-teal-600">
          <th class="w-24 border border-gray-900 p-1 font-semibold">
            Cantidad
          </th>
          <th class="border border-gray-900 p-1 font-semibold">
            Descripción
          </th>
          <th class="w-36 border border-gray-900 p-1 font-semibold">
            Precio unitario
          </th>
          <th class="w-32 border border-gray-900 p-1 font-semibold">
            TOTAL
          </th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="border-x border-gray-900 p-2 pt-4 text-center align-top">
            1
          </td>
          <td class="border-x border-gray-900 p-2 pt-4">
            {{ emisor?.conceptoFactura || CONCEPTO_POR_DEFECTO }}
          </td>
          <td class="border-x border-gray-900" />
          <td class="border-x border-gray-900 bg-stone-100" />
        </tr>
        <tr
          v-for="linea in factura.lineas"
          :key="linea.id"
        >
          <td class="border-x border-gray-900" />
          <td class="border-x border-gray-900 px-2 py-2">
            <span class="font-bold">{{ descripcion(linea) }}</span>
            <span
              v-if="!linea.referencia"
              class="no-print ml-1 text-[11px] font-normal text-amber-700"
            >(falta la referencia del representado de {{ linea.idContrato }})</span>
            <span class="block text-[11px] text-gray-500">{{ linea.cliente }}</span>
          </td>
          <td class="border-x border-gray-900 px-2 py-2 text-right tabular-nums">
            {{ formatEuro(linea.bruto) }}
          </td>
          <td class="border-x border-gray-900 bg-stone-100 px-2 py-2 text-right tabular-nums">
            {{ formatEuro(linea.bruto) }}
          </td>
        </tr>
        <tr>
          <td class="h-16 border-x border-b border-gray-900" />
          <td class="border-x border-b border-gray-900" />
          <td class="border-x border-b border-gray-900" />
          <td class="border-x border-b border-gray-900 bg-stone-100" />
        </tr>
      </tbody>
    </table>

    <!-- Totales -->
    <div class="ml-auto mt-1 w-full max-w-sm">
      <div class="grid grid-cols-[1fr_8rem] border-b border-gray-900">
        <span class="p-1 text-right">Subtotal</span>
        <span class="bg-stone-100 p-1 text-right tabular-nums">{{ formatEuro(factura.bruto) }}</span>
      </div>
      <div class="mt-3 grid grid-cols-[4rem_1fr_8rem] border-t-4 border-gray-900">
        <span class="p-1 text-right">IVA</span>
        <span class="border-x border-gray-900 p-1 text-center">EXENTO</span>
        <span class="p-1 text-right tabular-nums">{{ formatEuro(0) }}</span>
        <span class="p-1 text-right">IRPF</span>
        <span class="border-x border-gray-900 p-1 text-center">{{ porcentajeIrpf }}</span>
        <span class="p-1 text-right tabular-nums">{{ formatEuro(factura.retencion) }}</span>
        <span class="col-span-2 border-t border-gray-900 p-1 text-right font-bold">TOTAL</span>
        <span class="border-t border-gray-900 bg-stone-100 p-1 text-right font-bold tabular-nums">{{ formatEuro(factura.neto) }}</span>
      </div>
    </div>

    <!-- Cobro y contacto -->
    <div
      v-if="emisor"
      class="mt-6"
    >
      <div class="border border-gray-900 px-24 py-3 text-teal-600">
        IBAN CUENTA BANCARIA: {{ emisor.iban }}
      </div>
      <div class="flex flex-wrap items-start justify-between gap-4">
        <p class="px-24 pt-3 text-teal-600">
          TITULAR CUENTA BANCARIA: {{ emisor.titularCuenta || emisor.nombre }}
        </p>
        <div class="min-w-64 border border-t-0 border-gray-900 px-4 py-1 text-center">
          <p class="font-bold uppercase">
            {{ emisor.nombre }}
          </p>
          <p v-if="emisor.telefono">
            {{ emisor.telefono }}
          </p>
          <p
            v-if="emisor.email"
            class="text-blue-700 underline"
          >
            {{ emisor.email }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
