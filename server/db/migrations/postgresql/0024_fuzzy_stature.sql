CREATE TABLE "tecnicos" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pacientes" RENAME COLUMN "Direccion" TO "direccion";