<!-- eslint-disable vue/html-closing-bracket-newline -->
<!-- eslint-disable @typescript-eslint/no-explicit-any -->
<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import type { DropdownMenuItem } from '@nuxt/ui'
import { navigationIconOptions } from '#shared/utils/navigation-icons'
import {
  COLUMNS_BLOCK_INFO, CONTENT_BLOCK_INFO, CONTENT_BLOCK_TYPES, type ContentBlockType,
  createColumnsBlock, createContentBlock, isContentBlockType
} from '#shared/utils/page-blocks'
import { DATA_VIEW_BLOCK_INFO, DATA_VIEW_BLOCK_TYPES, createDataViewBlock, isDataViewBlockType } from '#shared/utils/data-views'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout',
  autobj: ['ADMIN'],
  autact: ['01'],
  autvar: {}
})

const route = useRoute()
const router = useRouter()
const toast = useToast()
const isSaving = ref(false)
const apiErrors = ref<any>(null)
const mostrarDisenadorTabs = ref(false)

const pageId = computed(() => route.query.id as string || null)
const isEditing = computed(() => pageId.value !== null)

interface DatabaseColumn {
  name: string
  dataType: string
  type?: string
  notNull: boolean
  hasDefault: boolean
  isPrimaryKey: boolean
}

interface DatabaseTable {
  tableName: string
  isProtected: boolean
  isView?: boolean
  columns: DatabaseColumn[]
}

const { data: databaseTables } = useAsyncData<DatabaseTable[]>(
  'databaseTables',
  // Con las vistas: tablas dinámicas, vistas de datos y gráficos pueden leer de ellas.
  () => $fetch<DatabaseTable[]>('/api/db/tables', { query: { vistas: 1 } }),
  { default: () => [] }
)

function getTableColumns(tableName?: string) {
  const tables = Array.isArray(databaseTables.value) ? databaseTables.value : []
  return tables.find(table => table.tableName === tableName)?.columns || []
}

function ensureDynamicTableDefaults(block: any) {
  if (block.type !== 'dynamic-table') return
  block.onRowClickAction ||= 'fill-form'
  block.targetPage ||= ''
  block.targetParam ||= 'id'
  block.filterByQueryParam = Boolean(block.filterByQueryParam)
  block.queryParamField ||= ''
  block.queryParamSource ||= ''
}

function initializeBlockDataSource(block: any) {
  if (block.type !== 'form-fields' && block.type !== 'dynamic-table') return

  const tableFromApi = typeof block.apiPut === 'string'
    ? new URLSearchParams(block.apiPut.split('?')[1] || '').get('table')
    : null
  block.tableName ||= tableFromApi || 'propiedades'
  if (block.type === 'form-fields') {
    block.apiPut ||= `/api/db/save-form?table=${encodeURIComponent(block.tableName)}`
  }
  if (block.type === 'dynamic-table' && !Array.isArray(block.availableColumns)) {
    block.availableColumns = getTableColumns(block.tableName).map(column => ({
      id: column.name,
      label: column.name,
      visible: true
    }))
  }
  ensureDynamicTableDefaults(block)
}

// Estado Único del Formulario con el Array de Bloques
const formState = reactive({
  slug: '',
  title: '',
  meta: {
    layout: 'dashboard-layout',
    middleware: ['authenticated'],
    obj_req: 'ADMIN',
    // 03 (Visualizar) para entrar; crear, modificar y borrar se controlan con 01, 02 y 04 en los formularios
    act_req: '03' },
  content: {
    blocks: [] as any[]
  }
})

function createFormBlock(title: string, description: string, id = `block_${Date.now()}`) {
  return {
    id,
    type: 'form-fields',
    tableName: 'propiedades',
    apiPut: '/api/db/save-form?table=propiedades',
    title,
    description,
    formId: 'dynamic-form',
    schemaType: 'profile',
    fields: [{ id: 'name', type: 'text', label: 'Nombre', required: true }]
  }
}

function createDynamicTableBlock(title: string, description: string, id = `block_${Date.now()}`) {
  return {
    id,
    type: 'dynamic-table',
    title,
    description,
    tableName: 'propiedades',
    onRowClickAction: 'fill-form',
    targetPage: '',
    targetParam: 'id',
    filterByQueryParam: false,
    queryParamField: '',
    queryParamSource: '',
    availableColumns: getTableColumns('propiedades').map(column => ({
      id: column.name,
      label: column.name,
      visible: true
    }))
  }
}

const addFormBlock = () => {
  formState.content.blocks.push(createFormBlock('Nuevo Formulario', 'Descripción del formulario'))
}

const addSapBlock = () => {
  formState.content.blocks.push({
    id: `block_${Date.now()}`,
    type: 'sap-tabs',
    title: 'Gestión de Autorizaciones SAP',
    description: 'Administración de perfiles técnicos.',
    tableTitle: 'Perfiles Existentes',
    assignTitle: 'Maestro de Usuarios (SU01)'
  })
}

const addDynamicTableBlock = () => {
  formState.content.blocks.push(createDynamicTableBlock(
    'Nuevo Listado Dinámico',
    'Listado con selección de columnas en tiempo real.'
  ))
}

const removeBlock = (index: number) => {
  formState.content.blocks.splice(index, 1)
}

/** Sube (-1) o baja (+1) un bloque de la raíz, saltando el formulario por pestañas (tiene su propio diseñador). */
function moverBloque(block: any, offset: number) {
  const blocks = formState.content.blocks
  const from = blocks.indexOf(block)
  let to = from + offset
  while (blocks[to]?.type === 'form-fields-tabs') to += offset
  if (from === -1 || to < 0 || to >= blocks.length) return
  blocks.splice(from, 1)
  blocks.splice(to, 0, block)
}

// Cargar desde PostgreSQL respetando el nuevo esquema unificado
onMounted(async () => {
  if (isEditing.value) {
    try {
      const pageData = await $fetch<any>(`/api/pages/by-id/${pageId.value}`)
      if (pageData) {
        formState.slug = pageData.slug
        formState.title = pageData.title
        if (pageData.meta) formState.meta = { ...pageData.meta }

        if (pageData.content?.blocks) {
          formState.content.blocks = [...pageData.content.blocks]

          // Asegurar que si algún bloque dinámico en la BD no tiene los campos nuevos, se inicialicen en el cliente
          formState.content.blocks.forEach((block) => {
            initializeBlockDataSource(block)
            if (block.type === 'dynamic-table') {
              if (!block.availableColumns?.length) {
                block.availableColumns = getTableColumns(block.tableName).map(column => ({
                  id: column.name,
                  label: column.name,
                  visible: true
                }))
              }
            }
            if (block.type === 'columns' && Array.isArray(block.columns)) {
              block.columns.forEach((column: any) => {
                if (!Array.isArray(column.blocks)) column.blocks = []
                column.blocks.forEach(initializeBlockDataSource)
              })
            }
            if (block.type === 'form-fields-tabs') {
              if (!Array.isArray(block.tabs)) block.tabs = []
              block.tabs.forEach((tab: any, tabIndex: number) => {
                tab.id ||= `tab-${Date.now()}-${tabIndex + 1}`
                tab.label ||= 'Nueva pestaña'
                tab.icon ||= 'i-lucide-folder'
                if (!Array.isArray(tab.blocks)) tab.blocks = []
                tab.blocks.forEach(initializeBlockDataSource)
                if (Array.isArray(tab.fields)) {
                  tab.blocks.push({
                    id: `block_${Date.now()}_migration`,
                    type: 'form-fields',
                    title: tab.label,
                    description: 'Formulario migrado',
                    tableName: 'propiedades',
                    apiPut: '/api/db/save-form?table=propiedades',
                    fields: tab.fields
                  })
                  tab.fields = undefined
                }
              })
              if (block.tabs.length) {
                mostrarDisenadorTabs.value = true
              }
            }
          })
        }
      }
    } catch {
      toast.add({ title: 'Error', description: 'No se pudo cargar la interfaz.', color: 'error' })
    }
  }
})

const finalPayload = computed(() => formState)

// Dentro de la función handlePublishPage() en pages/admin/paginas/page-creator.vue
async function handlePublishPage() {
  isSaving.value = true
  apiErrors.value = null

  // 1. Determinamos la URL y el método correcto (Tu lógica intacta)
  const url = isEditing.value ? `/api/pages/by-id/${pageId.value}` : '/api/pages/create'
  const method = isEditing.value ? 'PUT' : 'POST'

  // 👑 2. SANEAMIENTO PROFUNDO DE METADATOS (Satisface Zod 422):
  // Creamos un objeto limpio para meta forzando el formato Snake Case de PostgreSQL
  const metaSaneado = {
    layout: formState.meta?.layout || 'dashboard-layout',
    middleware: formState.meta?.middleware || ['authenticated'],
    // Capturamos obj_req o su variante en camelCase, asegurando un valor por defecto si viniera vacío
    obj_req: formState.meta?.obj_req || 'PROPIEDADES',
    act_req: formState.meta?.act_req || '03'
  }

  // 👑 3. SANEAMIENTO DE BLOQUES EN CALIENTE:
  // Recorremos los bloques y nos aseguramos de que el de tipo 'form-fields-tabs'
  // contenga las propiedades estructurales que Zod exige inspeccionar en la raíz
  const bloquesSaneados = (formState.content?.blocks || []).map((block: any) => {
    const clonBloque = { ...block }

    ensureDynamicTableDefaults(clonBloque)

    if (clonBloque.type === 'columns') {
      clonBloque.columns = (clonBloque.columns || []).map((column: any) => {
        const blocks = Array.isArray(column.blocks) ? column.blocks : []
        blocks.forEach(ensureDynamicTableDefaults)
        return { ...column, blocks }
      })
    }

    if (clonBloque.type === 'form-fields-tabs') {
      clonBloque.title = clonBloque.title || 'Formulario Modular'
      clonBloque.description = clonBloque.description || 'Estructura por pestañas'
      clonBloque.tabs = clonBloque.tabs || []
      // Asegurar que cada tab tenga blocks
      clonBloque.tabs = clonBloque.tabs.map((tab: any) => {
        const clonTab = { ...tab }
        clonTab.label ||= 'Nueva pestaña'
        clonTab.icon ||= 'i-lucide-folder'
        if (!Array.isArray(clonTab.blocks)) clonTab.blocks = []
        clonTab.blocks.forEach(ensureDynamicTableDefaults)
        return clonTab
      })
      // Para compatibilidad con APIs que esperan fields en raíz, sincronizamos
      clonBloque.fields = clonBloque.tabs.flatMap((t: any) =>
        (t.blocks || [])
          .filter((b: any) => b.type === 'form-fields')
          .flatMap((b: any) => b.fields || [])
      )
    }
    return clonBloque
  })

  try {
    // 4. LANZAMIENTO ATÓMICO DEL FETCH
    await $fetch(url, {
      method: method,
      body: {
        slug: formState.slug,
        title: formState.title,
        meta: metaSaneado, // Inyectamos el objeto meta corregido y limpio
        content: {
          blocks: bloquesSaneados // Inyectamos el array de bloques homologados
        }
      }
    })

    // Alerta de éxito con el componente de Nuxt UI
    toast.add({
      title: isEditing.value ? '¡Cambios Guardados!' : '¡Página Creada!',
      description: 'La estructura se persistió correctamente en PostgreSQL.',
      color: 'success',
      icon: 'i-lucide-circle-check'
    })

    // Si es creación, redirigimos al listado principal
    if (!isEditing.value) {
      router.push('/admin/paginas/pages-list')
    }
  } catch (error: any) {
    // Capturamos el mapa de errores que devuelve Zod para que tu interfaz sepa qué pintar
    if (error.data) {
      apiErrors.value = error.data
    }

    const desgloseError = error.data?.message || 'La estructura no coincide con las reglas del backend (422).'

    toast.add({
      title: 'Error al grabar',
      description: desgloseError,
      color: 'error'
    })
  } finally {
    isSaving.value = false
  }
}

// 1. Consumimos el endpoint del catálogo maestro de objetos SAP.
// Devuelve TODOS los objetos registrados en sap_objects_master, no solo los que
// ya tienen campos definidos en sap_object_fields, de modo que ningún objeto
// de autorización quede fuera del desplegable.
const { data: todosLosObjetosSap } = useAsyncData<any[]>(
  'todosLosObjetosSap',
  () => $fetch<any[]>('/api/admin/sap-objects-master'),
  { default: () => [] }
)

// 👑 2. LISTA COMPLETA DE OBJETOS DE AUTORIZACIÓN DEL CATÁLOGO MAESTRO
// Se deriva de sap_objects_master para que aparezcan todos los objetos registrados,
// incluso aquellos que todavía no tengan campos asociados.
const listaObjetosSapDropdown = computed<string[]>(() => {
  if (!todosLosObjetosSap.value) return []

  const todosLosNombres = todosLosObjetosSap.value.map((o: any) => o.objectName)

  // El Set elimina duplicados y .sort() ordena alfabéticamente para una lista estable
  return [...new Set(todosLosNombres)].sort()
})
// ============================================================
// BLOQUES ADICIONALES DE LA INTERFAZ
// ============================================================

const addStatBlock = () => {
  formState.content.blocks.push({
    id: `block_${Date.now()}`,
    type: 'stat-cards',
    title: 'Métricas / KPIs',
    description: 'Indicadores principales.',
    stats: [
      {
        label: 'Total',
        value: '0',
        change: '+0%',
        icon: 'i-lucide-chart-no-axes-column-increasing'
      }
    ]
  })
}

const addLogsBlock = () => {
  formState.content.blocks.push({
    id: `block_${Date.now()}`,
    type: 'sap-logs',
    title: 'Historial de Auditoría',
    description: 'Registro de actividad y operaciones.',
    logs: []
  })
}

const addCodeBlock = () => {
  formState.content.blocks.push({
    id: `block_${Date.now()}`,
    type: 'code-viewer',
    title: 'Visor de Código Técnico',
    description: 'Código técnico o parámetros.',
    code: ''
  })
}

const blockCreationItems: DropdownMenuItem[][] = [[
  { label: 'Formulario', icon: 'i-lucide-square-pen', onSelect: addFormBlock },
  { label: 'Gestión SAP', icon: 'i-lucide-shield-check', onSelect: addSapBlock },
  { label: 'Tabla Dinámica', icon: 'i-lucide-database', onSelect: addDynamicTableBlock },
  { label: 'Métricas', icon: 'i-lucide-chart-no-axes-column-increasing', onSelect: addStatBlock },
  { label: 'Auditoría', icon: 'i-lucide-clock', onSelect: addLogsBlock },
  { label: 'Visor Código', icon: 'i-lucide-code', onSelect: addCodeBlock },
  {
    label: 'Formulario por Pestañas',
    icon: 'i-lucide-layers',
    onSelect: () => {
      mostrarDisenadorTabs.value = !mostrarDisenadorTabs.value
    }
  }
], [
  // Maquetación y contenido web (shared/utils/page-blocks.ts)
  {
    label: COLUMNS_BLOCK_INFO.label,
    icon: COLUMNS_BLOCK_INFO.icon,
    onSelect: () => formState.content.blocks.push(createColumnsBlock())
  }
], CONTENT_BLOCK_TYPES.map(type => ({
  label: CONTENT_BLOCK_INFO[type].label,
  icon: CONTENT_BLOCK_INFO[type].icon,
  onSelect: () => formState.content.blocks.push(createContentBlock(type))
})),
// Bloques genéricos de datos: ficha, tabla con totales, gráfico… (shared/utils/data-views.ts)
DATA_VIEW_BLOCK_TYPES.map(type => ({
  label: DATA_VIEW_BLOCK_INFO[type].label,
  icon: DATA_VIEW_BLOCK_INFO[type].icon,
  onSelect: () => formState.content.blocks.push(createDataViewBlock(type))
}))]

const DATA_BLOCK_INFO: Record<string, { label: string, icon: string }> = {
  'form-fields': { label: 'Formulario', icon: 'i-lucide-square-pen' },
  'form-fields-tabs': { label: 'Formulario por Pestañas', icon: 'i-lucide-layers' },
  'sap-tabs': { label: 'Gestión SAP', icon: 'i-lucide-table-2' },
  'stat-cards': { label: 'Métricas / KPIs', icon: 'i-lucide-chart-no-axes-column-increasing' },
  'sap-logs': { label: 'Historial de Auditoría', icon: 'i-lucide-clock' },
  'code-viewer': { label: 'Visor de Código', icon: 'i-lucide-code' },
  'dynamic-table': { label: 'Tabla Dinámica Universal', icon: 'i-lucide-database' },
  'columns': COLUMNS_BLOCK_INFO
}

/** Nombre e icono de un bloque para la cabecera de su tarjeta en el editor. */
function blockInfo(type: string) {
  if (isContentBlockType(type)) return CONTENT_BLOCK_INFO[type]
  if (isDataViewBlockType(type)) return DATA_VIEW_BLOCK_INFO[type]
  return DATA_BLOCK_INFO[type] ?? { label: type, icon: 'i-lucide-square' }
}

/** Bloques con editor propio (sin los campos genéricos de título y descripción). */
function hasOwnEditor(type: string) {
  return type === 'form-fields' || type === 'dynamic-table' || type === 'columns' || isContentBlockType(type)
}

function createTableForColumn(id: string) {
  return createDynamicTableBlock('Tabla en columna', '', id)
}

// ============================================================
// DISEÑADOR DE FORMULARIO POR PESTAÑAS
// ============================================================

function obtenerBloqueTabs() {
  if (!formState.content) formState.content = { blocks: [] }
  if (!formState.content.blocks) formState.content.blocks = []
  return formState.content.blocks.find((b: any) => b.type === 'form-fields-tabs')
}

const bloqueTabs = computed(() => obtenerBloqueTabs())
const bloquesRaizVisibles = computed(() =>
  formState.content.blocks.filter(block => block.type !== 'form-fields-tabs')
)

function agregarPestaña() {
  let formBlock = obtenerBloqueTabs()
  if (!formBlock) {
    formBlock = {
      id: `block_${Date.now()}`,
      type: 'form-fields-tabs',
      title: 'Formulario por Pestañas',
      description: 'Estructura modular',
      fields: [],
      tabs: []
    }
    formState.content.blocks.push(formBlock)
  }

  if (!Array.isArray(formBlock.tabs)) {
    formBlock.tabs = []
  }

  formBlock.tabs.push({
    id: `tab-${Date.now()}-${formBlock.tabs.length + 1}`,
    icon: 'i-lucide-folder',
    label: 'Nueva pestaña',
    blocks: []
  })

  mostrarDisenadorTabs.value = true
}

type TabBlockType = 'form-fields' | 'sap-tabs' | 'dynamic-table' | 'stat-cards' | 'sap-logs' | 'code-viewer' | ContentBlockType

const tabBlockIcons: Record<string, string> = {
  'form-fields': 'i-lucide-square-pen',
  'sap-tabs': 'i-lucide-shield-check',
  'dynamic-table': 'i-lucide-database',
  'stat-cards': 'i-lucide-chart-no-axes-column-increasing',
  'sap-logs': 'i-lucide-clock',
  'code-viewer': 'i-lucide-code',
  ...Object.fromEntries(CONTENT_BLOCK_TYPES.map(type => [type, CONTENT_BLOCK_INFO[type].icon]))
}

const tabBlockTypes: Array<{ type: TabBlockType, label: string, icon: string }> = [
  { type: 'form-fields', label: 'Formulario', icon: 'i-lucide-square-pen' },
  { type: 'sap-tabs', label: 'Gestión SAP', icon: 'i-lucide-shield-check' },
  { type: 'dynamic-table', label: 'Tabla Dinámica', icon: 'i-lucide-database' },
  { type: 'stat-cards', label: 'Métricas', icon: 'i-lucide-chart-no-axes-column-increasing' },
  { type: 'sap-logs', label: 'Auditoría', icon: 'i-lucide-clock' },
  { type: 'code-viewer', label: 'Visor Código', icon: 'i-lucide-code' }
]

function getTabBlockMenuItems(tabId: string): DropdownMenuItem[][] {
  return [tabBlockTypes.map(item => ({
    label: item.label,
    icon: item.icon,
    onSelect: () => agregarBloqueAPestana(tabId, item.type)
  })), CONTENT_BLOCK_TYPES.map(type => ({
    label: CONTENT_BLOCK_INFO[type].label,
    icon: CONTENT_BLOCK_INFO[type].icon,
    onSelect: () => agregarBloqueAPestana(tabId, type)
  }))]
}

function agregarBloqueAPestana(tabId: string, tipo: TabBlockType) {
  const formBlock = obtenerBloqueTabs()
  if (!formBlock || !formBlock.tabs) return

  const tabDestino = formBlock.tabs.find((tab: any) => tab.id === tabId)
  if (!tabDestino) return

  if (!Array.isArray(tabDestino.blocks)) {
    tabDestino.blocks = []
  }

  const newId = `block_${Date.now()}`

  if (isContentBlockType(tipo)) {
    tabDestino.blocks.push(createContentBlock(tipo))
  } else if (tipo === 'form-fields') {
    tabDestino.blocks.push(createFormBlock('Formulario en Pestaña', 'Formulario embebido', newId))
  } else if (tipo === 'sap-tabs') {
    tabDestino.blocks.push({
      id: newId,
      type: 'sap-tabs',
      title: 'Gestión de Autorizaciones SAP',
      description: 'Administración de perfiles técnicos.',
      tableTitle: 'Perfiles Existentes',
      assignTitle: 'Maestro de Usuarios (SU01)'
    })
  } else if (tipo === 'dynamic-table') {
    tabDestino.blocks.push(createDynamicTableBlock('Tabla Dinámica en Pestaña', 'Listado de registros embebido', newId))
  } else if (tipo === 'stat-cards') {
    tabDestino.blocks.push({
      id: newId,
      type: 'stat-cards',
      title: 'Indicadores en Pestaña',
      description: 'KPIs embebidos',
      stats: [{ label: 'Métrica 1', value: '0', change: '+0%', icon: 'i-lucide-chart-no-axes-column-increasing' }]
    })
  } else if (tipo === 'code-viewer') {
    tabDestino.blocks.push({
      id: newId,
      type: 'code-viewer',
      title: 'Visor de Código en Pestaña',
      description: 'Visor embebido',
      code: '// Tu código aquí'
    })
  } else if (tipo === 'sap-logs') {
    tabDestino.blocks.push({
      id: newId,
      type: 'sap-logs',
      title: 'Historial de Auditoría',
      description: 'Registro de actividad y operaciones.',
      logs: []
    })
  }
}

function quitarBloqueDePestana(tabId: string, blockIndex: number) {
  const formBlock = obtenerBloqueTabs()
  const tabDestino = formBlock?.tabs?.find((tab: any) => tab.id === tabId)
  if (!tabDestino?.blocks) return
  tabDestino.blocks.splice(blockIndex, 1)
}

function quitarBloqueTabs() {
  const index = formState.content.blocks.findIndex(block => block.type === 'form-fields-tabs')
  if (index !== -1) removeBlock(index)
  mostrarDisenadorTabs.value = false
}
</script>

<!-- pages/admin/paginas/page-creator.vue - TEMPLATE CORREGIDO -->
<template>
  <ClientOnly>
    <div class="h-full w-full overflow-y-auto bg-gray-50 dark:bg-gray-950/20">
      <div class="w-full space-y-6 p-6 pb-24">
        <!-- Encabezado del Creador -->
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-gray-200 dark:border-gray-800 pb-4 gap-4">
          <div>
            <h1 class="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <UIcon
                name="i-lucide-cpu"
                class="text-primary-500"
              />
              {{ isEditing ? 'Modificar Interfaz JSON-DB' : 'Programa Conversor: UI a JSON-DB' }}
            </h1>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Diseña interfaces de forma visual. El programa generará el JSON estructurado y lo persistirá en Postgres.
            </p>
          </div>
          <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row justify-end">
            <UButton
              color="primary"
              icon="i-lucide-cloud-upload"
              size="lg"
              :loading="isSaving"
              :label="isEditing ? 'Actualizar Cambios en BD' : 'Guardar Nueva Página en BD'"
              class="w-full justify-center sm:w-auto"
              @click="handlePublishPage"
            />
          </div>
        </div>

        <!-- Alerta de Errores de Validación -->
        <UAlert
          v-if="apiErrors"
          icon="i-lucide-triangle-alert"
          color="error"
          variant="soft"
          title="El servidor rechazó el JSON"
          description="Revisa los campos marcados en rojo. La estructura no coincide con las reglas del backend."
          class="mb-4"
        />

        <!-- Cuadrícula Principal Adaptativa -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- COLUMNA IZQUIERDA: CONTROLES DE CONFIGURACIÓN -->
          <div class="lg:col-span-7 space-y-6">
            <!-- Parámetros de Ruta -->
            <UCard>
              <template #header>
                <h3 class="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                  <UIcon name="i-lucide-link" /> Parámetros Obligatorios (Ruta y Metadatos)
                </h3>
              </template>
              <div class="space-y-4">
                <UFormField
                  label="Slug de la Página (URL de acceso)"
                  required
                >
                  <UInput
                    v-model="formState.slug"
                    placeholder="ej: user/profile"
                    class="w-full"
                  />
                </UFormField>
                <UFormField
                  label="Título Interno de la Página"
                  required
                >
                  <UInput
                    v-model="formState.title"
                    placeholder="ej: Tabla de Lenguetas"
                    class="w-full"
                  />
                </UFormField>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4 border border-dashed border-primary-500/30 rounded-xl p-4 bg-primary-500/5 mb-4">
                <!-- INPUT 1: OBJETO DE AUTORIZACIÓN SAP -->
                <UFormField
                  label="Objeto de Autorización SAP (obj_req) *"
                  required
                  description="Ejemplo: ADMIN, USUARIO, PROPIEDADES"
                >
                  <USelectMenu
                    v-model="formState.meta.obj_req"
                    :items="listaObjetosSapDropdown"
                    placeholder="Selecciona un objeto SAP..."
                    icon="i-lucide-shield-check"
                    searchable
                    search-placeholder="Escribe para buscar objeto..."
                  />
                </UFormField>

                <!-- INPUT 2: ACTIVIDAD SAP -->
                <UFormField
                  label="Actividad SAP Requerida (act_req) *"
                  required
                  description="Actividad para entrar en la página. Por defecto '03' (Visualizar)"
                >
                  <UInput
                    v-model="formState.meta.act_req"
                    placeholder="Ejemplo: 03"
                    maxlength="2"
                    icon="i-lucide-key-round"
                  />
                </UFormField>
              </div>
            </UCard>

            <!-- Card de Componentes Inyectados -->
            <UCard>
              <template #header>
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 w-full">
                  <div class="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-2">
                    <UIcon
                      name="i-lucide-panels-top-left"
                      class="text-xl text-gray-400"
                    />
                    <h3 class="font-semibold text-gray-900 dark:text-white">
                      Componentes de la Interfaz
                    </h3>
                  </div>
                  <UDropdownMenu
                    :items="blockCreationItems"
                    :content="{ align: 'end' }"
                  >
                    <UButton
                      color="primary"
                      size="sm"
                      icon="i-lucide-plus"
                      trailing-icon="i-lucide-chevron-down"
                      label="Añadir"
                    />
                  </UDropdownMenu>
                </div>
              </template>

              <div
                v-if="mostrarDisenadorTabs"
                class="mb-6 space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900/50"
              >
                <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h3 class="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                    <UIcon
                      name="i-lucide-layers"
                      class="text-primary-500"
                    />
                    Diseñador de Formulario por Pestañas
                  </h3>
                  <div class="flex items-center gap-2">
                    <UButton
                      label="Quitar formulario"
                      color="error"
                      variant="ghost"
                      size="sm"
                      icon="i-lucide-trash"
                      @click="quitarBloqueTabs"
                    />
                    <UButton
                      label="Crear pestaña"
                      color="primary"
                      variant="soft"
                      size="sm"
                      icon="i-lucide-plus"
                      @click="agregarPestaña"
                    />
                  </div>
                </div>

                <p
                  v-if="!bloqueTabs?.tabs?.length"
                  class="rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm italic text-gray-400 dark:border-gray-700"
                >
                  Aún no hay pestañas. Pulsa «Crear pestaña» para empezar.
                </p>

                <div
                  v-for="tab in (bloqueTabs?.tabs || [])"
                  :key="tab.id"
                  class="space-y-3 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
                >
                  <div class="grid grid-cols-1 items-end gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                    <UFormField label="Nombre de la pestaña">
                      <div class="flex items-center gap-2">
                        <UIcon
                          :name="tab.icon || 'i-lucide-folder'"
                          class="size-5 shrink-0 text-gray-500"
                        />
                        <UInput
                          v-model="tab.label"
                          placeholder="Nombre de la pestaña"
                          size="sm"
                          class="w-full"
                        />
                      </div>
                    </UFormField>

                    <UFormField label="Icono de la pestaña">
                      <USelectMenu
                        v-model="tab.icon"
                        :items="navigationIconOptions"
                        value-key="value"
                        label-key="label"
                        :aria-label="`Icono de ${tab.label}`"
                        searchable
                        create-item="always"
                        placeholder="Busca o escribe un icono..."
                        size="sm"
                        class="w-full"
                      >
                        <template #leading>
                          <UIcon
                            v-if="tab.icon"
                            :name="tab.icon"
                          />
                        </template>
                        <template #item="{ item }">
                          <UIcon
                            :name="item.value"
                            class="size-4"
                          />
                          <span>{{ item.label }}</span>
                        </template>
                      </USelectMenu>
                    </UFormField>

                    <UDropdownMenu
                      :items="getTabBlockMenuItems(tab.id)"
                      :content="{ align: 'end' }"
                    >
                      <UButton
                        label="Añadir bloque"
                        color="primary"
                        variant="soft"
                        size="sm"
                        icon="i-lucide-plus"
                        trailing-icon="i-lucide-chevron-down"
                      />
                    </UDropdownMenu>
                  </div>

                  <div
                    v-if="!tab.blocks?.length"
                    class="rounded-lg border border-dashed border-gray-200 px-3 py-5 text-center text-xs italic text-gray-400 dark:border-gray-800"
                  >
                    Esta pestaña todavía no tiene bloques.
                  </div>

                  <div
                    v-for="(bloque, bIdx) in (tab.blocks || [])"
                    :key="`${bloque.id}-${bIdx}`"
                    class="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-800 dark:bg-gray-950"
                  >
                    <div class="flex items-center justify-between border-b border-gray-200 pb-2 dark:border-gray-800">
                      <span class="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300">
                        <UIcon
                          :name="tabBlockIcons[bloque.type] || 'i-lucide-code'"
                        />
                        {{ bloque.title || bloque.type }}
                        <span class="font-normal text-gray-400">({{ bloque.type }})</span>
                      </span>
                      <UButton
                        icon="i-lucide-x"
                        color="error"
                        variant="ghost"
                        size="xs"
                        :aria-label="`Quitar ${bloque.title || bloque.type}`"
                        @click="quitarBloqueDePestana(tab.id, Number(bIdx))"
                      />
                    </div>

                    <PageDataBlockEditor
                      v-if="bloque.type === 'form-fields' || bloque.type === 'dynamic-table'"
                      :block="bloque"
                      :tables="databaseTables || []"
                    />

                    <PageContentBlockEditor
                      v-else-if="isContentBlockType(bloque.type)"
                      :block="bloque"
                    />

                    <div
                      v-else-if="bloque.type === 'sap-tabs'"
                      class="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                      <UFormField label="Etiqueta Tabla (Pestaña 1)">
                        <UInput
                          v-model="bloque.tableTitle"
                          size="sm"
                          class="w-full"
                        />
                      </UFormField>
                      <UFormField label="Etiqueta Maestro SU01 (Pestaña 2)">
                        <UInput
                          v-model="bloque.assignTitle"
                          size="sm"
                          class="w-full"
                        />
                      </UFormField>
                    </div>

                    <div
                      v-else-if="bloque.type === 'stat-cards'"
                      class="space-y-2"
                    >
                      <div class="flex items-center justify-between">
                        <span class="text-xs font-semibold text-gray-500">Métricas</span>
                        <UButton
                          icon="i-lucide-plus"
                          size="xs"
                          variant="subtle"
                          label="Añadir métrica"
                          @click="() => {
                            if (!bloque.stats) bloque.stats = []
                            bloque.stats.push({ label: 'Métrica', value: '0', change: '+0%', icon: 'i-lucide-chart-no-axes-column-increasing' })
                          }"
                        />
                      </div>
                      <div
                        v-for="(stat, sIdx) in (bloque.stats || [])"
                        :key="sIdx"
                        class="flex flex-wrap items-center gap-2"
                      >
                        <UInput
                          v-model="stat.label"
                          placeholder="Etiqueta"
                          size="sm"
                          class="min-w-32 flex-1"
                        />
                        <UInput
                          v-model="stat.value"
                          placeholder="Valor"
                          size="sm"
                          class="min-w-24 flex-1"
                        />
                        <UInput
                          v-model="stat.change"
                          placeholder="Cambio"
                          size="sm"
                          class="min-w-24 flex-1"
                        />
                        <UButton
                          icon="i-lucide-x"
                          color="error"
                          variant="ghost"
                          size="xs"
                          aria-label="Quitar métrica"
                          @click="bloque.stats.splice(sIdx, 1)"
                        />
                      </div>
                    </div>

                    <div
                      v-else-if="bloque.type === 'sap-logs'"
                      class="space-y-2"
                    >
                      <div class="flex items-center justify-between">
                        <span class="text-xs font-semibold text-gray-500">Entradas de auditoría</span>
                        <UButton
                          icon="i-lucide-plus"
                          size="xs"
                          variant="subtle"
                          label="Añadir entrada"
                          @click="() => {
                            if (!bloque.logs) bloque.logs = []
                            bloque.logs.push({ admin: '', date: '', action: '' })
                          }"
                        />
                      </div>
                      <div
                        v-for="(log, lIdx) in (bloque.logs || [])"
                        :key="lIdx"
                        class="grid grid-cols-1 gap-2 sm:grid-cols-2"
                      >
                        <UInput
                          v-model="log.admin"
                          placeholder="Usuario"
                          size="sm"
                        />
                        <UInput
                          v-model="log.date"
                          placeholder="Fecha y hora"
                          size="sm"
                        />
                        <UInput
                          v-model="log.action"
                          placeholder="Acción"
                          size="sm"
                          class="sm:col-span-2"
                        />
                        <UButton
                          icon="i-lucide-x"
                          color="error"
                          variant="ghost"
                          size="xs"
                          label="Quitar entrada"
                          class="sm:col-span-2 sm:justify-self-end"
                          @click="bloque.logs.splice(lIdx, 1)"
                        />
                      </div>
                    </div>

                    <UFormField
                      v-else-if="bloque.type === 'code-viewer'"
                      label="Código a mostrar"
                    >
                      <UTextarea
                        v-model="bloque.code"
                        :rows="4"
                        size="sm"
                        class="w-full font-mono"
                      />
                    </UFormField>
                  </div>
                </div>
              </div>
              <!-- Mensaje si el array de bloques está vacío -->
              <div
                v-if="formState.content.blocks.length === 0"
                class="p-6 text-center text-gray-400 text-xs italic"
              >
                No hay bloques añadidos en esta página. Pulsa un botón superior para inyectar componentes.
              </div>

              <!-- BUCLE DE BLOQUES UNIFICADOS -->
              <div
                v-for="(block, bIndex) in bloquesRaizVisibles"
                :key="block.id"
                class="space-y-4 mb-4 border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-gray-50/50 dark:bg-gray-900/30"
              >
                <div class="flex justify-between items-center border-b border-gray-100 dark:border-gray-800 pb-2">
                  <span class="text-sm font-bold flex items-center gap-2 text-gray-700 dark:text-gray-300">
                    <UIcon :name="blockInfo(block.type).icon" />
                    Bloque #{{ bIndex + 1 }}: {{ blockInfo(block.type).label }}
                  </span>
                  <div class="flex items-center gap-1">
                    <UButton
                      icon="i-lucide-arrow-up"
                      variant="ghost"
                      size="xs"
                      aria-label="Subir bloque"
                      :disabled="bIndex === 0"
                      @click="moverBloque(block, -1)"
                    />
                    <UButton
                      icon="i-lucide-arrow-down"
                      variant="ghost"
                      size="xs"
                      aria-label="Bajar bloque"
                      :disabled="bIndex === bloquesRaizVisibles.length - 1"
                      @click="moverBloque(block, 1)"
                    />
                    <UButton
                      icon="i-lucide-trash"
                      color="error"
                      variant="ghost"
                      size="xs"
                      label="Quitar"
                      @click="removeBlock(formState.content.blocks.indexOf(block))"
                    />
                  </div>
                </div>

                <div class="space-y-3 pt-2">
                  <div
                    v-if="!hasOwnEditor(block.type)"
                    class="space-y-3"
                  >
                    <UFormField label="Título del Bloque">
                      <UInput
                        v-model="block.title"
                        class="w-full"
                      />
                    </UFormField>
                    <UFormField label="Descripción / Subtítulo">
                      <UInput
                        v-model="block.description"
                        class="w-full"
                      />
                    </UFormField>
                  </div>

                  <PageDataBlockEditor
                    v-if="block.type === 'form-fields' || block.type === 'dynamic-table'"
                    :block="block"
                    :tables="databaseTables || []"
                    class="border-t border-gray-100 dark:border-gray-800 pt-3"
                  />

                  <PageContentBlockEditor
                    v-if="isContentBlockType(block.type)"
                    :block="block"
                  />

                  <PageDataViewEditor
                    v-if="isDataViewBlockType(block.type)"
                    :block="block"
                    :tables="databaseTables || []"
                  />

                  <PageColumnsEditor
                    v-if="block.type === 'columns'"
                    :block="block"
                    :tables="databaseTables || []"
                    :create-dynamic-table="createTableForColumn"
                  />

                  <!-- CONFIGURACIÓN ESPECÍFICA: GESTIÓN SAP -->
                  <div
                    v-if="block.type === 'sap-tabs'"
                    class="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 dark:border-gray-800 pt-3"
                  >
                    <UFormField label="Etiqueta Tabla (Pestaña 1)">
                      <UInput
                        v-model="block.tableTitle"
                        class="w-full"
                      />
                    </UFormField>
                    <UFormField label="Etiqueta Maestro SU01 (Pestaña 2)">
                      <UInput
                        v-model="block.assignTitle"
                        class="w-full"
                      />
                    </UFormField>
                  </div>

                  <!-- [NUEVO] SUBFORMULARIO EDITABLE: PANEL DE INDICADORES (stat-cards) -->
                  <div
                    v-if="block.type === 'stat-cards'"
                    class="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3"
                  >
                    <p class="text-xs text-gray-400 italic">
                      Modifica los valores del panel de indicadores (KPIs):
                    </p>
                    <div
                      v-for="(stat, sIdx) in block.stats || []"
                      :key="sIdx"
                      class="flex flex-col sm:flex-row gap-2 bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800"
                    >
                      <UInput
                        v-model="stat.label"
                        placeholder="Nombre Métrica"
                        size="sm"
                        class="w-full sm:w-1/3"
                      />
                      <UInput
                        v-model="stat.value"
                        placeholder="Valor numérico"
                        size="sm"
                        class="w-full sm:w-1/3"
                      />
                      <UInput
                        v-model="stat.change"
                        placeholder="Tendencia (ej: +4%)"
                        size="sm"
                        class="w-full sm:w-1/3"
                      />
                    </div>
                  </div>

                  <!-- [NUEVO] SUBFORMULARIO EDITABLE: TIMELINE DE AUDITORÍA (sap-logs) -->
                  <div
                    v-if="block.type === 'sap-logs'"
                    class="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3"
                  >
                    <p class="text-xs text-gray-400 italic">
                      Configura las filas del historial de auditoría técnica:
                    </p>
                    <div
                      v-for="(log, lIdx) in block.logs || []"
                      :key="lIdx"
                      class="space-y-2 p-3 bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800"
                    >
                      <div class="grid grid-cols-2 gap-2">
                        <UFormField label="Usuario Ejecutor">
                          <UInput
                            v-model="log.admin"
                            size="sm"
                          />
                        </UFormField>
                        <UFormField label="Marca de Tiempo">
                          <UInput
                            v-model="log.date"
                            size="sm"
                          />
                        </UFormField>
                      </div>
                      <UFormField label="Acción técnica realizada o incidente">
                        <UInput
                          v-model="log.action"
                          size="sm"
                        />
                      </UFormField>
                    </div>
                  </div>

                  <!-- [NUEVO] SUBFORMULARIO EDITABLE: VISOR DE CÓDIGO TÉCNICO (code-viewer) -->
                  <div
                    v-if="block.type === 'code-viewer'"
                    class="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3"
                  >
                    <UFormField label="Escribe tu código técnico o texto plano (ABAP / Parámetros):">
                      <UTextarea
                        v-model="block.code"
                        :rows="5"
                        class="font-mono text-xs w-full bg-gray-950 text-amber-400"
                      />
                    </UFormField>
                  </div>
                </div>
              </div>
            </UCard>
          </div>

          <!-- COLUMNA DERECHA: INSPECTOR JSON -->
          <div class="lg:col-span-5 space-y-4 h-auto lg:max-h-screen">
            <div class="flex items-center justify-between px-2">
              <span class="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                <UIcon
                  name="i-lucide-code"
                  class="text-emerald-500"
                />
                JSON Estructurado Saliente
              </span>
              <span class="text-xs font-mono px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500">Validado por Zod</span>
            </div>
            <div class="bg-gray-950 rounded-2xl border border-gray-800 p-4 font-mono text-xs overflow-auto text-emerald-400 h-96 lg:h-[65vh] shadow-inner shadow-black">
              <pre>{{ JSON.stringify(finalPayload, null, 2) }}</pre>
            </div>
            <p class="text-[11px] text-gray-400 text-center px-4">
              Este JSON se guardará íntegro en la columna <code class="text-primary-500 font-mono">content</code> de PostgreSQL.
            </p>
          </div>
        </div>
      </div>
    </div>
  </ClientOnly>
</template>
