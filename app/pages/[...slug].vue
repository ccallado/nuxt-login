<!-- eslint-disable @stylistic/no-multi-spaces -->
<!-- eslint-disable @typescript-eslint/no-explicit-any -->
<!-- app/pages/[...slug].vue - SCRIPT SETUP COMPILADO AL 100% -->
<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
// import { profileSchema } from '#shared/zod/profile.schema'
import { reactive, computed, watch, ref } from 'vue'
import type { FormButton } from '#shared/utils/form-macros'
import { FK_DEFAULT_SEPARATOR, FK_DISPLAY_VALUE, fkDisplayFields } from '#shared/utils/fk-display'
import { columnSpans, isContentBlockType } from '#shared/utils/page-blocks'
import { isDataViewBlockType } from '#shared/utils/data-views'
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
// Bloqueo del registro mientras un formulario está en modo modificar (composables/useBloqueos.ts).
const bloqueos = useBloqueos()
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
// Borrado lógico (server/utils/borrado-logico.ts): tablas que marcan para borrar en vez de eliminar
// y si el registro cargado en cada formulario está marcado para borrar.
const tablasBorradoLogico = reactive<Record<string, boolean>>({})
const marcadoByBlock = reactive<Record<string, boolean>>({})
const dataRows = reactive<Record<string, any[]>>({})
const selectedColumnsMap = reactive<Record<string, string[]>>({})
const tableUserFields = reactive<Record<string, string[]>>({})
// Claves foráneas de cada tabla (columna → tabla referenciada) y opciones de sus desplegables (clave: 'tabla.campo').
type ForeignKeyInfo = { table: string, column: string, displayField: string }
type ForeignKeyOption = { value: unknown, label: string }
const tableForeignKeys = reactive<Record<string, Record<string, ForeignKeyInfo>>>({})
const fkOptions = reactive<Record<string, ForeignKeyOption[]>>({})
// Tablas dinámicas: por bloque y columna clave foránea, valor guardado → texto del registro relacionado
const fkCellLabels = reactive<Record<string, Record<string, Record<string, string>>>>({})
const listaUsuariosDB = ref<{ id: number, email: string }[]>([])

// Modo de cada formulario (clave: block.id): 'create' al pulsar Crear, 'update' al pulsar Modificar.
type FormMode = 'create' | 'update'
const editModeByBlock = reactive<Record<string, FormMode | undefined>>({})

// Botones según las actividades (ACTVT) del usuario en el objeto de la página (obj_req):
// 01 crear, 02 modificar, 04 borrar, '*' todos. Con solo 03 el formulario es de consulta.
// El servidor aplica la misma regla al guardar o borrar.
const formPerms = computed(() => getFormPermissions(user.value?.authorizations, pageData.value?.meta))
// Borrar del todo un registro marcado para borrar: solo administración (el servidor lo vuelve a comprobar).
const esAdmin = computed(() => matchesAuthority(user.value?.authorizations, 'ADMIN', '01'))

// Columnas de auditoría (server/db/auditoria.ts): las rellena la base de datos, no se editan en el formulario;
// se ven en su propia sección de solo lectura (RegistroAuditoria).
// También la marca de borrado lógico (fecha_borrado, borrado_por): se pone al borrar, no a mano.
const AUDIT_FIELDS = new Set(['creado_por', 'fecha_creacion', 'modificado_por', 'fecha_modificacion', 'fecha_borrado', 'borrado_por'])
const AUDIT_USER_FIELDS = ['creado_por', 'modificado_por', 'borrado_por']
function camposFormulario(block: any): any[] {
  return (block.fields || []).filter((field: any) => !AUDIT_FIELDS.has(field?.id))
}

function isEditMode(block: any) {
  return Boolean(editModeByBlock[block.id])
}

function salirDeEdicion(block?: any) {
  if (block) {
    editModeByBlock[block.id] = undefined
    void bloqueos.liberar(block.id)
    return
  }
  void bloqueos.liberar()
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

// Bloques metidos dentro de otro: los de cada pestaña (form-fields-tabs) y los de cada columna (columns).
function bloquesHijos(block: any): any[] {
  if (block?.type === 'form-fields-tabs' && Array.isArray(block.tabs)) {
    return block.tabs.flatMap((tab: any) => Array.isArray(tab.blocks) ? tab.blocks : [])
  }
  if (block?.type === 'columns' && Array.isArray(block.columns)) {
    return block.columns.flatMap((column: any) => Array.isArray(column.blocks) ? column.blocks : [])
  }
  return []
}

/** Clases de una columna según la distribución del bloque (la rejilla es de 12 en pantallas medianas). */
const COLUMN_SPAN_CLASS: Record<number, string> = {
  3: 'md:col-span-3',
  4: 'md:col-span-4',
  6: 'md:col-span-6',
  8: 'md:col-span-8',
  9: 'md:col-span-9',
  12: 'md:col-span-12'
}
function claseColumna(block: any, index: number) {
  return COLUMN_SPAN_CLASS[columnSpans(block.layout)[index] ?? 12]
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
  marcadoByBlock[block.id] = false
}

function hayRegistroSeleccionado(block: any) {
  const key = loadedKeyByBlock[block.id]
  return key !== undefined && key !== null && key !== ''
}

// Guarda la clave primaria de una tabla a partir de la respuesta de /api/db/query.
function registrarPk(table: string, res: { primaryKey?: string | null, foreignKeys?: Record<string, unknown>, borradoLogico?: boolean } | null | undefined) {
  if (!table || !res) return
  if ('primaryKey' in res) tablePks[table] = res.primaryKey ?? null
  if ('borradoLogico' in res) tablasBorradoLogico[table] = Boolean(res.borradoLogico)
  if (res.foreignKeys) {
    const foreignKeys = Object.fromEntries(Object.entries(res.foreignKeys).filter(([, fk]) => (
      typeof fk === 'object' && fk !== null && 'table' in fk && 'column' in fk
    ))) as Record<string, ForeignKeyInfo>
    tableForeignKeys[table] = foreignKeys
    // Las que apuntan a users usan el desplegable de usuarios (lista filtrada por /api/db/users-list).
    // creado_por y modificado_por (auditoría) también son usuarios: las tablas muestran su correo.
    tableUserFields[table] = [
      ...Object.entries(foreignKeys).filter(([, fk]) => fk.table === 'users').map(([field]) => field),
      ...AUDIT_USER_FIELDS
    ]
  }
}

// Descarga las opciones de los campos de un formulario que son claves foráneas (salvo las de users).
async function cargarOpcionesFk(block: any) {
  const table = formTable(block)
  const foreignKeys = tableForeignKeys[table] || {}
  for (const field of block.fields || []) {
    const fk = foreignKeys[field.id]
    const key = `${table}.${field.id}`
    if (!fk || fk.table === 'users' || fkOptions[key]) continue
    try {
      fkOptions[key] = await requestFetch<ForeignKeyOption[]>(
        `/api/db/fk-options?table=${encodeURIComponent(table)}&field=${encodeURIComponent(field.id)}`
      )
    } catch {
      // Sin opciones, el campo se queda como un cuadro de texto.
      console.warn(`No se pudieron cargar las opciones de ${key}.`)
    }
  }
}

// Textos de las columnas clave foránea de una tabla dinámica (salvo las de users, que ya muestran el email).
async function cargarEtiquetasFk(block: any) {
  const table = block.tableName
  const foreignKeys = tableForeignKeys[table] || {}
  const labels: Record<string, Record<string, string>> = {}
  for (const column of block.availableColumns || []) {
    const fk = foreignKeys[column.id]
    const fields = fkDisplayFields(column.fkDisplay)
    if (!fk || fk.table === 'users' || fields.includes(FK_DISPLAY_VALUE)) continue
    try {
      const params = new URLSearchParams({ table, field: column.id })
      if (fields.length) {
        params.set('display', fields.join(','))
        params.set('sep', column.fkSeparator ?? FK_DEFAULT_SEPARATOR)
      }
      const options = await requestFetch<Array<ForeignKeyOption & { text?: string }>>(`/api/db/fk-options?${params}`)
      labels[column.id] = Object.fromEntries((options || []).map(option => [String(option.value), option.text ?? option.label]))
    } catch {
      // Sin textos, la columna muestra el valor guardado.
      console.warn(`No se pudieron cargar los textos de ${table}.${column.id}.`)
    }
  }
  fkCellLabels[block.id] = labels
}

/** Opciones del desplegable si el campo es una clave foránea (no de users); undefined si no lo es. */
function opcionesFk(block: any, fieldId: string): ForeignKeyOption[] | undefined {
  return fkOptions[`${formTable(block)}.${fieldId}`]
}

// Pide solo la clave primaria (?meta=1) de la tabla de un formulario si aún no se conoce.
async function asegurarPk(table: string) {
  if (!table || table in tablePks) return
  try {
    const res = await requestFetch<{ primaryKey: string | null, foreignKeys: Record<string, unknown> }>(`/api/db/query?table=${encodeURIComponent(table)}&meta=1`)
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
  marcadoByBlock[block.id] = Boolean(row.fecha_borrado)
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

async function modificarRegistro(block: any) {
  if (!hayRegistroSeleccionado(block)) {
    toast.add({ title: 'Selecciona un registro', description: 'Elige una fila de la tabla para modificarla.', color: 'warning' })
    return
  }
  salirDeEdicion()
  // Si otra sesión tiene el registro, avisa de quién, en qué sesión y desde cuándo, y sigue en consulta.
  if (!await bloqueos.tomar(block.id, formTable(block), String(loadedKeyByBlock[block.id]))) return
  editModeByBlock[block.id] = 'update'
}

async function borrarRegistro(block: any) {
  if (!hayRegistroSeleccionado(block)) {
    toast.add({ title: 'Selecciona un registro', description: 'Elige una fila de la tabla para borrarla.', color: 'warning' })
    return
  }
  // Tablas con borrado lógico: el registro (y lo que depende de él) se marca y se puede recuperar.
  const logico = tablasBorradoLogico[formTable(block)]
  const pregunta = logico
    ? '¿Marcar este registro para borrar? También se marcarán los registros que dependen de él. Podrás recuperarlo desde el listado con el pin «Marcados para borrar».'
    : '¿Seguro que quieres borrar este registro?'
  if (!window.confirm(pregunta)) return

  try {
    const res = await requestFetch<{ message?: string }>(urlFormulario(block), {
      method: 'DELETE',
      body: { id: loadedKeyByBlock[block.id] }
    })
    toast.add({ title: logico ? 'Marcado para borrar' : 'Eliminado', description: res?.message || 'Registro eliminado con éxito.', color: 'success' })
    limpiarFormulario(block)
    salirDeEdicion()
    await refrescarTablas()
  } catch (err) {
    avisarErrorBorrado(err, 'No se pudo eliminar el registro.')
  }
}

// Mensaje de error de borrar o recuperar: el del servidor si lo explica (409: depende de otro registro…).
function avisarErrorBorrado(err: unknown, porDefecto: string) {
  if (bloqueos.avisarBloqueo(err)) return
  const { statusCode, data } = (err ?? {}) as { statusCode?: number, data?: { message?: string } }
  toast.add({
    title: 'Error',
    description: statusCode === 403 ? 'No tienes permiso para esta acción.' : statusCode === 409 && data?.message ? data.message : porDefecto,
    color: 'error'
  })
}

// Quita la marca de borrado al registro cargado y a lo que se marcó con él.
async function recuperarRegistro(block: any) {
  if (!hayRegistroSeleccionado(block)) return
  const baseUrl = urlFormulario(block)
  const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}id=${encodeURIComponent(String(loadedKeyByBlock[block.id]))}`
  try {
    const res = await requestFetch<{ message?: string }>(url, { method: 'PATCH' })
    toast.add({ title: 'Recuperado', description: res?.message || 'Registro recuperado.', color: 'success' })
    limpiarFormulario(block)
    salirDeEdicion()
    await refrescarTablas()
  } catch (err) {
    avisarErrorBorrado(err, 'No se pudo recuperar el registro.')
  }
}

// Borra del todo un registro ya marcado para borrar (solo administración). No se puede deshacer.
async function borrarDelTodoRegistro(block: any) {
  if (!hayRegistroSeleccionado(block)) return
  if (!window.confirm('¿Borrar del todo este registro? Se eliminará de la base de datos, con lo que dependa de él, y no se podrá recuperar.')) return
  try {
    await requestFetch(urlFormulario(block), {
      method: 'DELETE',
      body: { id: loadedKeyByBlock[block.id], definitivo: true }
    })
    toast.add({ title: 'Borrado del todo', description: 'El registro se ha eliminado de la base de datos.', color: 'success' })
    limpiarFormulario(block)
    salirDeEdicion()
    await refrescarTablas()
  } catch (err) {
    avisarErrorBorrado(err, 'No se pudo borrar el registro.')
  }
}

// Botones con acciones del formulario (shared/utils/form-macros.ts): abren una página o una URL
// con los valores del registro cargado. No ejecutan código.
function botonesDe(block: any): FormButton[] {
  return Array.isArray(block.buttons) ? block.buttons : []
}

/** El botón se puede usar si todos los campos de su destino ({campo}) tienen valor en el formulario. */
function botonDisponible(block: any, button: FormButton) {
  const { missing, valid } = buildMacroUrl(button, stateFor(block))
  return valid && missing.length === 0
}

async function ejecutarBoton(block: any, button: FormButton) {
  const { url, missing, valid } = buildMacroUrl(button, stateFor(block))
  if (missing.length) {
    toast.add({ title: 'Selecciona un registro', description: `Falta: ${missing.join(', ')}.`, color: 'warning' })
    return
  }
  if (!valid) {
    toast.add({ title: 'Botón mal configurado', description: 'El destino no es válido.', color: 'error' })
    return
  }
  if (button.action === 'open-url') {
    window.open(url, '_blank', 'noopener,noreferrer')
  } else if (button.newTab) {
    window.open(url, '_blank', 'noopener')
  } else {
    await navigateTo(url)
  }
}

function isUserReferenceField(fieldId: string, tableName?: string) {
  const fieldName = fieldId.toLowerCase()
  const knownUserFields = ['propietarioid', 'creado_por', 'modificado_por']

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
      // Clave primaria y claves foráneas de su tabla: qué registro modifica o borra y qué campos son desplegables
      await asegurarPk(formTable(block))
      await cargarOpcionesFk(block)
    }

    // B. Descargar las filas de la tabla física en PostgreSQL
    if (block.type === 'dynamic-table' && block.tableName && !dataRows[block.id]) {
      try {
        dataRows[block.id] = []
        const res = await requestFetch<{ rows: any[], foreignKeys: Record<string, unknown>, primaryKey?: string | null }>(`/api/db/query?table=${encodeURIComponent(block.tableName)}&borrados=1`)
        if (res) {
          registrarPk(block.tableName, res)
          dataRows[block.id] = res.rows
          await cargarEtiquetasFk(block)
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

    // A2/B2/C2. Pestañas y columnas: también hay que inicializar los campos y descargar
    // las tablas físicas de los bloques ANIDADOS dentro de cada pestaña o columna
    for (const nestedBlock of bloquesHijos(block)) {
      await procesarBloque(nestedBlock)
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
    const candidates = [block, ...bloquesHijos(block)]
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
      const res = await requestFetch<any>(`/api/db/query?table=${encodeURIComponent(block.tableName)}&borrados=1`)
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
    for (const nestedBlock of bloquesHijos(block)) {
      await refrescarTablaDinamica(nestedBlock)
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
    if (bloqueos.avisarBloqueo(err)) return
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
      <!-- data-print-area: lo que imprime el botón del bloque «Selector de registro» -->
      <div
        v-else-if="pageData"
        class="p-6 space-y-8"
        data-print-area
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
                    v-if="formPerms.update && !isEditMode(block) && !marcadoByBlock[block.id]"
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
                    v-if="formPerms.delete && !isEditMode(block) && !marcadoByBlock[block.id]"
                    label="Borrar"
                    color="error"
                    variant="outline"
                    icon="i-lucide-trash"
                    class="w-fit"
                    :disabled="!hayRegistroSeleccionado(block)"
                    @click="borrarRegistro(block)"
                  />
                  <!-- Registro marcado para borrar: se recupera (ACTVT 04) o, solo ADMIN, se borra del todo -->
                  <template v-if="marcadoByBlock[block.id] && !isEditMode(block)">
                    <UBadge
                      label="Marcado para borrar"
                      color="error"
                      variant="subtle"
                      icon="i-lucide-trash"
                    />
                    <UButton
                      v-if="formPerms.delete"
                      label="Recuperar"
                      color="primary"
                      variant="soft"
                      icon="i-lucide-undo-2"
                      class="w-fit"
                      @click="recuperarRegistro(block)"
                    />
                    <UButton
                      v-if="esAdmin"
                      label="Borrar del todo"
                      color="error"
                      icon="i-lucide-trash-2"
                      class="w-fit"
                      @click="borrarDelTodoRegistro(block)"
                    />
                  </template>
                  <!-- Histórico de modificaciones del registro cargado -->
                  <RegistroHistorial
                    v-if="!isEditMode(block) && formTable(block)"
                    :tabla="formTable(block)"
                    :clave="loadedKeyByBlock[block.id]"
                    :campos="block.fields"
                  />
                  <!-- Botones con acciones configurados en el creador de páginas -->
                  <template v-if="!isEditMode(block)">
                    <UButton
                      v-for="button in botonesDe(block)"
                      :key="button.id"
                      :label="button.label"
                      :icon="button.icon"
                      color="neutral"
                      variant="outline"
                      class="w-fit"
                      :disabled="!botonDisponible(block, button)"
                      @click="ejecutarBoton(block, button)"
                    />
                  </template>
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
                    v-for="field in camposFormulario(block)"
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
                        v-else-if="isUserReferenceField(field.id, formTable(block))"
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

                      <!-- Clave foránea a otra tabla: desplegable con sus registros -->
                      <USelectMenu
                        v-else-if="opcionesFk(block, field.id)"
                        v-model="stateFor(block)[field.id]"
                        :items="opcionesFk(block, field.id)"
                        label-key="label"
                        value-key="value"
                        searchable
                        clear
                        placeholder="Selecciona un registro..."
                        class="w-full"
                        :disabled="!isEditMode(block)"
                      />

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
                <!-- Auditoría del registro cargado: siempre de solo lectura -->
                <RegistroAuditoria
                  v-if="hayRegistroSeleccionado(block) && editModeByBlock[block.id] !== 'create'"
                  :valores="stateFor(block)"
                  :usuarios="listaUsuariosDB"
                />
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

            <!-- COMPONENTE 3: PANEL DE INDICADORES (stat-cards) -->
            <StatCardsBlock
              v-else-if="block.type === 'stat-cards'"
              :block="block"
            />

            <!-- BLOQUES GENÉRICOS DE DATOS: selector, ficha, tabla con totales, gráfico, fichas con detalle -->
            <DataViewBlock
              v-else-if="isDataViewBlockType(block.type)"
              :block="block"
            />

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
              :fk-labels="fkCellLabels[block.id]"
              @update:selected-column-ids="updateColumnVisibility(block.id, $event)"
              @select-row="(row) => handleRowSelect(block, row)"
            />

            <!-- CONTENIDO WEB: portada, título, texto, imagen, carrusel, tarjetas, botones, separador -->
            <PageContentBlock
              v-else-if="isContentBlockType(block.type)"
              :block="block"
            />

            <!-- COLUMNAS: rejilla de 12 en pantallas medianas; en móvil, una columna debajo de otra -->
            <div
              v-else-if="block.type === 'columns'"
              class="grid grid-cols-1 gap-6 md:grid-cols-12"
            >
              <div
                v-for="(column, columnIndex) in block.columns || []"
                :key="column.id || columnIndex"
                class="min-w-0 space-y-6"
                :class="claseColumna(block, Number(columnIndex))"
              >
                <template
                  v-for="(columnBlock, columnBlockIndex) in column.blocks || []"
                  :key="`${columnBlock.id || 'block'}-${columnBlockIndex}`"
                >
                  <PageContentBlock
                    v-if="isContentBlockType(columnBlock.type)"
                    :block="columnBlock"
                  />
                  <StatCardsBlock
                    v-else-if="columnBlock.type === 'stat-cards'"
                    :block="columnBlock"
                  />
                  <DataViewBlock
                    v-else-if="isDataViewBlockType(columnBlock.type)"
                    :block="columnBlock"
                  />
                  <DynamicTableBlock
                    v-else-if="columnBlock.type === 'dynamic-table'"
                    :block="columnBlock"
                    :rows="getFilteredRows(columnBlock)"
                    :selected-column-ids="selectedColumnsMap[columnBlock.id] || []"
                    :user-fields="tableUserFields[columnBlock.tableName] || []"
                    :users="listaUsuariosDB"
                    :fk-labels="fkCellLabels[columnBlock.id]"
                    @update:selected-column-ids="updateColumnVisibility(columnBlock.id, $event)"
                    @select-row="(row) => handleRowSelect(columnBlock, row)"
                  />
                </template>
              </div>
            </div>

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
                              v-if="formPerms.update && !isEditMode(nestedBlock) && !marcadoByBlock[nestedBlock.id]"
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
                              v-if="formPerms.delete && !isEditMode(nestedBlock) && !marcadoByBlock[nestedBlock.id]"
                              label="Borrar"
                              color="error"
                              variant="outline"
                              icon="i-lucide-trash"
                              class="w-fit"
                              :disabled="!hayRegistroSeleccionado(nestedBlock)"
                              @click="borrarRegistro(nestedBlock)"
                            />
                            <!-- Registro marcado para borrar: se recupera (ACTVT 04) o, solo ADMIN, se borra del todo -->
                            <template v-if="marcadoByBlock[nestedBlock.id] && !isEditMode(nestedBlock)">
                              <UBadge
                                label="Marcado para borrar"
                                color="error"
                                variant="subtle"
                                icon="i-lucide-trash"
                              />
                              <UButton
                                v-if="formPerms.delete"
                                label="Recuperar"
                                color="primary"
                                variant="soft"
                                icon="i-lucide-undo-2"
                                class="w-fit"
                                @click="recuperarRegistro(nestedBlock)"
                              />
                              <UButton
                                v-if="esAdmin"
                                label="Borrar del todo"
                                color="error"
                                icon="i-lucide-trash-2"
                                class="w-fit"
                                @click="borrarDelTodoRegistro(nestedBlock)"
                              />
                            </template>
                            <!-- Histórico de modificaciones del registro cargado -->
                            <RegistroHistorial
                              v-if="!isEditMode(nestedBlock) && formTable(nestedBlock)"
                              :tabla="formTable(nestedBlock)"
                              :clave="loadedKeyByBlock[nestedBlock.id]"
                              :campos="nestedBlock.fields"
                            />
                            <template v-if="!isEditMode(nestedBlock)">
                              <UButton
                                v-for="button in botonesDe(nestedBlock)"
                                :key="button.id"
                                :label="button.label"
                                :icon="button.icon"
                                color="neutral"
                                variant="outline"
                                class="w-fit"
                                :disabled="!botonDisponible(nestedBlock, button)"
                                @click="ejecutarBoton(nestedBlock, button)"
                              />
                            </template>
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
                              v-for="field in camposFormulario(nestedBlock)"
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
                                  v-else-if="isUserReferenceField(field.id, formTable(nestedBlock))"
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
                                <USelectMenu
                                  v-else-if="opcionesFk(nestedBlock, field.id)"
                                  v-model="stateFor(nestedBlock)[field.id]"
                                  :items="opcionesFk(nestedBlock, field.id)"
                                  label-key="label"
                                  value-key="value"
                                  searchable
                                  clear
                                  placeholder="Selecciona un registro..."
                                  class="w-full"
                                  :disabled="!isEditMode(nestedBlock)"
                                />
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
                          <!-- Auditoría del registro cargado: siempre de solo lectura -->
                          <RegistroAuditoria
                            v-if="hayRegistroSeleccionado(nestedBlock) && editModeByBlock[nestedBlock.id] !== 'create'"
                            :valores="stateFor(nestedBlock)"
                            :usuarios="listaUsuariosDB"
                          />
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
                        :fk-labels="fkCellLabels[nestedBlock.id]"
                        @update:selected-column-ids="updateColumnVisibility(nestedBlock.id, $event)"
                        @select-row="(row) => handleRowSelect(nestedBlock, row)"
                      />

                      <!-- Contenido web dentro de la pestaña -->
                      <PageContentBlock
                        v-else-if="isContentBlockType(nestedBlock.type)"
                        :block="nestedBlock"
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
