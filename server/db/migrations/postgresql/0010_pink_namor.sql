CREATE TABLE "historial_cambios" (
	"id" serial PRIMARY KEY NOT NULL,
	"tabla" varchar(63) NOT NULL,
	"clave" text DEFAULT '' NOT NULL,
	"operacion" varchar(6) NOT NULL,
	"campo" varchar(63) NOT NULL,
	"valor_anterior" text,
	"valor_nuevo" text,
	"usuario_anterior" integer,
	"usuario_nuevo" integer,
	"fecha" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "comisiones" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "comisiones" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "comisiones" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "comisiones" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "master_roles" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "master_roles" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "master_roles" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "master_roles" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "navigation_menu" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "navigation_menu" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "navigation_menu" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "navigation_menu" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pagos_prescriptor" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "pagos_prescriptor" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "pagos_prescriptor" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "pagos_prescriptor" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "parametros_facturacion" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "parametros_facturacion" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "parametros_facturacion" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "parametros_facturacion" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prescriptores" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "prescriptores" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "prescriptores" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "prescriptores" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "propiedades" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "propiedades" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "propiedades" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "propiedades" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sap_object_fields" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "sap_object_fields" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "sap_object_fields" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "sap_object_fields" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sap_objects_master" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "sap_objects_master" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "sap_objects_master" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "sap_objects_master" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "companhia" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "companhia" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "companhia" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "companhia" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tecnicos" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "tecnicos" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "tecnicos" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "tecnicos" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users_to_roles" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "users_to_roles" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "users_to_roles" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "users_to_roles" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD COLUMN "creado_por" integer;--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD COLUMN "fecha_creacion" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD COLUMN "modificado_por" integer;--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD COLUMN "fecha_modificacion" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "idx_historial_registro" ON "historial_cambios" USING btree ("tabla","clave","fecha");--> statement-breakpoint
-- Auditoría de todas las tablas (columnas en server/db/auditoria.ts).
-- El usuario lo pone la aplicación con set_config('app.usuario_id', id, true) dentro de la transacción de la
-- modificación (conUsuario en server/utils/bloqueos.ts). Sin él, NULL = «sistema».

-- Columnas que no cuentan como modificación del registro ni se guardan en el histórico (sellos técnicos).
CREATE OR REPLACE FUNCTION auditoria_columnas_ignoradas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['creado_por', 'fecha_creacion', 'modificado_por', 'fecha_modificacion',
    'createdAt', 'created_at', 'modifiedAt', 'modified_at', 'updatedAt', 'updated_at',
    'auth_updated_at', 'fecha_actualizacion']
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION auditoria_usuario() RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.usuario_id', true), '')::integer
$$;
--> statement-breakpoint
-- Sellos: al crear, creado_por y fecha_creacion (y nada de modificación); al modificar de verdad,
-- modificado_por y fecha_modificacion. Los datos de creación no se pueden cambiar.
CREATE OR REPLACE FUNCTION auditoria_sello() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  u integer := auditoria_usuario();
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.fecha_creacion := now();
    NEW.creado_por := COALESCE(u, NEW.creado_por);
    NEW.fecha_modificacion := NULL;
    NEW.modificado_por := NULL;
    RETURN NEW;
  END IF;

  NEW.fecha_creacion := OLD.fecha_creacion;
  NEW.creado_por := OLD.creado_por;
  IF (to_jsonb(NEW) - auditoria_columnas_ignoradas()) = (to_jsonb(OLD) - auditoria_columnas_ignoradas()) THEN
    NEW.fecha_modificacion := OLD.fecha_modificacion;
    NEW.modificado_por := OLD.modificado_por;
    RETURN NEW;
  END IF;
  NEW.fecha_modificacion := now();
  NEW.modificado_por := CASE
    WHEN u IS NOT NULL THEN u
    WHEN NEW.modificado_por IS DISTINCT FROM OLD.modificado_por THEN NEW.modificado_por
  END;
  RETURN NEW;
END
$$;
--> statement-breakpoint
-- Histórico: una fila por campo que cambia. Los argumentos del trigger son las columnas de la clave primaria.
CREATE OR REPLACE FUNCTION auditoria_historial() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  viejo jsonb;
  nuevo jsonb;
  clave text;
  operacion text;
  usuario_anterior integer;
  usuario_nuevo integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN viejo := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN nuevo := to_jsonb(NEW); END IF;

  SELECT COALESCE(string_agg(COALESCE(nuevo, viejo) ->> col, '|' ORDER BY ord), '') INTO clave
  FROM unnest(TG_ARGV) WITH ORDINALITY AS pk(col, ord);

  IF TG_OP = 'INSERT' THEN
    operacion := 'alta';
    usuario_nuevo := (nuevo ->> 'creado_por')::integer;
  ELSE
    usuario_anterior := COALESCE((viejo ->> 'modificado_por')::integer, (viejo ->> 'creado_por')::integer);
    IF TG_OP = 'UPDATE' THEN
      operacion := 'cambio';
      usuario_nuevo := (nuevo ->> 'modificado_por')::integer;
    ELSE
      operacion := 'baja';
      usuario_nuevo := auditoria_usuario();
    END IF;
  END IF;

  INSERT INTO historial_cambios (tabla, clave, operacion, campo, valor_anterior, valor_nuevo, usuario_anterior, usuario_nuevo)
  SELECT TG_TABLE_NAME, clave, operacion, campo,
    CASE WHEN campo ~* '(password|token|secret)' AND viejo ->> campo IS NOT NULL THEN '***' ELSE viejo ->> campo END,
    CASE WHEN campo ~* '(password|token|secret)' AND nuevo ->> campo IS NOT NULL THEN '***' ELSE nuevo ->> campo END,
    usuario_anterior, usuario_nuevo
  FROM jsonb_object_keys(COALESCE(nuevo, viejo)) AS campo
  WHERE NOT (campo = ANY (auditoria_columnas_ignoradas()))
    AND (viejo ->> campo) IS DISTINCT FROM (nuevo ->> campo);
  RETURN NULL;
END
$$;
--> statement-breakpoint
-- Pone los triggers en todas las tablas con las cuatro columnas de auditoría (se puede repetir sin problema:
-- lo llaman esta migración, las de las tablas nuevas del generador y el arranque en producción).
-- comisiones no guarda histórico: sus líneas se borran y se recalculan enteras en cada recálculo.
CREATE OR REPLACE FUNCTION auditar_tablas() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  t record;
  argumentos text;
  total integer := 0;
BEGIN
  FOR t IN
    SELECT c.oid, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND (SELECT count(*) FROM pg_attribute a
           WHERE a.attrelid = c.oid AND NOT a.attisdropped
             AND a.attname IN ('creado_por', 'fecha_creacion', 'modificado_por', 'fecha_modificacion')) = 4
  LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER auditoria_sello BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION auditoria_sello()', t.relname);

    IF t.relname NOT IN ('comisiones', 'historial_cambios') THEN
      SELECT COALESCE(string_agg(quote_literal(a.attname), ', ' ORDER BY k.ord), '') INTO argumentos
      FROM pg_index i
      CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
      WHERE i.indrelid = t.oid AND i.indisprimary;
      EXECUTE format('CREATE OR REPLACE TRIGGER auditoria_historial AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditoria_historial(%s)', t.relname, argumentos);
    END IF;
    total := total + 1;
  END LOOP;
  RETURN total;
END
$$;
--> statement-breakpoint
SELECT auditar_tablas();
