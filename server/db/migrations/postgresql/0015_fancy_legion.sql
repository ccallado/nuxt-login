ALTER TABLE "comisiones" ADD COLUMN "excluida" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "comisiones" ADD COLUMN "motivo_exclusion" varchar(200);