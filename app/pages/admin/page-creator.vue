<!-- eslint-disable vue/html-closing-bracket-newline -->
<!-- eslint-disable @typescript-eslint/no-explicit-any -->
<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'

definePageMeta({
  middleware: ['authenticated'],
  layout: 'dashboard-layout'
})

const route = useRoute()
const router = useRouter()
const toast = useToast()
const isSaving = ref(false)
const apiErrors = ref<any>(null)
const mostrarDisenadorTabs = ref(false)

const pageId = computed(() => route.query.id as string || null)
const isEditing = computed(() => pageId.value !== null)

// Estado Único del Formulario con el Array de Bloques
const formState = reactive({
  slug: '',
  title: '',
  meta: {
    layout: 'dashboard-layout',
    middleware: ['authenticated'],
    obj_req: 'ADMIN',
    act_req: '01' },
  content: {
    blocks: [] as any[]
  }
})

// Funciones para añadir bloques con propiedades reactivas inicializadas
const addFormBlock = () => {
  formState.content.blocks.push({
    id: `block_${Date.now()}`,
    type: 'form-fields',
    title: 'Nuevo Formulario',
    description: 'Descripción del formulario',
    formId: 'dynamic-form',
    schemaType: 'profile',
    fields: [{ id: 'name', type: 'text', label: 'Nombre', required: true }]
  })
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

// NUEVO: Crea el bloque asegurando que 'tableName' y el array de columnas existan desde el segundo cero
const addDynamicTableBlock = () => {
  formState.content.blocks.push({
    id: `block_${Date.now()}`,
    type: 'dynamic-table',
    title: 'Nuevo Listado Dinámico',
    description: 'Listado con selección de columnas en tiempo real.',
    tableName: 'propiedades', // ◄— Valor por defecto reactivo obligatorio para Postgres
    availableColumns: [
      { id: 'id', label: 'ID Registro', visible: true } // ◄— Array inicializado obligatorio
    ]
  })
}

// CORRECCIÓN CLAVE: Acceso seguro mediante el índice del array reactivo de formState
const addColumnToTableBlock = (blockIndex: number) => {
  if (!formState.content.blocks[blockIndex].availableColumns) {
    formState.content.blocks[blockIndex].availableColumns = []
  }
  formState.content.blocks[blockIndex].availableColumns.push({
    id: `col_${Date.now()}`,
    label: 'Nueva Columna',
    visible: true
  })
}

const removeColumnFromTableBlock = (blockIndex: number, colIndex: number) => {
  formState.content.blocks[blockIndex].availableColumns.splice(colIndex, 1)
}

const removeBlock = (index: number) => {
  formState.content.blocks.splice(index, 1)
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
            if (block.type === 'dynamic-table') {
              if (block.tableName === undefined) block.tableName = 'propiedades'
              if (!block.availableColumns) block.availableColumns = [{ id: 'id', label: 'ID Registro', visible: true }]
            }
          })
        }
      }
    } catch (error) {
      toast.add({ title: 'Error', description: 'No se pudo cargar la interfaz.', color: 'error' })
    }
  }
})

const finalPayload = computed(() => formState)

// Dentro de la función handlePublishPage() en pages/admin/page-creator.vue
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
    obj_req: formState.meta?.obj_req || formState.meta?.objReq || 'PROPIEDADES',
    act_req: formState.meta?.act_req || formState.meta?.actReq || '01'
  }

  // 👑 3. SANEAMIENTO DE BLOQUES EN CALIENTE:
  // Recorremos los bloques y nos aseguramos de que el de tipo 'form-fields-tabs'
  // contenga las propiedades estructurales que Zod exige inspeccionar en la raíz
  const bloquesSaneados = (formState.content?.blocks || []).map((block: any) => {
    const clonBloque = { ...block }

    if (clonBloque.type === 'form-fields-tabs') {
      clonBloque.title = clonBloque.title || 'Formulario Modular'
      clonBloque.description = clonBloque.description || 'Estructura por pestañas'
      // Si Zod exige un array fields plano en la raíz, se lo entregamos inicializado
      if (!clonBloque.fields) {
        clonBloque.fields = []
      }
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
      icon: 'i-heroicons-check-circle'
    })

    // Si es creación, redirigimos al listado principal
    if (!isEditing.value) {
      router.push('/admin/pages-list')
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

// 1. Consumimos tu endpoint GET existente que devuelve todos los registros
const { data: todosLosCamposSap } = await useFetch<any[]>('/api/admin/sap-object-fields', {
  default: () => []
})

// 👑 2. UNIFICACIÓN MAESTRA EN EL FRONTEND:
// Usamos un Set para eliminar duplicados de la columna 'objectName' de forma ultra-rápida,
// y mapeamos el resultado hacia el formato de array de objetos { label, value } que exige Nuxt UI
const listaObjetosSapDropdown = computed<string[]>(() => {
  if (!todosLosCamposSap.value) return []

  // Capturamos todos los nombres de objeto tolerando mayúsculas y minúsculas de Postgres
  const todosLosNombres = todosLosCamposSap.value.map(c => c.objectName || c.object_name)

  // El Set elimina los duplicados de golpe de forma ultra-rápida en el cliente
  // Retornamos un array de strings limpio: ['ADMIN', 'USUARIO', 'PROPIEDADES']
  return [...new Set(todosLosNombres)]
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
    cards: [
      {
        label: 'Total',
        value: 0,
        icon: 'i-heroicons-chart-bar'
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


// ============================================================
// DISEÑADOR DE FORMULARIO POR PESTAÑAS
// ============================================================

const nuevaTab = reactive({
  label: '',
  icon: ''
})

const nuevoCampo = reactive({
  id: '',
  label: '',
  type: 'text'
})

const tabSeleccionadaId = ref('')

// Helper para localizar el bloque de pestañas dentro de la matriz content.blocks
function obtenerBloqueTabs() {
  if (!formState.content) formState.content = { blocks: [] }
  if (!formState.content.blocks) formState.content.blocks = []
  return formState.content.blocks.find((b: any) => b.type === 'form-fields-tabs')
}

// 👑 FUNCIÓN A: Crea la pestaña de tu captura y asegura la reactividad
function agregarPestaña() {
  if (!nuevaTab.label) return

  let formBlock = obtenerBloqueTabs()
  if (!formBlock) {
    formBlock = {
      id: 'bloque-formulario-1',
      type: 'form-fields-tabs',
      title: 'Formulario por Pestañas',       // ◄— Campo obligatorio exigido por Zod
      description: 'Estructura modular',      // ◄— Campo obligatorio exigido por Zod
      fields: [],                             // ◄— Array raíz obligatorio exigido por Zod
      tabs: []
    }
    formState.content.blocks.push(formBlock)
  }

  // Generamos un ID de texto limpio e inmutable para el bucle (ej: 'tab-general')
  const idLimpio = `tab-${nuevaTab.label.toLowerCase().trim().replace(/\s+/g, '-')}`

  formBlock.tabs.push({
    id: idLimpio,
    icon: nuevaTab.icon || 'i-lucide-folder',
    label: nuevaTab.label,
    fields: []
  })

  // Sincronizamos el selector con el ID que acaba de nacer
  tabSeleccionadaId.value = idLimpio
  nuevaTab.label = ''
  nuevaTab.icon = ''
}

// 👑 FUNCIÓN B: Inserta el campo dentro de la pestaña activa de forma simétrica
function agregarCampoAPestaña() {
  if (!nuevoCampo.id || !nuevoCampo.label) return

  const formBlock = obtenerBloqueTabs()
  if (!formBlock || !formBlock.tabs) return

  // Buscamos la pestaña exacta usando su ID de texto en vez del índice de posición
  const tabActiva = formBlock.tabs.find((t: any) => t.id === tabSeleccionadaId.value)

  if (!tabActiva) {
    alert('Por favor, selecciona una pestaña válida.')
    return
  }

  // Inyectamos el input con sus propiedades limpias
  tabActiva.fields.push({
    id: nuevoCampo.id.toLowerCase().trim().replace(/\s+/g, '_'),
    type: nuevoCampo.type,
    label: nuevoCampo.label
  })

  // Vaciamos los controles del campo para el siguiente
  nuevoCampo.id = ''
  nuevoCampo.label = ''
}
</script>

<!-- pages/admin/page-creator.vue - TEMPLATE CORREGIDO -->
<template>
  <ClientOnly>
    <div class="h-full w-full overflow-y-auto bg-gray-50 dark:bg-gray-950/20">
      <div class="p-6 max-w-7xl mx-auto space-y-6 pb-24">
        <!-- Encabezado del Creador -->
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-gray-200 dark:border-gray-800 pb-4 gap-4">
          <div>
            <h1 class="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <UIcon
                name="i-heroicons-cpu-chip"
                class="text-primary-500"
              />
              {{ isEditing ? 'Modificar Interfaz JSON-DB' : 'Programa Conversor: UI a JSON-DB' }}
            </h1>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Diseña interfaces de forma visual. El programa generará el JSON estructurado y lo persistirá en Postgres.
            </p>
          </div>
          <UButton
            color="primary"
            icon="i-heroicons-cloud-arrow-up"
            size="lg"
            :loading="isSaving"
            :label="isEditing ? 'Actualizar Cambios en BD' : 'Guardar Nueva Página en BD'"
            class="w-full sm:w-auto justify-center"
            @click="handlePublishPage"
          />
        </div>

        <!-- Alerta de Errores de Validación -->
        <UAlert
          v-if="apiErrors"
          icon="i-heroicons-exclamation-triangle"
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
                  <UIcon name="i-heroicons-link" /> Parámetros Obligatorios (Ruta y Metadatos)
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
                    value-attribute="value"
                    option-attribute="label"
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
                  description="Por defecto '01' (Crear) o '03' (Visualizar)"
                >
                  <UInput
                    v-model="formState.meta.act_req"
                    placeholder="Ejemplo: 01"
                    maxLength="2"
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
                      name="i-heroicons-rectangle-group"
                      class="text-xl text-gray-400"
                    />
                    <h3 class="font-semibold text-gray-900 dark:text-white">
                      Componentes de la Interfaz
                    </h3>
                  </div>
                  <div class="flex flex-wrap gap-2 items-center w-full">
                    <UButton
                      color="primary"
                      size="sm"
                      icon="i-heroicons-plus"
                      label="Formulario"
                      @click="addFormBlock"
                    />
                    <UButton
                      color="primary"
                      size="sm"
                      icon="i-heroicons-plus"
                      label="Gestión SAP"
                      @click="addSapBlock"
                    />
                    <UButton
                      color="primary"
                      size="sm"
                      icon="i-heroicons-plus"
                      label="Tabla Dinámica"
                      @click="addDynamicTableBlock"
                    />
                    <UButton
                      color="primary"
                      size="sm"
                      icon="i-heroicons-plus"
                      label="Métricas"
                      @click="addStatBlock"
                    />
                    <UButton
                      color="primary"
                      size="sm"
                      icon="i-heroicons-plus"
                      label="Auditoría"
                      @click="addLogsBlock"
                    />
                    <UButton
                      color="primary"
                      size="sm"
                      icon="i-heroicons-plus"
                      label="Visor Código"
                      @click="addCodeBlock"
                    />
                    <UButton
                      label="Form. por Pestañas"
                      color="primary"
                      size="sm"
                      icon="i-lucide-layers"
                      @click="mostrarDisenadorTabs = !mostrarDisenadorTabs"
                    />
                  </div>
                </div>
              </template>

              <div
                v-if="mostrarDisenadorTabs"
                class="space-y-6 border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-gray-50 dark:bg-gray-900/50 mb-6"
              >
                <h3 class="text-sm font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2">
                  <UIcon name="i-lucide-layers" class="text-primary-500" />
                  Diseñador de Formulario por Pestañas
                </h3>

                <!-- 1. Crear pestaña -->
                <div class="p-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg space-y-3">
                  <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                    1. Crear Pestaña Contenedora
                  </p>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <UInput
                      v-model="nuevaTab.label"
                      placeholder="Nombre de la pestaña (ej: Características)"
                      size="sm"
                    />

                    <UInput
                      v-model="nuevaTab.icon"
                      placeholder="Icono (ej: i-lucide-sliders)"
                      size="sm"
                    />
                  </div>

                  <UButton
                    label="Añadir Pestaña"
                    color="primary"
                    variant="soft"
                    block
                    size="sm"
                    icon="i-lucide-plus"
                    @click="agregarPestaña"
                  />
                </div>

                <div
                  v-if="obtenerBloqueTabs()?.tabs?.length"
                  class="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl space-y-4"
                >
                  <p class="text-xs font-medium text-gray-400 font-mono">2. Insertar Inputs en Pestaña Activa</p>

                  <UFormField label="Pestaña de Destino">
                    <!-- 👑 CAMBIO MAESTRO: Conectamos v-model al tabSeleccionadaId (String ID) -->
                    <USelect
                      v-model="tabSeleccionadaId"
                      placeholder="Selecciona una pestaña..."
                      class="w-full"
                      :items="obtenerBloqueTabs().tabs.map(t => ({ value: t.id, label: `${t.label} (${t.fields?.length || 0} campos)` }))"
                    />
                  </UFormField>

                  <!-- Inputs inferiores desbloqueados e inmunes a nulos -->
                  <div class="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">

                    <UFormField label="ID en BD (ej: calle)">
                      <UInput v-model="nuevoCampo.id" placeholder="ID (ej: calle)" size="sm" />
                    </UFormField>

                    <UFormField label="Etiqueta visual">
                      <UInput v-model="nuevoCampo.label" placeholder="Etiqueta" size="sm" />
                    </UFormField>

                    <UFormField label="Tipo de Control">
                      <!-- Usamos el USelect oficial para evitar que el navegador lo dibuje opaco -->
                      <USelect
                        v-model="nuevoCampo.type"
                        :items="[
                          { value: 'text', label: 'Texto' },
                          { value: 'number', label: 'Número' },
                          { value: 'checkbox', label: 'Booleano' }
                        ]"
                        size="sm"
                        class="w-full"
                      />
                    </UFormField>
                  </div>

                  <UButton
                    label="Inyectar Campo a Pestaña"
                    color="success"
                    variant="subtle"
                    block
                    size="sm"
                    icon="i-lucide-arrow-right"
                    @click="agregarCampoAPestaña"
                  />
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
                v-for="(block, bIndex) in formState.content.blocks"
                :key="block.id"
                class="space-y-4 mb-4 border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-gray-50/50 dark:bg-gray-900/30"
              >
                <div class="flex justify-between items-center border-b border-gray-100 dark:border-gray-800 pb-2">
                  <span class="text-sm font-bold flex items-center gap-2 text-gray-700 dark:text-gray-300">
                    <!-- Mapeo dinámico de iconos según el tipo de bloque real -->
                    <UIcon
                      :name="
                        block.type === 'form-fields' ? 'i-heroicons-pencil-square' :
                        block.type === 'sap-tabs' ? 'i-heroicons-table-cells' :
                        block.type === 'stat-cards' ? 'i-heroicons-chart-bar' :
                        block.type === 'sap-logs' ? 'i-heroicons-clock' :
                        block.type === 'code-viewer' ? 'i-heroicons-code-bracket' :
                        'i-heroicons-circle-stack'
                      "
                    />
                    <!-- Mapeo dinámico del título del bloque real -->
                    Bloque #{{ bIndex + 1 }}: {{
                      block.type === 'form-fields' ? 'Formulario' :
                      block.type === 'sap-tabs' ? 'Gestión SAP' :
                      block.type === 'stat-cards' ? 'Métricas / KPIs' :
                      block.type === 'sap-logs' ? 'Historial de Auditoría' :
                      block.type === 'code-viewer' ? 'Visor de Código' : 'Tabla Dinámica Universal'
                    }}
                  </span>
                  <UButton icon="i-heroicons-trash" color="error" variant="ghost" size="xs" label="Quitar" @click="removeBlock(bIndex)" />
                </div>

                <div class="space-y-3 pt-2">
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

                  <!-- CONFIGURACIÓN ESPECÍFICA: TABLA DINÁMICA -->
                  <div
                    v-if="block.type === 'dynamic-table'"
                    class="space-y-4 border-t border-gray-100 dark:border-gray-800 pt-3"
                  >
                    <UFormField
                      label="Nombre de la Tabla en PostgreSQL"
                      required
                    >
                      <UInput
                        v-model="block.tableName"
                        placeholder="ej: propiedades"
                        icon="i-heroicons-circle-stack"
                        class="w-full"
                      />
                    </UFormField>
                    <div class="space-y-2">
                      <div class="flex justify-between items-center">
                        <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Definir Columnas de la Tabla:</span>
                        <UButton
                          icon="i-heroicons-plus"
                          size="xs"
                          variant="subtle"
                          label="Añadir Columna"
                          @click="addColumnToTableBlock(bIndex)"
                        />
                      </div>

                      <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
                        <div
                          v-for="(col, cIdx) in block.availableColumns || []"
                          :key="cIdx"
                          class="flex gap-2 items-center bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800"
                        >
                          <UInput
                            v-model="col.id"
                            placeholder="ID campo en BD (ej: email)"
                            size="sm"
                            class="w-1/3"
                          />
                          <UInput
                            v-model="col.label"
                            placeholder="Título cabecera (ej: Correo)"
                            size="sm"
                            class="w-2/3"
                          />
                          <UCheckbox
                            v-model="col.visible"
                            label="Visible"
                          />
                          <UButton
                            icon="i-heroicons-x-mark"
                            color="error"
                            variant="ghost"
                            size="xs"
                            @click="removeColumnFromTableBlock(bIndex, cIdx)"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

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

                  <!-- CONFIGURACIÓN ESPECÍFICA: FORMULARIO (CORREGIDA Y COMPLETA) -->
                  <div v-if="block.type === 'form-fields'" class="space-y-4 border-t border-gray-100 dark:border-gray-800 pt-3">
                    <!-- Fila 1: Parámetros técnicos del formulario -->
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <UFormField label="ID Formulario Vue">
                        <UInput v-model="block.formId" class="w-full" />
                      </UFormField>
                      <UFormField label="Validación (Zod)">
                        <UInput v-model="block.schemaType" class="w-full" />
                      </UFormField>
                      <UFormField label="Ruta de Almacenamiento (API)">
                        <UInput v-model="block.apiPut" placeholder="ej: /api/db/save-form?table=propiedades" class="w-full" />
                      </UFormField>
                    </div>

                    <!-- Fila 2: Gestor dinámico para añadir/quitar campos del formulario -->
                    <div class="space-y-2 pt-2">
                      <div class="flex justify-between items-center">
                        <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">Campos del Formulario:</span>
                        <!-- Botón restaurado para añadir nuevos inputs a este formulario específico -->
                        <UButton
                          icon="i-heroicons-plus"
                          size="xs"
                          variant="subtle"
                          label="Añadir Campo"
                          @click="() => {
                            if (!block.fields) block.fields = []
                            block.fields.push({ id: `campo_${Date.now()}`, type: 'text', label: 'Nuevo Campo', required: false })
                          }"
                        />
                      </div>

                      <!-- Bucle para renderizar cada campo añadido -->
                      <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
                        <div
                          v-for="(field, fIdx) in block.fields || []"
                          :key="fIdx"
                          class="flex flex-col sm:flex-row gap-2 items-center bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800"
                        >
                          <!-- ID Técnico en la Base de Datos (ej: calle, numero) -->
                          <UInput v-model="field.id" placeholder="ID campo (ej: precio)" size="sm" class="w-full sm:w-1/3" />

                          <!-- Etiqueta visual para el usuario final -->
                          <UInput v-model="field.label" placeholder="Etiqueta (ej: Precio Venta)" size="sm" class="w-full sm:w-1/3" />

                          <!-- Tipo de Input (text, email, number, textarea...) -->
                          <USelectMenu
                            v-model="field.type"
                            :items="['text', 'number', 'email', 'textarea']"
                            size="sm"
                            class="w-full sm:w-1/4"
                          />

                          <!-- Checkbox de Obligatorio -->
                          <UCheckbox v-model="field.required" label="Req." class="mx-1" />

                          <!-- Botón para quitar este campo específico -->
                          <UButton
                            icon="i-heroicons-x-mark"
                            color="error"
                            variant="ghost"
                            size="xs"
                            @click="block.fields.splice(fIdx, 1)"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- [NUEVO] SUBFORMULARIO EDITABLE: PANEL DE INDICADORES (stat-cards) -->
                  <div v-if="block.type === 'stat-cards'" class="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3">
                    <p class="text-xs text-gray-400 italic">Modifica los valores del panel de indicadores (KPIs):</p>
                    <div v-for="(stat, sIdx) in block.stats || []" :key="sIdx" class="flex flex-col sm:flex-row gap-2 bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800">
                      <UInput v-model="stat.label" placeholder="Nombre Métrica" size="sm" class="w-full sm:w-1/3" />
                      <UInput v-model="stat.value" placeholder="Valor numérico" size="sm" class="w-full sm:w-1/3" />
                      <UInput v-model="stat.change" placeholder="Tendencia (ej: +4%)" size="sm" class="w-full sm:w-1/3" />
                    </div>
                  </div>

                  <!-- [NUEVO] SUBFORMULARIO EDITABLE: TIMELINE DE AUDITORÍA (sap-logs) -->
                  <div v-if="block.type === 'sap-logs'" class="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3">
                    <p class="text-xs text-gray-400 italic">Configura las filas del historial de auditoría técnica:</p>
                    <div v-for="(log, lIdx) in block.logs || []" :key="lIdx" class="space-y-2 p-3 bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800">
                      <div class="grid grid-cols-2 gap-2">
                        <UFormField label="Usuario Ejecutor"><UInput v-model="log.admin" size="sm" /></UFormField>
                        <UFormField label="Marca de Tiempo"><UInput v-model="log.date" size="sm" /></UFormField>
                      </div>
                      <UFormField label="Acción técnica realizada o incidente"><UInput v-model="log.action" size="sm" /></UFormField>
                    </div>
                  </div>

                  <!-- [NUEVO] SUBFORMULARIO EDITABLE: VISOR DE CÓDIGO TÉCNICO (code-viewer) -->
                  <div v-if="block.type === 'code-viewer'" class="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3">
                    <UFormField label="Escribe tu código técnico o texto plano (ABAP / Parámetros):">
                      <UTextarea v-model="block.code" :rows="5" class="font-mono text-xs w-full bg-gray-950 text-amber-400" />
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
                  name="i-heroicons-code-bracket"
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
