CREATE TABLE "comisiones" (
	"id" serial PRIMARY KEY NOT NULL,
	"clave" varchar(120) NOT NULL,
	"id_contrato" varchar(20) NOT NULL,
	"id_movimiento" varchar(20),
	"id_cliente" varchar(20) NOT NULL,
	"id_companhia" integer,
	"id_regla" integer,
	"fecha_devengo" date NOT NULL,
	"mes_facturacion" varchar(7) NOT NULL,
	"semana_produccion" date,
	"semana_cobro" date,
	"concepto" varchar(40) NOT NULL,
	"base" numeric(12, 2) NOT NULL,
	"porcentaje" numeric(7, 4) NOT NULL,
	"bruto" numeric(12, 2) NOT NULL,
	"retencion_pct" numeric(7, 4) DEFAULT '0' NOT NULL,
	"retencion" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"neto" numeric(12, 2) NOT NULL,
	"es_aportacion_extra" boolean DEFAULT false NOT NULL,
	"id_prescriptor" integer,
	"pago_prescriptor" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"id_factura" integer,
	"notas" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "comisiones_clave_unique" UNIQUE("clave")
);
--> statement-breakpoint
CREATE TABLE "facturas" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" varchar(30) NOT NULL,
	"id_companhia" integer NOT NULL,
	"mes_facturacion" varchar(7) NOT NULL,
	"fecha_emision" date NOT NULL,
	"bruto" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"retencion" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"neto" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"estado" varchar(20) DEFAULT 'emitida' NOT NULL,
	"notas" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "facturas_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "pagos_prescriptor" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_prescriptor" integer NOT NULL,
	"fecha" date NOT NULL,
	"importe" numeric(12, 2) NOT NULL,
	"notas" text
);
--> statement-breakpoint
CREATE TABLE "parametros_facturacion" (
	"clave" varchar(60) PRIMARY KEY NOT NULL,
	"valor" varchar(200) NOT NULL,
	"descripcion" text
);
--> statement-breakpoint
CREATE TABLE "prescriptores" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" varchar(120) NOT NULL,
	"id_cliente" varchar(20),
	"activo" boolean DEFAULT true NOT NULL,
	"notas" text
);
--> statement-breakpoint
CREATE TABLE "reglas_comision" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_producto" integer NOT NULL,
	"concepto" varchar(20) NOT NULL,
	"periodicidad" varchar(20) NOT NULL,
	"base" varchar(30) NOT NULL,
	"porcentaje" numeric(7, 4) NOT NULL,
	"retencion_pct" numeric(7, 4) DEFAULT '0' NOT NULL,
	"renovacion_desde" integer,
	"renovacion_hasta" integer,
	"ciclo_facturacion" varchar(10) DEFAULT 'mes' NOT NULL,
	"cobro_produccion" varchar(10) DEFAULT 'mes' NOT NULL,
	"vigente_desde" date NOT NULL,
	"vigente_hasta" date,
	"notas" text
);
--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "id_prescriptor" integer;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "id_producto" integer;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "nombre_inversion" varchar(150);--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "con_termino" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "es_autocontrato" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "fecha_baja" date;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "tasa_interes" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "periodo_interes" varchar(20);--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "numero_renovacion" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "id_contrato_origen" varchar(20);--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "tipo_movimiento" varchar(30);--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "importe_nuevo" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "importe_reinvertido" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "id_contrato_origen" varchar(20);--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "base_produccion" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "base_cartera" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "fecha_registro" timestamp;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "estado_movimiento" varchar(20) DEFAULT 'realizado' NOT NULL;--> statement-breakpoint
ALTER TABLE "companhia" ADD COLUMN "comisiona" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "comisiones" ADD CONSTRAINT "comisiones_id_contrato_contratos_inversion_id_contrato_fk" FOREIGN KEY ("id_contrato") REFERENCES "public"."contratos_inversion"("id_contrato") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comisiones" ADD CONSTRAINT "comisiones_id_movimiento_movimientos_liquidaciones_id_mov_fk" FOREIGN KEY ("id_movimiento") REFERENCES "public"."movimientos_liquidaciones"("id_mov") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comisiones" ADD CONSTRAINT "comisiones_id_cliente_clientes_id_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "public"."clientes"("id_cliente") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comisiones" ADD CONSTRAINT "comisiones_id_companhia_companhia_id_fk" FOREIGN KEY ("id_companhia") REFERENCES "public"."companhia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comisiones" ADD CONSTRAINT "comisiones_id_regla_reglas_comision_id_fk" FOREIGN KEY ("id_regla") REFERENCES "public"."reglas_comision"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comisiones" ADD CONSTRAINT "comisiones_id_prescriptor_prescriptores_id_fk" FOREIGN KEY ("id_prescriptor") REFERENCES "public"."prescriptores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comisiones" ADD CONSTRAINT "comisiones_id_factura_facturas_id_fk" FOREIGN KEY ("id_factura") REFERENCES "public"."facturas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_id_companhia_companhia_id_fk" FOREIGN KEY ("id_companhia") REFERENCES "public"."companhia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos_prescriptor" ADD CONSTRAINT "pagos_prescriptor_id_prescriptor_prescriptores_id_fk" FOREIGN KEY ("id_prescriptor") REFERENCES "public"."prescriptores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptores" ADD CONSTRAINT "prescriptores_id_cliente_clientes_id_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "public"."clientes"("id_cliente") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD CONSTRAINT "reglas_comision_id_producto_productos_id_fk" FOREIGN KEY ("id_producto") REFERENCES "public"."productos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_comisiones_mes" ON "comisiones" USING btree ("mes_facturacion");--> statement-breakpoint
CREATE INDEX "idx_comisiones_factura" ON "comisiones" USING btree ("id_factura");--> statement-breakpoint
CREATE INDEX "idx_reglas_producto" ON "reglas_comision" USING btree ("id_producto");--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_id_prescriptor_prescriptores_id_fk" FOREIGN KEY ("id_prescriptor") REFERENCES "public"."prescriptores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD CONSTRAINT "contratos_inversion_id_producto_productos_id_fk" FOREIGN KEY ("id_producto") REFERENCES "public"."productos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD CONSTRAINT "contratos_inversion_id_contrato_origen_contratos_inversion_id_contrato_fk" FOREIGN KEY ("id_contrato_origen") REFERENCES "public"."contratos_inversion"("id_contrato") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD CONSTRAINT "movimientos_liquidaciones_id_contrato_origen_contratos_inversion_id_contrato_fk" FOREIGN KEY ("id_contrato_origen") REFERENCES "public"."contratos_inversion"("id_contrato") ON DELETE set null ON UPDATE no action;