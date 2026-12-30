/* eslint-disable @stylistic/no-multi-spaces */
// import { sql } from 'drizzle-orm'
import {
  pgTable, text, serial, timestamp, integer, unique, boolean, primaryKey, uuid, varchar, jsonb,
  numeric, date, index, type AnyPgColumn
} from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'
import type { SAPAuthorization } from '#shared/utils/sap-schema'
import { table_productos as productos } from './schema/productos'
import { table_companhia as companhia } from './schema/companhia'
import { auditoria, borradoLogico } from './auditoria'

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
  authUpdatedAt: timestamp('auth_updated_at').defaultNow().notNull(),
  ...auditoria()
})

// 2. Tabla de cuentas de un email (ej: 'google', 'github', 'email')
export const account = pgTable('account', {
  id: serial().primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  provider: text().notNull(), // "github, "google", "email"
  providerAccountId: text().notNull(), // ID del proveedor (GitHub ID, Google ID, etc)
  emailVerified: boolean().default(false).notNull(),
  ...auditoria()
}, table => [
  // Esto asegura que la combinación de provider y providerAccountId sea irrepetible
  unique('unique_prov_provaccount').on(table.provider, table.providerAccountId)
])

// 3. Maestro de Objetos SAP (ej: 'F_BKPF_BUK', 'M_MATE_WRK')
export const sapObjectsMaster = pgTable('sap_objects_master', {
  objectName: text('object_name').primaryKey(), // Ej: 'F_BKPF_BUK'
  description: text('description').notNull(),
  ...auditoria()
})

// 4. Definición de campos por cada objeto (Relación 1 a Muchos)
// Esto define qué campos técnicos específicos pertenecen a cada objeto
export const sapObjectFields = pgTable('sap_object_fields', {
  objectName: text('object_name')
    .notNull()
    .references(() => sapObjectsMaster.objectName, { onDelete: 'cascade' }),
  fieldName: text('field_name').notNull(), // Ej: 'ACTVT', 'BUKRS', 'WERKS'
  description: text('description').notNull(),
  ...auditoria()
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
    .notNull(),
  ...auditoria()
})

// 6. Tabla Intermedia: Relación Muchos a Muchos (Usuario tiene N Roles Maestros)
export const usersToRoles = pgTable('users_to_roles', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roleName: text('role_name').notNull().references(() => masterRoles.name, { onDelete: 'cascade' }),
  ...auditoria()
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
  displayOrder: integer('display_order').default(0).notNull(), // Orden de aparición visual en la barra lateral
  ...auditoria()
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
  ...auditoria()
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
  ...auditoria(),
  ...borradoLogico()
})

// 1. Tabla maestra de Clientes
export const clientes = pgTable('clientes', {
  idCliente: varchar('id_cliente', { length: 20 }).primaryKey(),
  titular1: varchar('titular_1', { length: 150 }).notNull(),
  titular2: varchar('titular_2', { length: 150 }),
  regimenTitularidad: varchar('regimen_titularidad', { length: 30 }).notNull().default('Individual'),
  repartoFiscal: varchar('reparto_fiscal', { length: 20 }).notNull().default('100'),
  fechaCorte: date('fecha_corte').notNull(),
  estadoInforme: varchar('estado_informe', { length: 100 }).notNull().default('Borrador'),
  // Facturación: quién presentó al cliente (cobra un % de la comisión bruta de sus contratos)
  idPrescriptor: integer('id_prescriptor').references((): AnyPgColumn => prescriptores.id, { onDelete: 'set null' }),
  ...auditoria(),
  ...borradoLogico()
})

export const usuariosClientes = pgTable('usuarios_clientes', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  idCliente: varchar('id_cliente', { length: 20 }).notNull().references(() => clientes.idCliente, { onDelete: 'cascade' }),
  ...auditoria()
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
    codigoRef: varchar('codigo_ref', { length: 20 }).notNull(),
    // Referencia del representado: la del contrato en la compañía representada; sale en las facturas (p. ej. 110625ABC).
    referenciaCompania: varchar('referencia_compania', { length: 40 }),
    fechaInicio: date('fecha_inicio').notNull(),
    cobroFiscal: varchar('cobro_fiscal', { length: 50 }).notNull(),
    capitalInicial: numeric('capital_inicial', { precision: 12, scale: 2 }).notNull().default('0.00'),
    proxVencimiento: date('prox_vencimiento'),
    estProxBruto: numeric('est_prox_bruto', { precision: 12, scale: 2 }).notNull().default('0.00'),
    // ---- Facturación (server/utils/facturacion.ts)
    // Producto contratado: de él salen la compañía a la que se factura y las reglas de comisión.
    // El producto y su compañía (lo que antes se escribía a mano en producto / entidad).
    idProducto: integer('id_producto').references(() => productos.id, { onDelete: 'set null' }),
    // Nombre propio de la inversión, por ejemplo «Marketing · CocaCola».
    nombreInversion: varchar('nombre_inversion', { length: 150 }),
    // Producto con término: no genera cartera en sus aniversarios (su renovación cuenta como paso de producto).
    conTermino: boolean('con_termino').notNull().default(false),
    // Autocontrato: el agente contrata para sí mismo y no cobra comisión.
    esAutocontrato: boolean('es_autocontrato').notNull().default(false),
    // Fecha en que deja de estar activo: decide si se cobra el semestre o el aniversario siguiente.
    fechaBaja: date('fecha_baja'),
    // Interés del producto en número (0.0225 = 2,25 %) por periodo: para los intereses devengados por días.
    tasaInteres: numeric('tasa_interes', { precision: 9, scale: 6 }),
    periodoInteres: varchar('periodo_interes', { length: 20 }),
    // Renovaciones del sistema nuevo de Inversus (1ª 3 %, 2ª 4 %, 3ª 5 %, 4ª y siguientes 6 %).
    numeroRenovacion: integer('numero_renovacion').notNull().default(0),
    // Contrato del que viene (renovación o paso de producto).
    idContratoOrigen: varchar('id_contrato_origen', { length: 20 })
      .references((): AnyPgColumn => contratosInversion.idContrato, { onDelete: 'set null' }),
    ...auditoria(),
    ...borradoLogico()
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
    importeRescateBruto: numeric('importe_rescate_bruto', { precision: 12, scale: 2 }).notNull().default('0.00'),
    retencionPracticada: numeric('retencion_practicada', { precision: 12, scale: 2 }).notNull().default('0.00'),
    impuestoDeclarar: numeric('impuesto_declarar', { precision: 12, scale: 2 }).notNull().default('0.00'),
    netoEstimado: numeric('neto_estimado', { precision: 12, scale: 2 }).notNull().default('0.00'),
    notasAuditoria: text('notas_auditoria'),
    // ---- Facturación (server/utils/facturacion.ts)
    // Tipo cerrado (shared/utils/facturacion.ts): contrato, ampliacion, capitalizacion, rescate_*, renovacion, paso_producto.
    tipoMovimiento: varchar('tipo_movimiento', { length: 30 }),
    // Dinero nuevo del cliente y dinero que viene de otro contrato (y de cuál).
    importeNuevo: numeric('importe_nuevo', { precision: 12, scale: 2 }).notNull().default('0.00'),
    importeReinvertido: numeric('importe_reinvertido', { precision: 12, scale: 2 }).notNull().default('0.00'),
    idContratoOrigen: varchar('id_contrato_origen', { length: 20 })
      .references(() => contratosInversion.idContrato, { onDelete: 'set null' }),
    // Reparto explícito (renovaciones de Inversus): lo que comisiona como producción y como cartera.
    // Vacío: se calcula (dinero nuevo + reinvertido como producción).
    baseProduccion: numeric('base_produccion', { precision: 12, scale: 2 }),
    baseCartera: numeric('base_cartera', { precision: 12, scale: 2 }),
    // Momento en que se registró la producción (corte del jueves a las 12:00). Vacío: 09:00 del día del movimiento.
    fechaRegistro: timestamp('fecha_registro'),
    // realizado o previsto (operaciones anunciadas que entran en la proyección).
    estadoMovimiento: varchar('estado_movimiento', { length: 20 }).notNull().default('realizado'),
    ...auditoria(),
    ...borradoLogico()
  },
  table => [
    index('idx_movimientos_contrato').on(table.idContrato),
    index('idx_movimientos_cliente').on(table.idCliente),
    index('idx_movimientos_fecha').on(table.fechaMov)
  ]
)

// ============================================================
// FACTURACIÓN DE COMISIONES (server/utils/facturacion.ts, página /facturacion)
// ============================================================

// Personas que presentan clientes: cobran un % de la comisión bruta de esos clientes.
export const prescriptores = pgTable('prescriptores', {
  id: serial('id').primaryKey(),
  nombre: varchar('nombre', { length: 120 }).notNull(),
  // Si el prescriptor es también cliente.
  idCliente: varchar('id_cliente', { length: 20 }).references((): AnyPgColumn => clientes.idCliente, { onDelete: 'set null' }),
  activo: boolean('activo').notNull().default(true),
  notas: text('notas'),
  ...auditoria(),
  ...borradoLogico()
})

// Reglas de comisión por producto, con su periodo de vigencia: un cambio de condiciones es una fila nueva.
export const reglasComision = pgTable('reglas_comision', {
  id: serial('id').primaryKey(),
  idProducto: integer('id_producto').notNull().references(() => productos.id, { onDelete: 'cascade' }),
  // produccion (al entrar el dinero) o cartera (periódica o al renovar).
  concepto: varchar('concepto', { length: 20 }).notNull(),
  // inicio, semestral, anual o renovacion.
  periodicidad: varchar('periodicidad', { length: 20 }).notNull(),
  // aportado, capital_total, capital_devengado o importe (el importe del movimiento).
  base: varchar('base', { length: 30 }).notNull(),
  porcentaje: numeric('porcentaje', { precision: 7, scale: 4 }).notNull(),
  retencionPct: numeric('retencion_pct', { precision: 7, scale: 4 }).notNull().default('0'),
  // Escala por número de renovación (Inversus): desde / hasta (vacío = sin límite).
  renovacionDesde: integer('renovacion_desde'),
  renovacionHasta: integer('renovacion_hasta'),
  // Mes en que se factura la cartera: mes natural o periodo del 21 al 20.
  cicloFacturacion: varchar('ciclo_facturacion', { length: 10 }).notNull().default('mes'),
  // Cobro de la producción: el mismo mes o semanal (corte jueves 12:00, cobro el lunes siguiente).
  cobroProduccion: varchar('cobro_produccion', { length: 10 }).notNull().default('mes'),
  vigenteDesde: date('vigente_desde').notNull(),
  vigenteHasta: date('vigente_hasta'),
  notas: text('notas'),
  ...auditoria(),
  ...borradoLogico()
}, table => [index('idx_reglas_producto').on(table.idProducto)])

// Facturas emitidas a cada compañía: agrupan las líneas de comisión de un mes.
// Datos fiscales y bancarios de las empresas: la emisora de las facturas (es_emisora) y las destinatarias,
// enlazadas a su compañía (id_companhia). Se mantienen en la página Facturación › Datos de la empresa.
export const empresas = pgTable('empresas', {
  id: serial('id').primaryKey(),
  nombre: varchar('nombre', { length: 150 }).notNull(),
  nif: varchar('nif', { length: 20 }),
  direccion: varchar('direccion', { length: 200 }),
  localidad: varchar('localidad', { length: 100 }),
  codigoPostal: varchar('codigo_postal', { length: 10 }),
  provincia: varchar('provincia', { length: 100 }),
  telefono: varchar('telefono', { length: 30 }),
  email: varchar('email', { length: 150 }),
  iban: varchar('iban', { length: 40 }),
  titularCuenta: varchar('titular_cuenta', { length: 150 }),
  formaPago: varchar('forma_pago', { length: 60 }).default('Transferencia'),
  // Ruta o URL de la imagen del logo (por ejemplo /logo-empresa.png).
  logo: text('logo'),
  // Texto que encabeza las líneas de la factura (exención de IVA, etc.).
  conceptoFactura: text('concepto_factura'),
  esEmisora: boolean('es_emisora').notNull().default(false),
  idCompanhia: integer('id_companhia').unique().references(() => companhia.id, { onDelete: 'set null' }),
  notas: text('notas'),
  ...auditoria(),
  ...borradoLogico()
})

export const facturas = pgTable('facturas', {
  id: serial('id').primaryKey(),
  numero: varchar('numero', { length: 30 }).notNull().unique(),
  idCompanhia: integer('id_companhia').notNull().references(() => companhia.id),
  mesFacturacion: varchar('mes_facturacion', { length: 7 }).notNull(),
  fechaEmision: date('fecha_emision').notNull(),
  bruto: numeric('bruto', { precision: 12, scale: 2 }).notNull().default('0.00'),
  retencion: numeric('retencion', { precision: 12, scale: 2 }).notNull().default('0.00'),
  neto: numeric('neto', { precision: 12, scale: 2 }).notNull().default('0.00'),
  // emitida, cobrada o anulada.
  estado: varchar('estado', { length: 20 }).notNull().default('emitida'),
  // Empresa emisora con la que se emitió (sus datos salen en la factura).
  idEmpresa: integer('id_empresa').references(() => empresas.id, { onDelete: 'set null' }),
  notas: text('notas'),
  ...auditoria()
})

// Líneas de comisión calculadas (las de fecha posterior a hoy son la proyección).
// Las que ya están en una factura no se vuelven a calcular.
export const comisiones = pgTable('comisiones', {
  id: serial('id').primaryKey(),
  // Identifica la línea entre cálculos: contrato | movimiento | concepto | fecha.
  clave: varchar('clave', { length: 120 }).notNull().unique(),
  idContrato: varchar('id_contrato', { length: 20 }).notNull().references(() => contratosInversion.idContrato, { onDelete: 'cascade' }),
  idMovimiento: varchar('id_movimiento', { length: 20 }).references(() => movimientosLiquidaciones.idMov, { onDelete: 'set null' }),
  idCliente: varchar('id_cliente', { length: 20 }).notNull().references(() => clientes.idCliente, { onDelete: 'cascade' }),
  idCompanhia: integer('id_companhia').references(() => companhia.id),
  idRegla: integer('id_regla').references(() => reglasComision.id, { onDelete: 'set null' }),
  fechaDevengo: date('fecha_devengo').notNull(),
  mesFacturacion: varchar('mes_facturacion', { length: 7 }).notNull(),
  semanaProduccion: date('semana_produccion'),
  semanaCobro: date('semana_cobro'),
  concepto: varchar('concepto', { length: 40 }).notNull(),
  base: numeric('base', { precision: 12, scale: 2 }).notNull(),
  porcentaje: numeric('porcentaje', { precision: 7, scale: 4 }).notNull(),
  bruto: numeric('bruto', { precision: 12, scale: 2 }).notNull(),
  retencionPct: numeric('retencion_pct', { precision: 7, scale: 4 }).notNull().default('0'),
  retencion: numeric('retencion', { precision: 12, scale: 2 }).notNull().default('0.00'),
  neto: numeric('neto', { precision: 12, scale: 2 }).notNull(),
  esAportacionExtra: boolean('es_aportacion_extra').notNull().default(false),
  idPrescriptor: integer('id_prescriptor').references(() => prescriptores.id, { onDelete: 'set null' }),
  pagoPrescriptor: numeric('pago_prescriptor', { precision: 12, scale: 2 }).notNull().default('0.00'),
  idFactura: integer('id_factura').references(() => facturas.id, { onDelete: 'set null' }),
  // Línea que se decide no facturar: no sale en «Por facturar» y se conserva al recalcular.
  excluida: boolean('excluida').notNull().default(false),
  motivoExclusion: varchar('motivo_exclusion', { length: 200 }),
  notas: text('notas'),
  ...auditoria()
}, table => [
  index('idx_comisiones_mes').on(table.mesFacturacion),
  index('idx_comisiones_factura').on(table.idFactura)
])

// Pagos hechos a los prescriptores: lo devengado menos lo pagado es lo pendiente.
export const pagosPrescriptor = pgTable('pagos_prescriptor', {
  id: serial('id').primaryKey(),
  idPrescriptor: integer('id_prescriptor').notNull().references(() => prescriptores.id, { onDelete: 'cascade' }),
  fecha: date('fecha').notNull(),
  importe: numeric('importe', { precision: 12, scale: 2 }).notNull(),
  notas: text('notas'),
  ...auditoria(),
  ...borradoLogico()
})

// Parámetros generales de la facturación (porcentaje del prescriptor, horizonte de la proyección…).
export const parametrosFacturacion = pgTable('parametros_facturacion', {
  clave: varchar('clave', { length: 60 }).primaryKey(),
  valor: varchar('valor', { length: 200 }).notNull(),
  descripcion: text('descripcion'),
  ...auditoria()
})

// ============================================================
// BLOQUEOS DE REGISTROS (server/utils/bloqueos.ts, página /admin/bloqueos)
// ============================================================
// Antes de modificar un registro se comprueba aquí que nadie lo tiene bloqueado y se anota el bloqueo;
// al terminar se borra. clave = clave primaria (las compuestas, unidas con '|'); con '*' al final bloquea
// todos los registros cuya clave empieza por lo anterior ('*' solo = toda la tabla).
// tipo: 'escritura' (mientras dura la modificación) o 'edicion' (mientras un formulario está en modo edición).
export const bloqueos = pgTable('bloqueos', {
  id: serial('id').primaryKey(),
  tabla: varchar('tabla', { length: 63 }).notNull(),
  clave: varchar('clave', { length: 255 }).notNull(),
  tipo: varchar('tipo', { length: 12 }).notNull().default('escritura'),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  usuario: varchar('usuario', { length: 255 }).notNull().default(''),
  // Sesión dueña del bloqueo: al cerrarse o caducar la sesión, sus bloqueos desaparecen con ella.
  sessionId: text('session_id').references(() => userSessions.id, { onDelete: 'cascade' }),
  // Ventana (pestaña) del navegador dueña del bloqueo: dos ventanas de la misma sesión también se bloquean.
  ventana: varchar('ventana', { length: 64 }),
  motivo: text('motivo'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiraAt: timestamp('expira_at', { withTimezone: true }).notNull()
}, table => [index('idx_bloqueos_tabla').on(table.tabla)])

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

// ============================================================
// HISTÓRICO DE CAMBIOS (trigger auditoria_historial, migración 0010)
// ============================================================
// Una fila por campo cambiado: alta (valor nuevo), cambio (anterior → nuevo) o baja (valor anterior).
// clave = clave primaria del registro (las compuestas, unidas con '|', como en bloqueos).
// usuario_anterior = quien modificó el registro por última vez antes de este cambio; usuario_nuevo = quien lo cambia.
// Contraseñas, tokens y secretos se guardan como '***'. NULL en un usuario = «sistema».
export const historialCambios = pgTable('historial_cambios', {
  id: serial('id').primaryKey(),
  tabla: varchar('tabla', { length: 63 }).notNull(),
  clave: text('clave').notNull().default(''),
  operacion: varchar('operacion', { length: 20 }).notNull(),
  campo: varchar('campo', { length: 63 }).notNull(),
  valorAnterior: text('valor_anterior'),
  valorNuevo: text('valor_nuevo'),
  usuarioAnterior: integer('usuario_anterior'),
  usuarioNuevo: integer('usuario_nuevo'),
  fecha: timestamp('fecha', { withTimezone: true }).defaultNow().notNull()
}, table => [index('idx_historial_registro').on(table.tabla, table.clave, table.fecha)])
