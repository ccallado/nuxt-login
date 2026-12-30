-- productos.comanhia → companhia.id. En bases donde ya se añadió a mano desde el editor de tablas
-- (columna existente y clave foránea fk_productos_comanhia) no hace nada.
ALTER TABLE "productos" ADD COLUMN IF NOT EXISTS "comanhia" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f'
      AND c.conrelid = 'public.productos'::regclass
      AND c.confrelid = 'public.companhia'::regclass
      AND a.attname = 'comanhia'
  ) THEN
    ALTER TABLE "productos" ADD CONSTRAINT "productos_comanhia_companhia_id_fk" FOREIGN KEY ("comanhia") REFERENCES "public"."companhia"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
