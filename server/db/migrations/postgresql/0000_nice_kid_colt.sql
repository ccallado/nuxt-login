-- Migración idempotente: las migraciones se rehicieron desde cero (antes eran 0000_big_nicolaos … 0025_navigation_menu_editor).
-- Una base de datos que ya tenía aplicadas las antiguas tiene estas tablas y restricciones con la misma definición,
-- así que aquí solo se crea lo que falta (IF NOT EXISTS) y cada clave foránea se borra y se vuelve a crear igual.
-- NuxtHub divide el archivo por ';' y no admite bloques DO $$ … $$: por eso no se usan.
CREATE TABLE IF NOT EXISTS "account" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"provider" text NOT NULL,
	"providerAccountId" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	CONSTRAINT "unique_prov_provaccount" UNIQUE("provider","providerAccountId")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "master_roles" (
	"name" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	"authorizations" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "navigation_menu" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "navigation_menu_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"etiqueta" text NOT NULL,
	"icon" text,
	"direccion" text,
	"obj_req" text,
	"act_req" text,
	"var_req" text,
	"parent_id" integer,
	"is_group_two" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pacientes" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"edad" integer,
	"direccion" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(255) NOT NULL,
	"title" varchar(255) NOT NULL,
	"meta" jsonb,
	"content" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pages_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "propiedades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"calle" text NOT NULL,
	"numero" text,
	"escalera" text,
	"planta" text,
	"letra" text,
	"descripcion" text NOT NULL,
	"propietarioId" integer NOT NULL,
	"datos_dinamicos" jsonb DEFAULT '{}'::jsonb,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"creadaPorId" integer NOT NULL,
	"modifiedAt" timestamp DEFAULT now() NOT NULL,
	"modificadoPorId" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sap_object_fields" (
	"object_name" text NOT NULL,
	"field_name" text NOT NULL,
	"description" text NOT NULL,
	CONSTRAINT "sap_object_fields_object_name_field_name_pk" PRIMARY KEY("object_name","field_name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sap_objects_master" (
	"object_name" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tecnicos" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"device" text NOT NULL,
	"ip_address" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"modified_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"password" text,
	"avatar" text,
	"nombre" text DEFAULT 'vacío' NOT NULL,
	"bio" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"modifiedAt" timestamp DEFAULT now() NOT NULL,
	"auth_updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users_to_roles" (
	"user_id" integer NOT NULL,
	"role_name" text NOT NULL,
	CONSTRAINT "users_to_roles_user_id_role_name_pk" PRIMARY KEY("user_id","role_name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "usuarios_avanzados" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"email" text NOT NULL,
	"password" text,
	"avatar" text,
	"nombre_real" text NOT NULL,
	"biografia" text,
	"fecha_creacion" timestamp DEFAULT now() NOT NULL,
	"fecha_actualizacion" timestamp DEFAULT now() NOT NULL,
	"estado" text DEFAULT 'activo' NOT NULL,
	"nivel_acceso" integer DEFAULT 1 NOT NULL,
	"roles_sap" text NOT NULL,
	"metadatos_sap" jsonb,
	"ultimo_inicio_sesion" timestamp DEFAULT now() NOT NULL,
	"cantidad_sesiones" integer DEFAULT 0 NOT NULL,
	"creado_por" integer,
	"actualizado_por" integer,
	"metadata" jsonb,
	CONSTRAINT "usuarios_avanzados_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "account" DROP CONSTRAINT IF EXISTS "account_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propiedades" DROP CONSTRAINT IF EXISTS "propiedades_propietarioId_users_id_fk";--> statement-breakpoint
ALTER TABLE "propiedades" ADD CONSTRAINT "propiedades_propietarioId_users_id_fk" FOREIGN KEY ("propietarioId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propiedades" DROP CONSTRAINT IF EXISTS "propiedades_creadaPorId_users_id_fk";--> statement-breakpoint
ALTER TABLE "propiedades" ADD CONSTRAINT "propiedades_creadaPorId_users_id_fk" FOREIGN KEY ("creadaPorId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propiedades" DROP CONSTRAINT IF EXISTS "propiedades_modificadoPorId_users_id_fk";--> statement-breakpoint
ALTER TABLE "propiedades" ADD CONSTRAINT "propiedades_modificadoPorId_users_id_fk" FOREIGN KEY ("modificadoPorId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sap_object_fields" DROP CONSTRAINT IF EXISTS "sap_object_fields_object_name_sap_objects_master_object_name_fk";--> statement-breakpoint
ALTER TABLE "sap_object_fields" ADD CONSTRAINT "sap_object_fields_object_name_sap_objects_master_object_name_fk" FOREIGN KEY ("object_name") REFERENCES "public"."sap_objects_master"("object_name") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" DROP CONSTRAINT IF EXISTS "user_sessions_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users_to_roles" DROP CONSTRAINT IF EXISTS "users_to_roles_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "users_to_roles" ADD CONSTRAINT "users_to_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users_to_roles" DROP CONSTRAINT IF EXISTS "users_to_roles_role_name_master_roles_name_fk";--> statement-breakpoint
ALTER TABLE "users_to_roles" ADD CONSTRAINT "users_to_roles_role_name_master_roles_name_fk" FOREIGN KEY ("role_name") REFERENCES "public"."master_roles"("name") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" DROP CONSTRAINT IF EXISTS "usuarios_avanzados_creado_por_users_id_fk";--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" ADD CONSTRAINT "usuarios_avanzados_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" DROP CONSTRAINT IF EXISTS "usuarios_avanzados_actualizado_por_users_id_fk";--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" ADD CONSTRAINT "usuarios_avanzados_actualizado_por_users_id_fk" FOREIGN KEY ("actualizado_por") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;