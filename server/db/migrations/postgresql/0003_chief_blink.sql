CREATE TABLE "companhia" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombrecompanhia" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tecnicos" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios_avanzados" (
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
ALTER TABLE "usuarios_avanzados" ADD CONSTRAINT "usuarios_avanzados_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" ADD CONSTRAINT "usuarios_avanzados_actualizado_por_users_id_fk" FOREIGN KEY ("actualizado_por") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;