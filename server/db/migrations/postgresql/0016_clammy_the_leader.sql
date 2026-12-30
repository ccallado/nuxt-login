CREATE TABLE "empresas" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" varchar(150) NOT NULL,
	"nif" varchar(20),
	"direccion" varchar(200),
	"localidad" varchar(100),
	"codigo_postal" varchar(10),
	"provincia" varchar(100),
	"telefono" varchar(30),
	"email" varchar(150),
	"iban" varchar(40),
	"titular_cuenta" varchar(150),
	"forma_pago" varchar(60) DEFAULT 'Transferencia',
	"logo" text,
	"concepto_factura" text,
	"es_emisora" boolean DEFAULT false NOT NULL,
	"id_companhia" integer,
	"notas" text,
	"creado_por" integer,
	"fecha_creacion" timestamp with time zone DEFAULT now(),
	"modificado_por" integer,
	"fecha_modificacion" timestamp with time zone,
	CONSTRAINT "empresas_id_companhia_unique" UNIQUE("id_companhia")
);
--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "referencia_compania" varchar(40);--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "id_empresa" integer;--> statement-breakpoint
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_id_companhia_companhia_id_fk" FOREIGN KEY ("id_companhia") REFERENCES "public"."companhia"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_id_empresa_empresas_id_fk" FOREIGN KEY ("id_empresa") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
COMMENT ON COLUMN "empresas"."id_companhia" IS 'nombrecompanhia';--> statement-breakpoint
SELECT auditar_tablas();