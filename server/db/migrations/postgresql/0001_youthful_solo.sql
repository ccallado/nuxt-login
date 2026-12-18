-- Migración idempotente: las migraciones se rehicieron desde cero (antes eran 0000_big_nicolaos … 0025_navigation_menu_editor).
-- Una base de datos que ya tenía aplicadas las antiguas tiene estas tablas y restricciones con la misma definición,
-- así que aquí solo se crea lo que falta (IF NOT EXISTS) y cada clave foránea se borra y se vuelve a crear igual.
-- NuxtHub divide el archivo por ';' y no admite bloques DO $$ … $$: por eso no se usan.
CREATE TABLE IF NOT EXISTS "clientes" (
	"id_cliente" varchar(20) PRIMARY KEY NOT NULL,
	"titular_1" varchar(150) NOT NULL,
	"titular_2" varchar(150),
	"regimen_titularidad" varchar(30) DEFAULT 'Individual' NOT NULL,
	"reparto_fiscal" varchar(20) DEFAULT '100' NOT NULL,
	"fecha_corte" date NOT NULL,
	"capital_aportado_hist" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"capital_vivo_hoy" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"interes_bruto_2026" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"retencion_2026" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"impuesto_pendiente_2026" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"neto_estimado_2026" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"estado_informe" varchar(100) DEFAULT 'Borrador' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contratos_inversion" (
	"id_contrato" varchar(20) PRIMARY KEY NOT NULL,
	"id_cliente" varchar(20) NOT NULL,
	"producto" varchar(100) NOT NULL,
	"entidad" varchar(100) NOT NULL,
	"codigo_ref" varchar(20) NOT NULL,
	"fecha_inicio" date NOT NULL,
	"estado" varchar(30) DEFAULT 'Activo' NOT NULL,
	"tipo_interes" varchar(80) NOT NULL,
	"periodicidad" varchar(60) NOT NULL,
	"cobro_fiscal" varchar(50) NOT NULL,
	"capital_inicial" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"ampliaciones" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"capital_hoy" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"interes_bruto_acum" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"neto_est_acum" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"prox_vencimiento" date,
	"est_prox_bruto" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "movimientos_liquidaciones" (
	"id_mov" varchar(20) PRIMARY KEY NOT NULL,
	"id_contrato" varchar(20) NOT NULL,
	"id_cliente" varchar(20) NOT NULL,
	"fecha_mov" date NOT NULL,
	"periodo" integer NOT NULL,
	"capital_base" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"interes_bruto" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"tipo_operacion" varchar(50) NOT NULL,
	"importe_rescate_bruto" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"retencion_practicada" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"impuesto_declarar" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"neto_estimado" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"notas_auditoria" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "usuarios_clientes" (
	"user_id" integer NOT NULL,
	"id_cliente" varchar(20) NOT NULL,
	CONSTRAINT "usuarios_clientes_user_id_id_cliente_pk" PRIMARY KEY("user_id","id_cliente")
);
--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP CONSTRAINT IF EXISTS "contratos_inversion_id_cliente_clientes_id_cliente_fk";--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD CONSTRAINT "contratos_inversion_id_cliente_clientes_id_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "public"."clientes"("id_cliente") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" DROP CONSTRAINT IF EXISTS "movimientos_liquidaciones_id_contrato_contratos_inversion_id_contrato_fk";--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD CONSTRAINT "movimientos_liquidaciones_id_contrato_contratos_inversion_id_contrato_fk" FOREIGN KEY ("id_contrato") REFERENCES "public"."contratos_inversion"("id_contrato") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" DROP CONSTRAINT IF EXISTS "movimientos_liquidaciones_id_cliente_clientes_id_cliente_fk";--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD CONSTRAINT "movimientos_liquidaciones_id_cliente_clientes_id_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "public"."clientes"("id_cliente") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_clientes" DROP CONSTRAINT IF EXISTS "usuarios_clientes_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD CONSTRAINT "usuarios_clientes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_clientes" DROP CONSTRAINT IF EXISTS "usuarios_clientes_id_cliente_clientes_id_cliente_fk";--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD CONSTRAINT "usuarios_clientes_id_cliente_clientes_id_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "public"."clientes"("id_cliente") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_contratos_cliente" ON "contratos_inversion" USING btree ("id_cliente");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_movimientos_contrato" ON "movimientos_liquidaciones" USING btree ("id_contrato");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_movimientos_cliente" ON "movimientos_liquidaciones" USING btree ("id_cliente");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_movimientos_fecha" ON "movimientos_liquidaciones" USING btree ("fecha_mov");