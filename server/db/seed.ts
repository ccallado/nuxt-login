import * as schema from '#server/db/schema' // Ruta a tu esquema de Drizzle
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import type { SAPAuthorization } from '#shared/utils/sap-schema'

// Configura tu conexión aquí o usa tus variables de entorno
const client = postgres(process.env.DATABASE_URL!)
const db = drizzle(client, { schema })

async function main() {
  console.log('🌱 Sembrando datos por defecto...')

  // Insertar registros por defecto en tu tabla (ej. tabla "sap_objects_master")
  await db.insert(schema.sapObjectsMaster).values([
    { objectName: 'Z_ADMIN', description: 'Administración' },
    { objectName: 'ADMIN', description: 'Usuario Administrador' },
    { objectName: 'USUARIO', description: 'Usuario' },
    { objectName: 'PROPIEDADES', description: 'Propiedades' }
  ]).onConflictDoNothing() // Evita duplicados si ejecutas el script más de una vez

  // Insertar registros por defecto en tu tabla (ej. tabla "sap_object_fields")
  await db.insert(schema.sapObjectFields).values([
    { objectName: 'Z_ADMIN', fieldName: 'MIO', description: 'Mio' },
    { objectName: 'Z_ADMIN', fieldName: 'BUKR', description: '8510' },
    { objectName: 'Z_ADMIN', fieldName: 'VERGS', description: 'Filtro Organizacional para ${fName}' },
    { objectName: 'Z_ADMIN', fieldName: 'ACTVT', description: 'Filtro Organizacional para ${fName}' },
    { objectName: 'ADMIN', fieldName: 'ACTVT', description: 'Actividades de Autorización' },
    { objectName: 'ADMIN', fieldName: 'ROLES', description: 'Filtro Organizacional para ${fName}' },
    { objectName: 'ADMIN', fieldName: 'USUARIOS', description: 'Filtro Organizacional para ${fName}' },
    { objectName: 'USUARIO', fieldName: 'ACTVT', description: 'Actividades de Autorización' },
    { objectName: 'PROPIEDADES', fieldName: 'ACTVT', description: 'Actividades de Autorización' }
  ]).onConflictDoNothing() // Evita duplicados si ejecutas el script más de una vez

  // Insertar registros por defecto en tu tabla (ej. tabla "master_roles")
  const serializeAuthorizations = (authorizations: SAPAuthorization[]) => (
    JSON.stringify(authorizations) as unknown as SAPAuthorization[]
  )
  await db.insert(schema.masterRoles).values([
    { name: 'Z_ADMIN', description: 'Administración', authorizations: serializeAuthorizations([{ object: 'ADMIN', fields: { ACTVT: ['*'], ROLES: ['*'], USUARIOS: ['*'] } }]) },
    { name: 'Z_USER', description: 'Usuario', authorizations: serializeAuthorizations([{ object: 'USUARIO', fields: { ACTVT: ['01'] } }]) },
    { name: 'Z_NUEVO', description: 'nuevo', authorizations: serializeAuthorizations([{ object: 'USUARIO', fields: { ACTVT: ['03'] } }]) },
    { name: 'Z_PROPIEDADES', description: 'Propiedades', authorizations: serializeAuthorizations([{ object: 'PROPIEDADES', fields: { ACTVT: ['01'] } }]) }
  ]).onConflictDoNothing() // Evita duplicados si ejecutas el script más de una vez

  // Insertar registros por defecto en tu tabla (ej. tabla "navigation_menu")
  await db.insert(schema.navigationMenu).overridingSystemValue().values([
    { id: 1, etiqueta: 'Home', icon: 'i-lucide-house', direccion: '/', objReq: null, actReq: null, varReq: null, parentId: null, isGroupTwo: false, displayOrder: 10 },
    { id: 2, etiqueta: 'Login', icon: 'i-lucide-users', direccion: '/login', objReq: null, actReq: null, varReq: null, parentId: null, isGroupTwo: false, displayOrder: 20 },
    { id: 3, etiqueta: 'Register', icon: 'i-lucide-inbox', direccion: '/register', objReq: null, actReq: null, varReq: null, parentId: null, isGroupTwo: false, displayOrder: 30 },
    { id: 5, etiqueta: 'Configuración', icon: 'i-lucide-settings', direccion: '/admin/settings', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: null, isGroupTwo: false, displayOrder: 50 },
    { id: 7, etiqueta: 'Mi perfil', icon: null, direccion: '/admin/settings', objReq: 'USUARIO', actReq: '01', varReq: null, parentId: 5, isGroupTwo: false, displayOrder: 51 },
    { id: 8, etiqueta: 'Usuarios', icon: null, direccion: '/admin/settings/members', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: 5, isGroupTwo: false, displayOrder: 52 },
    { id: 9, etiqueta: 'Sesiones', icon: null, direccion: '/admin/settings/sesiones', objReq: 'PROPIEDADES', actReq: '01', varReq: null, parentId: 5, isGroupTwo: false, displayOrder: 53 },
    { id: 10, etiqueta: 'Roles', icon: null, direccion: '/admin/settings/roles', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: 5, isGroupTwo: false, displayOrder: 54 },
    { id: 11, etiqueta: 'Cambio de Contraseña', icon: null, direccion: '/admin/settings/security', objReq: 'PROPIEDADES', actReq: '01', varReq: null, parentId: 5, isGroupTwo: false, displayOrder: 55 },
    { id: 16, etiqueta: 'Páginas', icon: 'i-lucide-panel-right', direccion: '/admin/paginas', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: 5, isGroupTwo: false, displayOrder: 57 },
    { id: 22, etiqueta: 'Editar menú', icon: 'i-lucide-list-tree', direccion: '/admin/settings/navigation', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: 5, isGroupTwo: false, displayOrder: 58 },
    { id: 6, etiqueta: 'Propiedades', icon: 'i-lucide-house-plus', direccion: '/propiedades', objReq: 'PROPIEDADES', actReq: '01', varReq: null, parentId: null, isGroupTwo: false, displayOrder: 60 },
    { id: 17, etiqueta: 'Documentación', icon: 'i-lucide-panel-right', direccion: 'https://ui.nuxt.com/docs/getting-started/installation/nuxt', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: null, isGroupTwo: true, displayOrder: 1000 },
    { id: 12, etiqueta: 'Feedback', icon: 'i-lucide-panel-right', direccion: 'https://github.com', objReq: null, actReq: null, varReq: null, parentId: null, isGroupTwo: true, displayOrder: 1010 },
    { id: 13, etiqueta: 'Help & Support', icon: 'i-lucide-info', direccion: 'https://github.com', objReq: null, actReq: null, varReq: null, parentId: null, isGroupTwo: true, displayOrder: 1020 },
    { id: 15, etiqueta: 'Listar paginas creadas', icon: 'i-lucide-list', direccion: '/admin/paginas/pages-list', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: 16, isGroupTwo: false, displayOrder: 570 },
    { id: 21, etiqueta: 'Listar Tablas', icon: 'i-lucide-database-plus', direccion: '/admin/paginas/db-tables-list', objReq: 'ADMIN', actReq: '01', varReq: null, parentId: 16, isGroupTwo: false, displayOrder: 571 },
    { id: 18, etiqueta: 'Propiedades', icon: 'i-lucide-house-plus', direccion: '/propiedades', objReq: 'PROPIEDADES', actReq: '01', varReq: null, parentId: 6, isGroupTwo: false, displayOrder: 601 },
    { id: 19, etiqueta: 'Listado', icon: 'i-lucide-house-plus', direccion: '//propiedadesCrud', objReq: 'PROPIEDADES', actReq: '01', varReq: null, parentId: 6, isGroupTwo: false, displayOrder: 602 },
    { id: 20, etiqueta: 'Formulario', icon: 'i-lucide-house-plus', direccion: '/podenco', objReq: 'PROPIEDADES', actReq: '01', varReq: null, parentId: 6, isGroupTwo: false, displayOrder: 603 }
  ]).onConflictDoNothing() // Evita duplicados si ejecutas el script más de una vez

  // Insertar registros por defecto en tu tabla (ej. tabla "pages")
  const pagesToSeed = [
    { id: '1c939fef-4dc0-467a-b335-f6522e0e1dee', slug: 'prop', title: 'prop', content: '{"blocks": [{"id": "block_1783965279729", "type": "sap-tabs", "title": "Gestión de Autorizaciones SAP", "tableTitle": "Perfiles Existentes", "assignTitle": "Maestro de Usuarisssos (SU01)", "description": "Administración de perfiles técnicos."}, {"id": "block_1783965297209", "type": "form-fields", "title": "Nuevo Formulario", "fields": [{"id": "name", "type": "text", "label": "Nombre", "required": true}], "formId": "dynamic-form", "schemaType": "profile", "description": "Descripción del formulario"}]}', createdAt: new Date(), meta: '{"layout": "dashboard-layout", "middleware": ["authenticated"]}' },
    { id: '64c7cb16-c194-4c07-8766-5fe69bfa57d9', slug: 'usuarios', title: 'Listado de usuarios', content: '{"blocks": [{"id": "block_1784055249554", "code": "", "logs": [], "type": "dynamic-table", "stats": [], "title": "Listado de Usuarios", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "users", "description": "Listado con selección de columnas en tiempo real.", "availableColumns": [{"id": "id", "label": "ID Registro", "visible": true}, {"id": "email", "label": "email", "visible": true}, {"id": "name", "label": "Nombre Usuario", "visible": true}, {"id": "avatar", "label": "Avatar", "visible": true}, {"id": "nombre", "label": "Nombre Completo", "visible": true}, {"id": "bio", "label": "Biografia", "visible": true}, {"id": "createdAt", "label": "Fecha de creación", "visible": true}, {"id": "modifiedAt", "label": "Fecha de modificación", "visible": true}, {"id": "emailVerified", "label": "Email verificado", "visible": true}, {"id": "auth_updated_at", "label": "Fecha de actualización de la autorización", "visible": true}]}]}', createdAt: new Date(), meta: '{"layout": "dashboard-layout", "act_req": "01", "obj_req": "ADMIN", "middleware": ["authenticated"]}' },
    { id: '64c7cb16-c194-4c07-8767-5fe69bfa57d9', slug: 'tabs', title: 'Formulario con tabs', content: '{"blocks": [{"id": "bloque-formulario-1", "tabs": [{"id": "tab-general", "icon": "i-lucide-house", "label": "Datos Generales", "fields": [{"id": "calle", "type": "text", "label": "Calle"}, {"id": "numero", "type": "number", "label": "Número"}]}, {"id": "tab-caracteristicas", "icon": "i-lucide-sliders-horizontal", "label": "Características", "fields": [{"id": "planta", "type": "text", "label": "Planta"}, {"id": "letra", "type": "text", "label": "Letra"}]}], "type": "form-fields-tabs"}]}', createdAt: new Date(), meta: '{"layout": "dashboard-layout", "act_req": "01", "obj_req": "ADMIN", "middleware": ["authenticated"]}' },
    { id: '704c60b2-8ccb-4f84-aa50-42051e3a5e1a', slug: 'podenco', title: 'titulo podenco', content: '{"blocks": [{"id": "block_1784130640406", "code": "", "logs": [], "tabs": [], "type": "form-fields", "stats": [], "title": "Nuevo Formulario Podenco", "apiPut": "/api/db/save-form?table=propiedades", "fields": [{"id": "calle", "type": "text", "label": "calle", "required": true}, {"id": "numero", "type": "text", "label": "numero", "required": false}, {"id": "escalera", "type": "text", "label": "escalera", "required": false}, {"id": "planta", "type": "text", "label": "planta", "required": false}, {"id": "letra", "type": "text", "label": "letra", "required": false}, {"id": "descripcion", "type": "text", "label": "descripcion", "required": true}, {"id": "propietarioId", "type": "number", "label": "propietarioId", "required": true}, {"id": "creadaPorId", "type": "text", "label": "creadaPorId", "required": true}, {"id": "modificadoPorId", "type": "text", "label": "modificadoPorId", "required": true}, {"id": "vecinode", "type": "text", "label": "vecino de", "required": false}, {"id": "aparcamiento", "type": "text", "label": "aparcamiento", "required": false}], "formId": "dynamic-form", "tableName": "propiedades", "schemaType": "profile", "description": "Descripción del formulario Podenco", "availableColumns": []}, {"id": "block_1784135187572", "code": "", "logs": [], "tabs": [], "type": "dynamic-table", "stats": [], "title": "Propiedades", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "", "availableColumns": [{"id": "calle", "label": "calle", "visible": true}, {"id": "numero", "label": "numero", "visible": true}, {"id": "escalera", "label": "escalera", "visible": true}, {"id": "planta", "label": "planta", "visible": true}, {"id": "letra", "label": "letra", "visible": true}, {"id": "descripcion", "label": "descripcion", "visible": true}, {"id": "propietarioId", "label": "propietarioId", "visible": true}, {"id": "vecinode", "label": "vecinode", "visible": true}, {"id": "aparcamiento", "label": "aparcamiento", "visible": true}]}, {"id": "block_1787906172493", "code": "", "logs": [], "tabs": [{"id": "tab-pestana", "icon": "i-lucide-folder", "label": "pestana", "blocks": [{"id": "block_1789120682454_migration", "code": "", "logs": [], "type": "form-fields", "stats": [], "title": "pestana", "apiPut": "/api/db/save-form?table=propiedades", "fields": [{"id": "calle", "type": "text", "label": "Calle"}, {"id": "numero", "type": "text", "label": "numero"}], "tableName": "propiedades", "description": "Formulario migrado", "availableColumns": []}, {"id": "block_1789120720187", "code": "", "logs": [], "type": "form-fields", "stats": [], "title": "Formulario en Pestaña", "apiPut": "/api/db/save-form?table=propiedades", "fields": [{"id": "campo_1", "type": "text", "label": "Campo 1", "required": false}], "formId": "dynamic-form", "tableName": "propiedades", "schemaType": "profile", "description": "Formulario embebido", "availableColumns": []}]}, {"id": "tab-segunda", "icon": "i-lucide-folder", "label": "segunda", "blocks": [{"id": "block_1789120841284", "code": "", "logs": [], "type": "dynamic-table", "stats": [], "title": "Tabla Dinámica en Pestaña", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Listado de registros embebido", "availableColumns": [{"id": "calle", "label": "calle", "visible": true}, {"id": "numero", "label": "numero", "visible": true}]}]}], "type": "form-fields-tabs", "stats": [], "title": "Formulario por Pestañas", "apiPut": "/api/db/save-form?table=propiedades", "fields": [{"id": "calle", "type": "text", "label": "Calle"}, {"id": "numero", "type": "text", "label": "numero"}, {"id": "campo_1", "type": "text", "label": "Campo 1", "required": false}], "tableName": "propiedades", "description": "Estructura modular", "availableColumns": []}]}', createdAt: new Date(), meta: '{"layout": "dashboard-layout", "act_req": "01", "obj_req": "PROPIEDADES", "middleware": ["authenticated"]}' },
    { id: '844c86b0-4260-4acd-a5cc-d8a502d3e7a3', slug: 'pepeillo', title: 'pepeillo', content: '{"blocks": [{"id": "block_1783966534896", "code": "", "logs": [], "type": "stat-cards", "stats": [], "title": "Métricas de Autorizacioness", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Indicadores clave del sistema en tiempo real.", "availableColumns": []}, {"id": "block_1783966539079", "code": "", "logs": [], "type": "sap-logs", "stats": [], "title": "Registro de Modificaciones (Auditoría)s", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Últimos movimientos sobre la matriz técnica SAPs.", "availableColumns": []}, {"id": "block_1783966546303", "code": "<html>Hola</html>JUAN", "logs": [], "type": "code-viewer", "stats": [], "title": "Parámetros del Perfil Técnicos", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Estructura RAW del objeto de autorización actual.s", "availableColumns": []}, {"id": "block_1783971386887", "code": "", "logs": [], "type": "form-fields", "stats": [], "title": "Nuevo Formulario", "apiPut": "/api/db/save-form?table=propiedades", "fields": [{"id": "name", "type": "text", "label": "Nombre", "required": true}], "formId": "dynamic-form", "tableName": "propiedades", "schemaType": "profile", "description": "Descripción del formulario", "availableColumns": []}, {"id": "block_1784043119971", "code": "", "logs": [], "type": "dynamic-table", "stats": [], "title": "Nuevo Listado Dinámico", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Listado con selección de columnas en tiempo real.", "availableColumns": [{"id": "id", "label": "ID Registro", "visible": true}, {"id": "calle", "label": "calle", "visible": true}, {"id": "descripcion", "label": "descripcion", "visible": true}, {"id": "createdAt", "label": "createdAt", "visible": true}]}]}', createdAt: new Date(), meta: '{"layout": "dashboard-layout", "middleware": ["authenticated"]}' },
    { id: '844c86b0-4260-4acd-a5cc-d8a502d3e7a4', slug: 'pepeillo2', title: 'pepeillo2', content: '{"blocks": [{"id": "block_1783966534896", "code": "", "logs": [], "type": "stat-cards", "stats": [], "title": "Métricas de Autorizaciones", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Indicadores clave del sistema en tiempo real.", "availableColumns": []}, {"id": "block_1783966539079", "code": "", "logs": [], "type": "sap-logs", "stats": [], "title": "Registro de Modificaciones (Auditoría)", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Últimos movimientos sobre la matriz técnica SAP.", "availableColumns": []}, {"id": "block_1783966546303", "code": "<html>Hola</html>JUAN", "logs": [], "type": "code-viewer", "stats": [], "title": "Parámetros del Perfil Técnico", "apiPut": "/api/db/save-form?table=propiedades", "tableName": "propiedades", "description": "Estructura RAW del objeto de autorización actual.", "availableColumns": []}, {"id": "block_1783971386887", "code": "", "logs": [], "type": "form-fields", "stats": [], "title": "Nuevo Formulario", "apiPut": "/api/db/save-form?table=propiedades", "fields": []}]}', createdAt: new Date(), meta: '{"layout": "dashboard-layout", "middleware": ["authenticated"]}' }
  ]
  await db.insert(schema.pages).values(pagesToSeed.map(page => ({
    ...page,
    content: JSON.parse(page.content),
    meta: JSON.parse(page.meta)
  }))).onConflictDoNothing() // Evita duplicados si ejecutas el script más de una vez

  console.log('✅ Datos insertados correctamente.')
  process.exit(0)
}

main().catch((err) => {
  console.error('❌ Error al sembrar datos:', err)
  process.exit(1)
})
