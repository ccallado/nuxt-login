<!-- eslint-disable @stylistic/no-multi-spaces -->
<!-- eslint-disable @typescript-eslint/no-explicit-any -->
<!-- app/pages/[...slug].vue - SCRIPT SETUP COMPILADO AL 100% -->
<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
// import { profileSchema } from '#shared/zod/profile.schema'
import { reactive, computed, watch, ref } from 'vue'
// import UserSelect from '~/components/UserSelect.vue'

const route = useRoute()
const toast = useToast()
const { fetch: refreshSession, user } = useUserSession()

// 1. Capturar el slug de la URL limpiando barras diagonales al inicio o al final
const slugString = computed(() => {
  if (!route.params.slug) return 'sap-management'
  const raw = Array.isArray(route.params.slug) ? route.params.slug.join('/') : route.params.slug
  return raw.replace(/^\/+|\/+$/g, '')
})

// console.log('🔍 Motor Dinámico - Buscando en Postgres el slug:', slugString.value)

// 2. Traer el JSON estructurado desde tu API conectada a Drizzle y PostgreSQL
// useRequestFetch reenvía las cookies de sesión cuando la página se renderiza en el servidor.
const requestFetch = useRequestFetch()
const { data: pageData, error } = await useAsyncData(
  `page-${slugString.value}`,
  () =>
    requestFetch<any>(`/api/pages/${slugString.value}`, {
      headers: { Accept: 'application/json' }
    })
)

// Cuando cambian solo los query params (mismo slug), Nuxt no reinicia el componente.
// Re-aplicamos los parámetros de la URL al formulario sin volver a descargar la definición de página.
watch(
  () => route.query,
  async () => {
    await aplicarQueryParamsAFormulario()
  },
  { deep: true }
)

// 4. REGISTRO DEL MIDDLEWARE Y CONFIGURACIÓN BASE
definePageMeta({
  middleware: ['authenticated'] // ◄— Llama de forma síncrona a tu validador global
})

// 3. Estados Reactivos Críticos (¡Declarados una única vez sin duplicados!)
// Estado de cada formulario (clave: block.id). Antes había uno compartido y cargar un registro rellenaba todos.
const formStates = reactive<Record<string, Record<string, any>>>({})
// Clave primaria del registro cargado en cada formulario. Se guarda el valor original:
// si se edita ese campo, se sigue modificando o borrando el registro elegido.
const loadedKeyByBlock = reactive<Record<string, string | number | undefined>>({})
// Clave primaria de cada tabla (la devuelve /api/db/query): id, id_cliente, id_contrato…
const tablePks = reactive<Record<string, string | null>>({})
const dataRows = reactive<Record<string, any[]>>({})
const selectedColumnsMap = reactive<Record<string, string[]>>({})
const tableUserFields = reactive<Record<string, string[]>>({})
const listaUsuariosDB = ref<{ id: number, email: string }[]>([])

// Modo de cada formulario (clave: block.id): 'create' al pulsar Crear, 'update' al pulsar Modificar.
type FormMode = 'create' | 'update'
const editModeByBlock = reactive<Record<string, FormMode | undefined>>({})

// Botones según las actividades (ACTVT) del usuario en el objeto de la página (obj_req):
// 01 crear, 02 modificar, 04 borrar, '*' todos. Con solo 03 el formulario es de consulta.
// El servidor aplica la misma regla al guardar o borrar.
const formPerms = computed(() => getFormPermissions(user.value?.authorizations, pageData.value?.meta))

function isEditMode(block: any) {
  return Boolean(editModeByBlock[block.id])
}

function salirDeEdicion(block?: any) {
  if (block) {
    editModeByBlock[block.id] = undefined
    return
  }
  Object.keys(editModeByBlock).forEach((key) => {
    editModeByBlock[key] = undefined
  })
}

// Tabla en la que escribe un formulario: la de su apiPut (?table=) o su tableName.
function formTable(block: any): string {
  const fromApi = typeof block.apiPut === 'string'
    ? new URLSearchParams(block.apiPut.split('?')[1] || '').get('table')
    : null
  return fromApi || block.tableName || ''
}

function stateFor(block: any): Record<string, any> {
  if (!formStates[block.id]) formStates[block.id] = {}
  return formStates[block.id]!
}

// Todos los formularios de la página (raíz y dentro de pestañas).
function formulariosDePagina(): any[] {
  const forms: any[] = []
  for (const block of pageData.value?.content?.blocks || []) {
    if (block.type === 'form-fields') forms.push(block)
    if (block.type === 'form-fields-tabs' && Array.isArray(block.tabs)) {
      for (const tab of block.tabs) {
        for (const nested of Array.isArray(tab.blocks) ? tab.blocks : []) {
          if (nested.type === 'form-fields') forms.push(nested)
        }
      }
    }
  }
  return forms
}

function limpiarFormulario(block: any) {
  const state = stateFor(block)
  Object.keys(state).forEach((key) => {
    state[key] = null
  })
  loadedKeyByBlock[block.id] = undefined
}

function hayRegistroSeleccionado(block: any) {
  const key = loadedKeyByBlock[block.id]
  return key !== undefined && key !== null && key !== ''
}

// Guarda la clave primaria de una tabla a partir de la respuesta de /api/db/query.
function registrarPk(table: string, res: { primaryKey?: string | null } | null | undefined) {
  if (table && res && 'primaryKey' in res) tablePks[table] = res.primaryKey ?? null
}

// Pide solo la clave primaria (?meta=1) de la tabla de un formulario si aún no se conoce.
async function asegurarPk(table: string) {
  if (!table || table in tablePks) return
  try {
    const res = await requestFetch<{ primaryKey: string | null }>(`/api/db/query?table=${encodeURIComponent(table)}&meta=1`)
    registrarPk(table, res)
  } catch {
    tablePks[table] = null
  }
}

// Vuelca una fila en un formulario y recuerda la clave primaria del registro.
function cargarFilaEnFormulario(block: any, row: any) {
  limpiarFormulario(block)
  const state = stateFor(block)

  // Columnas normales (id, calle, numero…)
  Object.keys(row).forEach((key) => {
    if (key !== 'datos_dinamicos' && key !== 'datosDinamicos') state[key] = row[key]
  })

  // Campos dinámicos guardados en el JSONB
  const sacoJsonb = row.datos_dinamicos || row.datosDinamicos
  if (sacoJsonb) {
    try {
      const camposExtra = typeof sacoJsonb === 'string' ? JSON.parse(sacoJsonb) : sacoJsonb
      if (camposExtra && typeof camposExtra === 'object') {
        Object.keys(camposExtra).forEach((key) => {
          state[key] = camposExtra[key]
        })
      }
    } catch (err) {
      console.warn('No se pudo parsear datos_dinamicos de la fila:', err)
    }
  }

  const pk = tablePks[formTable(block)]
  loadedKeyByBlock[block.id] = pk ? row[pk] ?? undefined : undefined
}

// URL de guardado del formulario: su apiPut (/api/db/save-form?table=...) o la tabla del bloque.
function urlFormulario(block: any) {
  return block.apiPut || `/api/db/save-form?table=${encodeURIComponent(block.tableName || 'propiedades')}`
}

function crearNuevoRegistro(block: any) {
  limpiarFormulario(block)
  salirDeEdicion()
  editModeByBlock[block.id] = 'create'
}

function modificarRegistro(block: any) {
  if (!hayRegistroSeleccionado(block)) {
    toast.add({ title: 'Selecciona un registro', description: 'Elige una fila de la tabla para modificarla.', color: 'warning' })
    return
  }
  salirDeEdicion()
  editModeByBlock[block.id] = 'update'
}

async function borrarRegistro(block: any) {
  if (!hayRegistroSeleccionado(block)) {
    toast.add({ title: 'Selecciona un registro', description: 'Elige una fila de la tabla para borrarla.', color: 'warning' })
    return
  }
  if (!window.confirm('¿Seguro que quieres borrar este registro?')) return

  try {
    await requestFetch(urlFormulario(block), {
      method: 'DELETE',
      body: { id: loadedKeyByBlock[block.id] }
    })
    toast.add({ title: 'Eliminado', description: 'Registro eliminado con éxito.', color: 'success' })
    limpiarFormulario(block)
    salirDeEdicion()
    await refrescarTablas()
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode
    toast.add({
      title: 'Error',
      description: status === 403 ? 'No tienes permiso para borrar registros.' : 'No se pudo eliminar el registro.',
      color: 'error'
    })
  }
}

function isUserReferenceField(fieldId: string, tableName?: string) {
  const fieldName = fieldId.toLowerCase()
  const knownUserFields = ['propietarioid', 'creadaporid', 'modificadoporid']

  return knownUserFields.includes(fieldName)
    || Boolean(tableName && tableUserFields[tableName]?.includes(fieldId))
}

function getFilteredRows(block: any) {
  const rows = dataRows[block.id] || []
  if (!block?.filterByQueryParam) return rows

  const paramName = String(block.queryParamSource || block.queryParamField || '').trim()
  const fieldName = String(block.queryParamField || paramName).trim()
  if (!paramName || !fieldName) return rows

  const rawParam = route.query[paramName]
  const paramValue = Array.isArray(rawParam) ? rawParam[0] : rawParam
  if (paramValue === undefined || paramValue === null || paramValue === '') return rows

  const expected = String(paramValue)
  return rows.filter((row: any) => {
    const directVal = row?.[fieldName]
    const camelVal = row?.datosDinamicos && typeof row.datosDinamicos === 'object'
      ? row.datosDinamicos[fieldName]
      : undefined
    const snakeVal = row?.datos_dinamicos && typeof row.datos_dinamicos === 'object'
      ? row.datos_dinamicos[fieldName]
      : undefined
    const actual = directVal ?? camelVal ?? snakeVal
    return actual !== undefined && actual !== null && String(actual) === expected
  })
}

// 4. Ciclo de vida Watch: Inicializa y descarga los datos de base de datos
watch(pageData, async (newPage) => {
  if (!newPage?.content?.blocks) return

  // 1. DESCARGA INICIAL DE USUARIOS: Si la lista global está vacía, traemos los correos de Postgres
  if (listaUsuariosDB.value.length === 0) {
    // El servidor solo devuelve los usuarios que este usuario puede ver (todos si es administrador).
    try {
      const usersRes = await requestFetch<{ id: number, email: string }[]>('/api/db/users-list')
      if (Array.isArray(usersRes)) {
        listaUsuariosDB.value = usersRes
      }
    } catch {
      // Sin lista, las columnas de usuario muestran el id en lugar del email.
      console.warn('No se pudo descargar la lista de usuarios.')
    }
  }

  // Función auxiliar: procesa un único bloque (raíz o anidado dentro de una pestaña)
  // aplicando la misma lógica de inicialización de formularios y descarga de tablas físicas.
  async function procesarBloque(block: any) {
    // A. Inicializar v-models de formularios dinámicos
    if (block.type === 'form-fields' && block.fields) {
      const state = stateFor(block)
      for (const field of block.fields) {
        if (state[field.id] === undefined) {
          state[field.id] = field.type === 'checkbox' ? false : null
        }
      }
      // Clave primaria de su tabla, para saber qué registro modifica o borra
      await asegurarPk(formTable(block))
    }

    // B. Descargar las filas de la tabla física en PostgreSQL
    if (block.type === 'dynamic-table' && block.tableName && !dataRows[block.id]) {
      try {
        dataRows[block.id] = []
        const res = await requestFetch<{ rows: any[], foreignKeys: Record<string, unknown>, primaryKey?: string | null }>(`/api/db/query?table=${encodeURIComponent(block.tableName)}`)
        if (res) {
          registrarPk(block.tableName, res)
          dataRows[block.id] = res.rows
          tableUserFields[block.tableName] = Object.entries(res.foreignKeys || {})
            .filter(([, foreignKey]) => (
              typeof foreignKey === 'object'
              && foreignKey !== null
              && 'table' in foreignKey
              && foreignKey.table === 'users'
            ))
            .map(([fieldName]) => fieldName)
        }
      } catch {
        console.warn(`No se pudo leer la tabla física '${block.tableName}'.`)
      }
    }

    // C. Inicializar el mapa reactivo únicamente con strings planos de IDs visibles
    if (block.type === 'dynamic-table' && block.availableColumns) {
      if (!selectedColumnsMap[block.id]) {
        selectedColumnsMap[block.id] = block.availableColumns
          .filter((c: any) => c.visible !== false)
          .map((c: any) => String(c.id))
      }
    }
  }

  // 2. Iteración y configuración de cada bloque inyectado
  for (const block of newPage.content.blocks) {
    await procesarBloque(block)

    // A2/B2/C2. Formularios por pestañas (form-fields-tabs): también hay que inicializar
    // los campos y descargar las tablas físicas de los bloques ANIDADOS dentro de cada pestaña
    if (block.type === 'form-fields-tabs' && Array.isArray(block.tabs)) {
      for (const tab of block.tabs) {
        if (Array.isArray(tab.blocks)) {
          for (const nestedBlock of tab.blocks) {
            await procesarBloque(nestedBlock)
          }
        }
      }
    }
  }

  // 3. APLICAR PARÁMETROS DE URL A LOS CAMPOS DEL FORMULARIO
  // Si la página llega con ?id_cliente=CLI-002, rellenamos automáticamente el campo id_cliente
  await aplicarQueryParamsAFormulario()
}, { immediate: true })

// Función para rellenar campos del formulario con valores de los query params de la URL
// Si llega ?id_cliente=CLI-002, busca el registro en la tabla configurada y rellena todos los campos
async function aplicarQueryParamsAFormulario() {
  const params = route.query
  if (!params || typeof params !== 'object') return

  // Filas ya descargadas por las tablas dinámicas de la página, por nombre de tabla
  const dynamicTablesByName = new Map<string, any[]>()
  for (const block of pageData.value?.content?.blocks || []) {
    const candidates = block.type === 'form-fields-tabs' && Array.isArray(block.tabs)
      ? block.tabs.flatMap((tab: any) => Array.isArray(tab.blocks) ? tab.blocks : [])
      : [block]
    for (const candidate of candidates) {
      if (candidate.type === 'dynamic-table' && candidate.tableName && Array.isArray(dataRows[candidate.id])) {
        dynamicTablesByName.set(candidate.tableName, dataRows[candidate.id]!)
      }
    }
  }

  // Para cada formulario, si un query param coincide con uno de sus campos, carga ese registro
  for (const block of formulariosDePagina()) {
    const tableName = formTable(block)
    if (!tableName || !Array.isArray(block.fields)) continue

    let paramFieldId: string | null = null
    let paramValue: string | null = null
    for (const field of block.fields) {
      const rawValue = params[field.id]
      const v = Array.isArray(rawValue) ? rawValue[0] : rawValue
      if (v !== undefined && v !== null && v !== '') {
        paramFieldId = field.id
        paramValue = String(v)
        break
      }
    }
    if (!paramFieldId || !paramValue) continue

    let rows = dynamicTablesByName.get(tableName)
    if (!rows) {
      try {
        const res = await requestFetch<{ rows: any[], primaryKey?: string | null }>(`/api/db/query?table=${encodeURIComponent(tableName)}`)
        registrarPk(tableName, res)
        rows = res?.rows || []
        dynamicTablesByName.set(tableName, rows)
      } catch (err) {
        console.warn(`No se pudo leer la tabla '${tableName}' para aplicar query params:`, err)
        continue
      }
    }

    const filaEncontrada = rows.find((row: any) => String(row[paramFieldId]) === paramValue)
    if (filaEncontrada) cargarFilaEnFormulario(block, filaEncontrada)
  }
}

// 5. Lógica fija complementaria para las pestañas SAP
const rolesConConteo = ref([{ name: 'SAP_ALL', objects_count: 142 }, { name: 'SAP_NEW', objects_count: 12 }])
const columns = [{ id: 'name', label: 'Nombre' }, { id: 'objects_count', label: 'Objetos' }, { id: 'actions', label: 'Acciones' }]
// const userData = ref({ users: [{ id: 1, email: 'admin@empresa.com', roles: ['SAP_ALL'] }] })
// const rolesItems = ref(['SAP_ALL', 'SAP_NEW', 'SAP_FI_USER'])
// const isSavingAssignment = ref(false)
// const assignmentState = reactive({ selectedUser: null as any, selectedRoles: [] as string[] })

// const selectUserForEdit = (user: any) => {
//   assignmentState.selectedUser = user
//   assignmentState.selectedRoles = [...user.roles]
// }

// const saveUserRoles = async () => {
//   isSavingAssignment.value = true
//   await new Promise(resolve => setTimeout(resolve, 800))
//   if (assignmentState.selectedUser) assignmentState.selectedUser.roles = [...assignmentState.selectedRoles]
//   isSavingAssignment.value = false
//   assignmentState.selectedUser = null
// }

// 7. Actualización directa de strings planos del Select Menu
const updateColumnVisibility = (blockId: string, selectedIds: string[]) => {
  selectedColumnsMap[blockId] = selectedIds
}

// 8. Envío de formularios dinámicos
// En el <script setup> de app/pages/[...slug].vue - ACTUALIZAR EL ONSUBMIT

// Vuelve a leer las tablas dinámicas de la página (raíz y pestañas) tras guardar o borrar.
async function refrescarTablas() {
  async function refrescarTablaDinamica(block: any) {
    if (block.type === 'dynamic-table' && block.tableName) {
      const res = await requestFetch<any>(`/api/db/query?table=${encodeURIComponent(block.tableName)}`)
      if (res) {
        registrarPk(block.tableName, res)
        dataRows[block.id] = res.rows || []

        // Re-inyectamos el mapa de IDs seleccionados para disparar
        // el repintado inmediato de las celdas en el motor de Vue 3
        const currentSelected = selectedColumnsMap[block.id] || []
        selectedColumnsMap[block.id] = []
        nextTick(() => {
          selectedColumnsMap[block.id] = currentSelected
        })
      }
    }
  }

  for (const block of pageData.value?.content?.blocks || []) {
    await refrescarTablaDinamica(block)

    if (block.type === 'form-fields-tabs' && Array.isArray(block.tabs)) {
      for (const tab of block.tabs) {
        for (const nestedBlock of Array.isArray(tab.blocks) ? tab.blocks : []) {
          await refrescarTablaDinamica(nestedBlock)
        }
      }
    }
  }
}

async function onSubmit(_event: FormSubmitEvent<any>, block: any) {
  const modo = editModeByBlock[block.id]
  if (!modo) return

  // Clonamos el payload para no romper el diseño visual de la pantalla
  const payloadParaPostgres = { ...stateFor(block) }

  // Recorremos los campos y si encontramos un objeto de usuario, extraemos solo su número ID
  Object.keys(payloadParaPostgres).forEach((key) => {
    const value = payloadParaPostgres[key]
    if (value && typeof value === 'object' && 'id' in value) {
      payloadParaPostgres[key] = Number(value.id)
    }
  })

  const esEdicion = modo === 'update'
  if (esEdicion && !hayRegistroSeleccionado(block)) {
    toast.add({ title: 'Selecciona un registro', description: 'No hay ningún registro cargado para modificar.', color: 'warning' })
    return
  }

  const baseUrl = urlFormulario(block)
  const separator = baseUrl.includes('?') ? '&' : '?'
  const urlFinal = esEdicion
    ? `${baseUrl}${separator}id=${encodeURIComponent(String(loadedKeyByBlock[block.id]))}`
    : baseUrl

  try {
    await requestFetch(urlFinal, {
      method: esEdicion ? 'PUT' : 'POST',
      body: payloadParaPostgres
    })

    toast.add({
      title: 'Éxito',
      description: esEdicion ? 'Registro modificado con éxito.' : 'Registro creado con éxito.',
      color: 'success'
    })

    limpiarFormulario(block)
    salirDeEdicion()
    await refrescarTablas()
    await refreshSession()
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode
    toast.add({
      title: 'Error',
      description: status === 403 ? 'No tienes permiso para esta acción.' : 'No se pudieron guardar los cambios.',
      color: 'error'
    })
  }
}

function handleRowSelect(block: any, row: any) {
  if (!row) return

  const action = block?.onRowClickAction || 'fill-form'
  const targetPage = String(block?.targetPage || '').replace(/^\/+/, '')
  const targetParam = String(block?.targetParam || 'id').trim() || 'id'

  if (action === 'open-page' && targetPage) {
    const idValue = row[targetParam]
      ?? row.id_cliente
      ?? row.id_contrato
      ?? row.id_mov
      ?? row.id
      ?? ''
    navigateTo(`/${targetPage}?${encodeURIComponent(targetParam)}=${encodeURIComponent(String(idValue))}`)
    return
  }

  cargarRegistroEnFormulario(block, row)
}

// Al elegir una fila de una tabla dinámica, se carga en los formularios que escriben en esa misma tabla.
// Si ninguno escribe en ella, se carga en todos (para rellenar formularios relacionados por sus campos).
function cargarRegistroEnFormulario(tableBlock: any, row: any) {
  if (!row) return

  const forms = formulariosDePagina()
  const sameTable = forms.filter(form => formTable(form) === tableBlock?.tableName)

  // El registro elegido se ve en modo consulta
  salirDeEdicion()
  for (const form of sameTable.length > 0 ? sameTable : forms) {
    cargarFilaEnFormulario(form, row)
  }

  // Scroll suave hacia arriba para que el usuario vea el formulario relleno
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <NuxtLayout name="dashboard-layout">
    <UDashboardPanel
      grow
      class="flex flex-col min-w-0 w-full bg-transparent h-full overflow-y-auto"
    >
      <UDashboardNavbar>
        <template #left>
          <UDashboardSidebarCollapse />
          <AppBreadcrumb :current-label="pageData?.title || 'Panel Dinámico'" />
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
      <!-- 1. Estado de Error si Drizzle o Nitro fallan -->
      <div
        v-if="error"
        class="p-12 text-center max-w-md mx-auto space-y-4"
      >
        <UIcon
          name="i-lucide-circle-alert"
          class="w-12 h-12 text-red-500 mx-auto"
        />
        <h2 class="text-lg font-bold text-gray-900 dark:text-white">
          Error de Carga
        </h2>
        <p class="text-sm text-gray-500">
          {{ error?.message || 'La ruta especificada no existe en PostgreSQL.' }}
        </p>
        <UButton
          to="/admin/paginas/pages-list"
          color="neutral"
          variant="subtle"
          label="Volver al Listado"
        />
      </div>

      <!-- 2. Estado si la página no tiene bloques inyectados -->
      <div
        v-else-if="pageData && (!pageData.content?.blocks || pageData.content.blocks.length === 0)"
        class="p-12 text-center max-w-md mx-auto space-y-2"
      >
        <UIcon
          name="i-lucide-layers-3"
          class="w-12 h-12 text-gray-400 mx-auto opacity-50"
        />
        <h2 class="text-sm font-semibold text-gray-700 dark:text-gray-300">
          Página estructuralmente vacía
        </h2>
        <p class="text-xs text-gray-500">
          Esta interfaz existe en Postgres pero no contiene bloques inyectados.
        </p>
      </div>

      <!-- 3. RENDERIZADO PRINCIPAL DE BLOQUES -->
      <div
        v-else-if="pageData"
        class="p-6 space-y-8"
      >
        <ClientOnly>
          <div
            v-for="(block, blockIndex) in pageData.content?.blocks || []"
            :key="`${block.id || 'block'}-${blockIndex}`"
            class="space-y-6"
          >
            <!-- COMPONENTE 1: FORMULARIO DINÁMICO (form-fields) -->
            <UForm
              v-if="block.type === 'form-fields'"
              :id="block.formId"
              :schema="null"
              :state="stateFor(block)"
              @submit="(e) => onSubmit(e, block)"
            >
              <UPageCard
                :title="block.title"
                :description="block.description"
                variant="naked"
                orientation="horizontal"
                class="mb-4"
              >
                <div class="flex items-center gap-2 w-full lg:ms-auto justify-end">
                  <!-- ACTVT 01 (o '*'): Crear -->
                  <UButton
                    v-if="formPerms.create && !isEditMode(block)"
                    label="Crear"
                    color="primary"
                    icon="i-lucide-plus"
                    class="w-fit"
                    @click="crearNuevoRegistro(block)"
                  />
                  <!-- ACTVT 02 (o '*'): Modificar el registro seleccionado -->
                  <UButton
                    v-if="formPerms.update && !isEditMode(block)"
                    label="Modificar"
                    color="primary"
                    variant="outline"
                    icon="i-lucide-pencil"
                    class="w-fit"
                    :disabled="!hayRegistroSeleccionado(block)"
                    @click="modificarRegistro(block)"
                  />
                  <!-- ACTVT 04 (o '*'): Borrar el registro seleccionado -->
                  <UButton
                    v-if="formPerms.delete && !isEditMode(block)"
                    label="Borrar"
                    color="error"
                    variant="outline"
                    icon="i-lucide-trash"
                    class="w-fit"
                    :disabled="!hayRegistroSeleccionado(block)"
                    @click="borrarRegistro(block)"
                  />
                  <!-- 👑 Botón Grabar cambios (solo en modo edición) -->
                  <UButton
                    v-if="isEditMode(block)"
                    label="Grabar cambios"
                    color="primary"
                    type="submit"
                    icon="i-lucide-save"
                    class="w-fit"
                  />
                  <!-- 👑 Botón Cancelar (solo en modo edición) -->
                  <UButton
                    v-if="isEditMode(block)"
                    label="Cancelar"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-x"
                    class="w-fit"
                    @click="salirDeEdicion(block)"
                  />
                </div>
              </UPageCard>

              <!-- SECCIÓN DE CAMPOS DEL FORMULARIO CON DISEÑO EN CUADRÍCULA COMPACTA -->
              <UPageCard
                variant="subtle"
                class="p-6"
              >
                <!-- ◄— CAMBIO CLAVE: Creamos una malla (Grid) de 1 columna en móvil, 2 en tablets y 3 en monitores grandes -->
                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
                  <div
                    v-for="field in block.fields || []"
                    :key="field.id"
                    :class="field.type === 'textarea' ? 'md:col-span-2 lg:col-span-3' : ''"
                  >
                    <!-- Eliminamos el USeparator horizontal que rompía el flujo visual -->
                    <!-- El contenedor UFormField ahora organiza de forma vertical la etiqueta y su caja de texto -->
                    <UFormField
                      :name="field.id"
                      :label="field.label"
                      :required="field.required"
                      class="flex flex-col gap-1.5 w-full"
                    >
                      <!-- CONDICIÓN 1: Textarea común -->
                      <UTextarea
                        v-if="field.type === 'textarea'"
                        v-model="stateFor(block)[field.id]"
                        :rows="3"
                        class="w-full"
                        :disabled="!isEditMode(block)"
                      />

                      <UCheckbox
                        v-else-if="field.type === 'checkbox'"
                        v-model="stateFor(block)[field.id]"
                        :disabled="!isEditMode(block)"
                      />

                      <!-- CONDICIÓN 2 AUTOMÁTICA: CONTROL POR OBJETOS DE NUXT UI v3 -->
                      <USelectMenu
                        v-else-if="isUserReferenceField(field.id, block.tableName)"
                        v-model="stateFor(block)[field.id]"
                        :items="listaUsuariosDB"
                        label-key="email"
                        value-key="id"
                        searchable
                        placeholder="Buscar usuario en la tabla users..."
                        class="w-full"
                        :disabled="!isEditMode(block)"
                      >
                        <!-- 1. SLOT DE CABECERA DIRECTO Y SEGURO: Lee el email directo del objeto seleccionado -->
                        <!-- 2. SLOT DE FILAS -->
                        <template #item="{ item }">
                          <span class="text-sm font-normal text-gray-900 dark:text-gray-100">
                            {{ item.email }}
                          </span>
                        </template>
                      </USelectMenu>

                      <!-- CONDICIÓN 3: Inputs numéricos y de texto/email -->
                      <UInput
                        v-else-if="field.type === 'number'"
                        v-model.number="stateFor(block)[field.id]"
                        type="number"
                        autocomplete="off"
                        class="w-full"
                        :disabled="!isEditMode(block)"
                      />
                      <UInput
                        v-else
                        v-model="stateFor(block)[field.id]"
                        :type="field.type"
                        autocomplete="off"
                        class="w-full"
                        :disabled="!isEditMode(block)"
                      />
                    </UFormField>
                  </div>
                </div>
              </UPageCard>
            </UForm>

            <!-- COMPONENTE 2: GESTIÓN DE ROLES SAP (sap-tabs) -->
            <div
              v-else-if="block.type === 'sap-tabs'"
              class="space-y-6"
            >
              <div class="flex justify-between items-center border-b border-gray-100 dark:border-gray-800 pb-4">
                <div>
                  <h1 class="text-2xl font-bold text-gray-900 dark:text-white">
                    {{ block.title }}
                  </h1>
                  <p class="text-sm text-gray-500 dark:text-gray-400">
                    {{ block.description }}
                  </p>
                </div>
              </div>
              <UTabs
                :items="[{ slot: 'table', label: block.tableTitle || 'Matriz de Roles' }, { slot: 'assign', label: block.assignTitle || 'Asignación SU01' }]"
                class="w-full"
              >
                <template #table>
                  <div class="mt-4 space-y-4">
                    <UTable
                      :data="rolesConConteo"
                      :columns="columns"
                      class="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden bg-white dark:bg-gray-900"
                    />
                  </div>
                </template>
              </UTabs>
            </div>

            <!-- [CORREGIDO] COMPONENTE 3: PANEL DE INDICADORES (stat-cards) -->
            <div
              v-else-if="block.type === 'stat-cards'"
              class="space-y-3"
            >
              <div class="border-b border-gray-200 dark:border-gray-800 pb-2">
                <h2 class="text-lg font-bold text-gray-900 dark:text-white">
                  {{ block.title }}
                </h2>
                <p
                  v-if="block.description"
                  class="text-xs text-gray-500"
                >
                  {{ block.description }}
                </p>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div
                  v-for="(stat, idx) in block.stats || []"
                  :key="idx"
                  class="p-4 bg-gray-900/50 border border-gray-800 rounded-xl flex items-center justify-between shadow-sm"
                >
                  <div class="space-y-1">
                    <p class="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                      {{ stat.label }}
                    </p>
                    <div class="flex items-baseline gap-2">
                      <span class="text-2xl font-bold font-mono text-white">
                        {{ stat.value }}
                      </span>
                      <span
                        v-if="stat.change"
                        class="text-xs font-medium text-green-400"
                      >
                        {{ stat.change }}
                      </span>
                    </div>
                  </div>
                  <div class="p-2 bg-gray-800 rounded-lg text-green-500 flex items-center justify-center">
                    <!-- Fallback a icono genérico si no encuentra el de heroicons -->
                    <UIcon
                      :name="stat.icon || 'i-lucide-chart-no-axes-column-increasing'"
                      class="w-6 h-6"
                    />
                  </div>
                </div>
              </div>
            </div>

            <!-- [CORREGIDO] COMPONENTE 4: TIMELINE DE AUDITORÍA (sap-logs) -->
            <div
              v-else-if="block.type === 'sap-logs'"
              class="space-y-3"
            >
              <div class="border-b border-gray-200 dark:border-gray-800 pb-2">
                <h2
                  class="text-lg font-bold text-gray-900 dark:text-white"
                >
                  {{ block.title }}
                </h2>
                <p
                  v-if="block.description"
                  class="text-xs text-gray-500"
                >
                  {{ block.description }}
                </p>
              </div>

              <div class="border border-gray-800 rounded-xl p-4 bg-gray-900/50 space-y-4">
                <div
                  v-for="(log, idx) in block.logs || []"
                  :key="idx"
                  class="flex items-start gap-4 border-l-2 border-gray-800 pl-4 relative ml-2"
                >
                  <!-- Punto del timeline usando clases nativas de Tailwind v4 -->
                  <div class="absolute w-2.5 h-2.5 bg-green-500 rounded-full -left-1.5 top-1.5 shadow shadow-green-500/50" />

                  <div class="flex-1 text-xs space-y-1">
                    <div class="flex justify-between items-center w-full">
                      <span class="font-mono font-bold text-gray-200 bg-gray-800 px-1.5 py-0.5 rounded border border-gray-700">{{ log.admin }}</span>
                      <span class="text-[10px] text-gray-500 font-mono">{{ log.date }}</span>
                    </div>
                    <p class="text-gray-300 pt-1">
                      {{ log.action }}
                      <span
                        v-if="log.user && log.user !== 'Todos'"
                        class="font-mono text-green-400"
                      >
                        ➔ Destinatario: {{ log.user }}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <!-- COMPONENTE 5: VISOR DE CÓDIGO TÉCNICO (code-viewer) -->
            <div
              v-else-if="block.type === 'code-viewer'"
              class="border border-gray-800 rounded-2xl p-4 font-mono text-xs text-amber-400 overflow-x-auto"
            >
              <pre>{{ block.code }}</pre>
            </div>

            <!-- COMPONENTE 6: TABLA CON COLUMNAS SELECCIONABLES (dynamic-table) -->
            <DynamicTableBlock
              v-else-if="block.type === 'dynamic-table'"
              :block="block"
              :rows="getFilteredRows(block)"
              :selected-column-ids="selectedColumnsMap[block.id] || []"
              :user-fields="tableUserFields[block.tableName] || []"
              :users="listaUsuariosDB"
              @update:selected-column-ids="updateColumnVisibility(block.id, $event)"
              @select-row="(row) => handleRowSelect(block, row)"
            />

            <!-- NUEVO COMPONENTE: FORMULARIO DINÁMICO POR PESTAÑAS -->
            <div
              v-else-if="block.type === 'form-fields-tabs'"
              class="space-y-4 w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-6 shadow-sm"
            >
              <!-- 👑 COMPONENTE DE PESTAÑAS DE NUXT UI -->
              <!-- Pasamos el array de pestañas mapeado para que la interfaz dibuje los botones superiores -->
              <UTabs
                :items="block.tabs || []"
                class="w-full"
                :ui="{ list: 'bg-gray-100 dark:bg-gray-800 p-1 rounded-lg' }"
              >
                <!-- Slot nativo para renderizar el contenido específico de la pestaña seleccionada -->
                <template #content="{ item }">
                  <div class="mt-6 space-y-4 animate-fade-in">
                    <!-- Iteramos únicamente los bloques pertenecientes a esta pestaña activa -->
                    <div
                      v-for="(nestedBlock, nestedBlockIndex) in item.blocks || []"
                      :key="`${nestedBlock.id || 'block'}-${nestedBlockIndex}`"
                      class="w-full mb-4"
                    >
                      <!-- Formulario de campos dinámicos -->
                      <UForm
                        v-if="nestedBlock.type === 'form-fields'"
                        :id="nestedBlock.formId"
                        :schema="null"
                        :state="stateFor(nestedBlock)"
                        @submit="(e) => onSubmit(e, nestedBlock)"
                      >
                        <UPageCard
                          :title="nestedBlock.title"
                          :description="nestedBlock.description"
                          variant="naked"
                          orientation="horizontal"
                          class="mb-4"
                        >
                          <div class="flex items-center gap-2 w-full lg:ms-auto justify-end">
                            <!-- ACTVT 01 (o '*'): Crear -->
                            <UButton
                              v-if="formPerms.create && !isEditMode(nestedBlock)"
                              label="Crear"
                              color="primary"
                              icon="i-lucide-plus"
                              class="w-fit"
                              @click="crearNuevoRegistro(nestedBlock)"
                            />
                            <!-- ACTVT 02 (o '*'): Modificar el registro seleccionado -->
                            <UButton
                              v-if="formPerms.update && !isEditMode(nestedBlock)"
                              label="Modificar"
                              color="primary"
                              variant="outline"
                              icon="i-lucide-pencil"
                              class="w-fit"
                              :disabled="!hayRegistroSeleccionado(nestedBlock)"
                              @click="modificarRegistro(nestedBlock)"
                            />
                            <!-- ACTVT 04 (o '*'): Borrar el registro seleccionado -->
                            <UButton
                              v-if="formPerms.delete && !isEditMode(nestedBlock)"
                              label="Borrar"
                              color="error"
                              variant="outline"
                              icon="i-lucide-trash"
                              class="w-fit"
                              :disabled="!hayRegistroSeleccionado(nestedBlock)"
                              @click="borrarRegistro(nestedBlock)"
                            />
                            <!-- 👑 Botón Grabar cambios (solo en modo edición) -->
                            <UButton
                              v-if="isEditMode(nestedBlock)"
                              label="Grabar cambios"
                              color="primary"
                              type="submit"
                              icon="i-lucide-save"
                              class="w-fit"
                            />
                            <!-- 👑 Botón Cancelar (solo en modo edición) -->
                            <UButton
                              v-if="isEditMode(nestedBlock)"
                              label="Cancelar"
                              color="neutral"
                              variant="outline"
                              icon="i-lucide-x"
                              class="w-fit"
                              @click="salirDeEdicion(nestedBlock)"
                            />
                          </div>
                        </UPageCard>

                        <UPageCard
                          variant="subtle"
                          class="p-6"
                        >
                          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
                            <div
                              v-for="field in nestedBlock.fields || []"
                              :key="field.id"
                              :class="field.type === 'textarea' ? 'md:col-span-2 lg:col-span-3' : ''"
                              class="w-full"
                            >
                              <UFormField
                                :name="field.id"
                                :label="field.label"
                                :required="field.required"
                              >
                                <UTextarea
                                  v-if="field.type === 'textarea'"
                                  v-model="stateFor(nestedBlock)[field.id]"
                                  :rows="3"
                                  class="w-full"
                                  :disabled="!isEditMode(nestedBlock)"
                                />
                                <UCheckbox
                                  v-else-if="field.type === 'checkbox'"
                                  v-model="stateFor(nestedBlock)[field.id]"
                                  :label="field.label"
                                  :disabled="!isEditMode(nestedBlock)"
                                />
                                <USelectMenu
                                  v-else-if="isUserReferenceField(field.id, nestedBlock.tableName)"
                                  v-model="stateFor(nestedBlock)[field.id]"
                                  :items="listaUsuariosDB"
                                  label-key="email"
                                  value-key="id"
                                  searchable
                                  placeholder="Buscar usuario en la tabla users..."
                                  class="w-full"
                                  :disabled="!isEditMode(nestedBlock)"
                                >
                                  <template #item="{ item: userItem }">
                                    <span class="text-sm font-normal text-gray-900 dark:text-gray-100">
                                      {{ userItem.email }}
                                    </span>
                                  </template>
                                </USelectMenu>
                                <UInput
                                  v-else-if="field.type === 'number'"
                                  v-model.number="stateFor(nestedBlock)[field.id]"
                                  type="number"
                                  placeholder="Escribe aquí..."
                                  class="w-full"
                                  :disabled="!isEditMode(nestedBlock)"
                                />
                                <UInput
                                  v-else
                                  v-model="stateFor(nestedBlock)[field.id]"
                                  :type="field.type"
                                  placeholder="Escribe aquí..."
                                  class="w-full"
                                  :disabled="!isEditMode(nestedBlock)"
                                />
                              </UFormField>
                            </div>
                          </div>
                        </UPageCard>
                      </UForm>

                      <!-- Tabla dinámica -->
                      <DynamicTableBlock
                        v-else-if="nestedBlock.type === 'dynamic-table'"
                        :block="nestedBlock"
                        :rows="getFilteredRows(nestedBlock)"
                        :selected-column-ids="selectedColumnsMap[nestedBlock.id] || []"
                        :user-fields="tableUserFields[nestedBlock.tableName] || []"
                        :users="listaUsuariosDB"
                        @update:selected-column-ids="updateColumnVisibility(nestedBlock.id, $event)"
                        @select-row="(row) => handleRowSelect(nestedBlock, row)"
                      />

                      <!-- Gestión SAP -->
                      <div
                        v-else-if="nestedBlock.type === 'sap-tabs'"
                        class="space-y-4"
                      >
                        <div>
                          <h2 class="text-lg font-bold text-gray-900 dark:text-white">
                            {{ nestedBlock.title }}
                          </h2>
                          <p
                            v-if="nestedBlock.description"
                            class="text-xs text-gray-500 dark:text-gray-400"
                          >
                            {{ nestedBlock.description }}
                          </p>
                        </div>
                        <div class="space-y-2">
                          <h3 class="text-sm font-semibold text-gray-700 dark:text-gray-300">
                            {{ nestedBlock.tableTitle || 'Matriz de Roles' }}
                          </h3>
                          <UTable
                            :data="rolesConConteo"
                            :columns="columns"
                            class="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
                          />
                        </div>
                      </div>

                      <!-- Métricas / Stat cards -->
                      <div
                        v-else-if="nestedBlock.type === 'stat-cards'"
                        class="space-y-2"
                      >
                        <p class="text-xs font-semibold text-gray-700 dark:text-gray-300">
                          {{ nestedBlock.title || 'Métricas' }}
                        </p>
                        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                          <div
                            v-for="(stat, sIdx) in (nestedBlock.stats || [])"
                            :key="sIdx"
                            class="rounded-lg border border-gray-200 dark:border-gray-800 p-3 bg-white dark:bg-gray-900"
                          >
                            <p class="text-[10px] uppercase text-gray-500">
                              {{ stat.label }}
                            </p>
                            <p class="text-lg font-bold text-gray-900 dark:text-white">
                              {{ stat.value }}
                            </p>
                          </div>
                        </div>
                      </div>

                      <!-- Auditoría / logs -->
                      <div
                        v-else-if="nestedBlock.type === 'sap-logs'"
                        class="space-y-2"
                      >
                        <p class="text-xs font-semibold text-gray-700 dark:text-gray-300">
                          {{ nestedBlock.title || 'Logs' }}
                        </p>
                        <div class="rounded-lg border border-gray-200 dark:border-gray-800 p-3 bg-gray-50 dark:bg-gray-900 max-h-60 overflow-y-auto">
                          <div
                            v-for="(log, lIdx) in (nestedBlock.logs || [])?.slice(0, 100) || []"
                            :key="lIdx"
                            class="text-xs text-gray-600 dark:text-gray-400 py-1 border-b border-gray-100 dark:border-gray-800 last:border-0"
                          >
                            <span class="font-mono text-primary-500">[{{ log.date || log.timestamp }}]</span>
                            <span class="ml-2">{{ log.action }}</span>
                          </div>
                        </div>
                      </div>

                      <!-- Código -->
                      <div
                        v-else-if="nestedBlock.type === 'code-viewer'"
                        class="space-y-2"
                      >
                        <p class="text-xs font-semibold text-gray-700 dark:text-gray-300">
                          {{ nestedBlock.title || 'Código' }}
                        </p>
                        <pre class="rounded-lg border border-gray-200 dark:border-gray-800 p-3 bg-gray-950 text-gray-50 text-xs font-mono overflow-x-auto"><code>{{ nestedBlock.code }}</code></pre>
                      </div>
                    </div>
                  </div>
                </template>
              </UTabs>
            </div>
          </div>
        </ClientOnly>
      </div>

      <div
        v-else
        class="p-12 text-center text-xs font-mono text-gray-400 animate-pulse"
      >
        Consultando registros en PostgreSQL mediante Drizzle ORM...
      </div>
    </UDashboardPanel>
  </NuxtLayout>
</template>
