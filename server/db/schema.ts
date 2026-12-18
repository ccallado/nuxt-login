/* eslint-disable @stylistic/no-multi-spaces */
// import { sql } from 'drizzle-orm'
import {
  pgTable, text, serial, timestamp, integer, unique, boolean, primaryKey, uuid, varchar, jsonb,
  numeric, date, index
} from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'
import type { SAPAuthorization } from '#shared/utils/sap-schema'

// Definición de roles válidos
export const rolesEnum = ['user', 'editor', 'admin'] as const

// 1. Maestro de usuarios
export const users = pgTable('users', {
  id: serial().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().default(false).notNull(),
  password: text(), // Opcional (para usuarios OAuth)
  avatar: text(),
  nombre: text().notNull().default('vacío'),
  bio: text(),
  createdAt: timestamp().notNull().defaultNow(),
  modifiedAt: timestamp().notNull().defaultNow(),
  authUpdatedAt: timestamp('auth_updated_at').defaultNow().notNull()
})

// 2. Tabla de cuentas de un email (ej: 'google', 'github', 'email')
export const account = pgTable('account', {
  id: serial().primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  provider: text().notNull(), // "github, "google", "email"
  providerAccountId: text().notNull(), // ID del proveedor (GitHub ID, Google ID, etc)
  emailVerified: boolean().default(false).notNull()
}, table => [
  // Esto asegura que la combinación de provider y providerAccountId sea irrepetible
  unique('unique_prov_provaccount').on(table.provider, table.providerAccountId)
])

// 3. Maestro de Objetos SAP (ej: 'F_BKPF_BUK', 'M_MATE_WRK')
export const sapObjectsMaster = pgTable('sap_objects_master', {
  objectName: text('object_name').primaryKey(), // Ej: 'F_BKPF_BUK'
  description: text('description').notNull()
})

// 4. Definición de campos por cada objeto (Relación 1 a Muchos)
// Esto define qué campos técnicos específicos pertenecen a cada objeto
export const sapObjectFields = pgTable('sap_object_fields', {
  objectName: text('object_name')
    .notNull()
    .references(() => sapObjectsMaster.objectName, { onDelete: 'cascade' }),
  fieldName: text('field_name').notNull(), // Ej: 'ACTVT', 'BUKRS', 'WERKS'
  description: text('description').notNull()
}, table => [
  // Clave primaria compuesta para evitar duplicados del mismo campo en el mismo objeto
  primaryKey({ columns: [table.objectName, table.fieldName] })
])

// 5. Tabla de Roles Maestros (Ej: "Z_CONTADOR_GENERAL", "Z_GESTOR_COMPRAS")
export const masterRoles = pgTable('master_roles', {
  name: text('name').primaryKey(), // El nombre del rol es el identificador único (estilo SAP)
  description: text('description').notNull(),
  // Almacena la colección de objetos de autorización asignados a este rol
  authorizations: text('authorizations')
    .$type<SAPAuthorization[]>()
    .notNull()
})

// 6. Tabla Intermedia: Relación Muchos a Muchos (Usuario tiene N Roles Maestros)
export const usersToRoles = pgTable('users_to_roles', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roleName: text('role_name').notNull().references(() => masterRoles.name, { onDelete: 'cascade' })
}, table => ({
  pk: primaryKey({ columns: [table.userId, table.roleName] })
}))

// 7. Tabla de Sesiones: Controlo a los usuarios que están logados
export const userSessions = pgTable('user_sessions', {
  id: text('id').primaryKey(), // UUID único de la sesión de este navegador
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  device: text('device').notNull(), // User-Agent (Chrome, Safari, etc.)
  ipAddress: text('ip_address').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  modifiedAt: timestamp('modified_at').defaultNow().notNull()
})

// 8. Tabla de menu de navegación
export const navigationMenu = pgTable('navigation_menu', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(), // ID Autoincremental nativo
  etiqueta: text('etiqueta').notNull(),                             // Título visible (Ej: 'Sesiones')
  icon: text('icon'),                                         // Icono (Ej: 'i-lucide-settings')
  direccion: text('direccion'),                                             // Ruta de Nuxt (Ej: '/admin/settings')

  // 🔐 Seguridad SAP integrada por fila
  objReq: text('obj_req'),                                    // Objeto SAP requerido (Ej: 'ADMIN')
  actReq: text('act_req'),                                    // Actividad requerida (Ej: '01')
  varReq: text('var_req'),                                    // Filtro de variables organizacionales

  // 📁 Configuración estructural de Nuxt UI v3
  parentId: integer('parent_id'),                             // Permite colgar este ítem dentro de un padre
  isGroupTwo: boolean('is_group_two').default(false).notNull(), // true para mandarlo al bloque de abajo (Feedback/Help)
  displayOrder: integer('display_order').default(0).notNull() // Orden de aparición visual en la barra lateral
})

// 9. Tabla de definición de Páginas
export const pages = pgTable('pages', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: varchar('slug', { length: 255 }).notNull().unique(),
  title: varchar('title', { length: 255 }).notNull(),
  // NUEVA COLUMNA: Metadatos nativos para el core de Nuxt y Seguridad SAP
  meta: jsonb('meta').$type<Record<string, unknown>>(),
  // Almacenará la configuración de las pestañas, textos, botones y rutas
  content: jsonb('content').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull()
})

// 10. Tabla de propiedades
export const propiedades = pgTable('propiedades', {
  // Genera un UUID automático y único en PostgreSQL
  id: uuid('id').defaultRandom().primaryKey(),
  calle: text('calle').notNull(),
  numero: text('numero'),
  escalera: text('escalera'),
  planta: text('planta'),
  letra: text('letra'),
  descripcion: text('descripcion').notNull(),
  propietarioId: integer('propietarioId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // 👑 COLUMNA ANTIVUELCO JSONB:
  // Aquí es donde meteremos todos los campos inventados (ej: metros, tieneAscensor, color, etc.)
  // Le forzamos el tipo Record<string, any> para que TypeScript no proteste
  datosDinamicos: jsonb('datos_dinamicos').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp().notNull().defaultNow(),
  creadaPorId: integer('creadaPorId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  modifiedAt: timestamp().notNull().defaultNow(),
  modificadoPorId: integer('modificadoPorId').notNull().references(() => users.id, { onDelete: 'cascade' })
})

// 1. Tabla maestra de Clientes
export const clientes = pgTable('clientes', {
  idCliente: varchar('id_cliente', { length: 20 }).primaryKey(),
  titular1: varchar('titular_1', { length: 150 }).notNull(),
  titular2: varchar('titular_2', { length: 150 }),
  regimenTitularidad: varchar('regimen_titularidad', { length: 30 }).notNull().default('Individual'),
  repartoFiscal: varchar('reparto_fiscal', { length: 20 }).notNull().default('100'),
  fechaCorte: date('fecha_corte').notNull(),
  capitalAportadoHist: numeric('capital_aportado_hist', { precision: 12, scale: 2 }).notNull().default('0.00'),
  capitalVivoHoy: numeric('capital_vivo_hoy', { precision: 12, scale: 2 }).notNull().default('0.00'),
  interesBruto2026: numeric('interes_bruto_2026', { precision: 12, scale: 2 }).notNull().default('0.00'),
  retencion2026: numeric('retencion_2026', { precision: 12, scale: 2 }).notNull().default('0.00'),
  impuestoPendiente2026: numeric('impuesto_pendiente_2026', { precision: 12, scale: 2 }).notNull().default('0.00'),
  netoEstimado2026: numeric('neto_estimado_2026', { precision: 12, scale: 2 }).notNull().default('0.00'),
  estadoInforme: varchar('estado_informe', { length: 100 }).notNull().default('Borrador'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
})

export const usuariosClientes = pgTable('usuarios_clientes', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  idCliente: varchar('id_cliente', { length: 20 }).notNull().references(() => clientes.idCliente, { onDelete: 'cascade' })
}, table => [
  primaryKey({ columns: [table.userId, table.idCliente] })
])

// 2. Tabla de Contratos de Inversión
export const contratosInversion = pgTable(
  'contratos_inversion',
  {
    idContrato: varchar('id_contrato', { length: 20 }).primaryKey(),
    idCliente: varchar('id_cliente', { length: 20 })
      .notNull()
      .references(() => clientes.idCliente, { onDelete: 'cascade' }),
    producto: varchar('producto', { length: 100 }).notNull(),
    entidad: varchar('entidad', { length: 100 }).notNull(),
    codigoRef: varchar('codigo_ref', { length: 20 }).notNull(),
    fechaInicio: date('fecha_inicio').notNull(),
    estado: varchar('estado', { length: 30 }).notNull().default('Activo'),
    tipoInteres: varchar('tipo_interes', { length: 80 }).notNull(),
    periodicidad: varchar('periodicidad', { length: 60 }).notNull(),
    cobroFiscal: varchar('cobro_fiscal', { length: 50 }).notNull(),
    capitalInicial: numeric('capital_inicial', { precision: 12, scale: 2 }).notNull().default('0.00'),
    ampliaciones: numeric('ampliaciones', { precision: 12, scale: 2 }).notNull().default('0.00'),
    capitalHoy: numeric('capital_hoy', { precision: 12, scale: 2 }).notNull().default('0.00'),
    interesBrutoAcum: numeric('interes_bruto_acum', { precision: 12, scale: 2 }).notNull().default('0.00'),
    netoEstAcum: numeric('neto_est_acum', { precision: 12, scale: 2 }).notNull().default('0.00'),
    proxVencimiento: date('prox_vencimiento'),
    estProxBruto: numeric('est_prox_bruto', { precision: 12, scale: 2 }).notNull().default('0.00'),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  table => [index('idx_contratos_cliente').on(table.idCliente)]
)

// 3. Tabla de Movimientos y Liquidaciones
export const movimientosLiquidaciones = pgTable(
  'movimientos_liquidaciones',
  {
    idMov: varchar('id_mov', { length: 20 }).primaryKey(),
    idContrato: varchar('id_contrato', { length: 20 })
      .notNull()
      .references(() => contratosInversion.idContrato, { onDelete: 'cascade' }),
    idCliente: varchar('id_cliente', { length: 20 })
      .notNull()
      .references(() => clientes.idCliente, { onDelete: 'cascade' }),
    fechaMov: date('fecha_mov').notNull(),
    periodo: integer('periodo').notNull(),
    capitalBase: numeric('capital_base', { precision: 12, scale: 2 }).notNull().default('0.00'),
    interesBruto: numeric('interes_bruto', { precision: 12, scale: 2 }).notNull().default('0.00'),
    tipoOperacion: varchar('tipo_operacion', { length: 50 }).notNull(),
    importeRescateBruto: numeric('importe_rescate_bruto', { precision: 12, scale: 2 }).notNull().default('0.00'),
    retencionPracticada: numeric('retencion_practicada', { precision: 12, scale: 2 }).notNull().default('0.00'),
    impuestoDeclarar: numeric('impuesto_declarar', { precision: 12, scale: 2 }).notNull().default('0.00'),
    netoEstimado: numeric('neto_estimado', { precision: 12, scale: 2 }).notNull().default('0.00'),
    notasAuditoria: text('notas_auditoria'),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  table => [
    index('idx_movimientos_contrato').on(table.idContrato),
    index('idx_movimientos_cliente').on(table.idCliente),
    index('idx_movimientos_fecha').on(table.fechaMov)
  ]
)

// Definición de Relaciones para Drizzle Queries (db.query...)
export const clientesRelations = relations(clientes, ({ many }) => ({
  usuarios: many(usuariosClientes),
  contratos: many(contratosInversion),
  movimientos: many(movimientosLiquidaciones)
}))

export const usersRelations = relations(users, ({ many }) => ({ clientes: many(usuariosClientes) }))

export const usuariosClientesRelations = relations(usuariosClientes, ({ one }) => ({
  usuario: one(users, {
    fields: [usuariosClientes.userId],
    references: [users.id]
  }),
  cliente: one(clientes, {
    fields: [usuariosClientes.idCliente],
    references: [clientes.idCliente]
  })
}))

export const contratosInversionRelations = relations(contratosInversion, ({ one, many }) => ({
  cliente: one(clientes, {
    fields: [contratosInversion.idCliente],
    references: [clientes.idCliente]
  }),
  movimientos: many(movimientosLiquidaciones)
}))

export const movimientosLiquidacionesRelations = relations(movimientosLiquidaciones, ({ one }) => ({
  contrato: one(contratosInversion, {
    fields: [movimientosLiquidaciones.idContrato],
    references: [contratosInversion.idContrato]
  }),
  cliente: one(clientes, {
    fields: [movimientosLiquidaciones.idCliente],
    references: [clientes.idCliente]
  })
}))

// Tipos inferidos listos para usar en composables y endpoints de Nuxt 4
export type Cliente = typeof clientes.$inferSelect
export type NuevoCliente = typeof clientes.$inferInsert
export type ContratoInversion = typeof contratosInversion.$inferSelect
export type NuevoContratoInversion = typeof contratosInversion.$inferInsert
export type MovimientoLiquidacion = typeof movimientosLiquidaciones.$inferSelect
export type NuevoMovimientoLiquidacion = typeof movimientosLiquidaciones.$inferInsert
