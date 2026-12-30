ALTER TABLE "historial_cambios" ALTER COLUMN "operacion" SET DATA TYPE varchar(20);--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "empresas" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "empresas" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "pagos_prescriptor" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pagos_prescriptor" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "prescriptores" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prescriptores" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "propiedades" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "propiedades" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "companhia" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "companhia" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "borrado_por" integer;--> statement-breakpoint
ALTER TABLE "tecnicos" ADD COLUMN "fecha_borrado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tecnicos" ADD COLUMN "borrado_por" integer;
--> statement-breakpoint
-- Borrado lógico: el histórico distingue la marca para borrar (baja), la recuperación y el borrado definitivo
-- (eliminacion) de un registro marcado. borrado_por no se guarda aparte: el usuario ya va en usuario_nuevo.
CREATE OR REPLACE FUNCTION auditoria_columnas_ignoradas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['creado_por', 'fecha_creacion', 'modificado_por', 'fecha_modificacion',
    'createdAt', 'created_at', 'modifiedAt', 'modified_at', 'updatedAt', 'updated_at',
    'auth_updated_at', 'fecha_actualizacion', 'borrado_por']
$$;
--> statement-breakpoint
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
      operacion := CASE
        WHEN viejo ->> 'fecha_borrado' IS NULL AND nuevo ->> 'fecha_borrado' IS NOT NULL THEN 'baja'
        WHEN viejo ->> 'fecha_borrado' IS NOT NULL AND nuevo ->> 'fecha_borrado' IS NULL THEN 'recuperacion'
        ELSE 'cambio'
      END;
      usuario_nuevo := (nuevo ->> 'modificado_por')::integer;
    ELSE
      -- En las tablas con borrado lógico, un DELETE es el borrado definitivo de un registro ya marcado.
      operacion := CASE WHEN viejo ? 'fecha_borrado' THEN 'eliminacion' ELSE 'baja' END;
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
-- Las vistas del informe no cuentan lo marcado para borrar (clientes, contratos ni movimientos).
CREATE OR REPLACE VIEW v_contratos_previstos AS
 SELECT id_contrato
   FROM movimientos_liquidaciones m
  WHERE fecha_borrado IS NULL AND tipo_movimiento::text = ANY (ARRAY['contrato'::character varying, 'renovacion'::character varying, 'paso_producto'::character varying]::text[])
  GROUP BY id_contrato
 HAVING bool_and(estado_movimiento::text = 'previsto'::text);
--> statement-breakpoint
CREATE OR REPLACE VIEW v_informe_movimientos AS
 SELECT m.id_mov,
    m.id_contrato,
    m.id_cliente,
    m.fecha_mov,
    m.periodo,
    m.capital_base,
    m.interes_bruto,
        CASE m.tipo_movimiento
            WHEN 'contrato'::text THEN 'Aportación inicial'::character varying
            WHEN 'ampliacion'::text THEN 'Ampliación'::character varying
            WHEN 'capitalizacion'::text THEN 'Capitalización'::character varying
            WHEN 'rescate_intereses'::text THEN 'Rescate intereses'::character varying
            WHEN 'rescate_capital'::text THEN 'Rescate capital'::character varying
            WHEN 'rescate_total'::text THEN 'Rescate total'::character varying
            WHEN 'renovacion'::text THEN 'Renovación'::character varying
            WHEN 'paso_producto'::text THEN 'Paso de producto'::character varying
            ELSE COALESCE(m.tipo_movimiento, ''::character varying)
        END AS tipo_operacion,
    m.tipo_movimiento,
    m.importe_nuevo,
    m.importe_reinvertido,
    m.importe_rescate_bruto,
    m.retencion_practicada,
    m.impuesto_declarar,
    m.neto_estimado,
    m.notas_auditoria,
    concat_ws(' · '::text, COALESCE(NULLIF(c.nombre_inversion::text, ''::text), p."nombreProducto"), co.nombrecompanhia, NULLIF(c.cobro_fiscal::text, ''::text)) AS inversion
   FROM movimientos_liquidaciones m
     JOIN contratos_inversion c ON c.id_contrato::text = m.id_contrato::text
     LEFT JOIN productos p ON p.id = c.id_producto
     LEFT JOIN companhia co ON co.id = p.comanhia
     JOIN clientes cl ON cl.id_cliente::text = m.id_cliente::text
  WHERE m.fecha_borrado IS NULL AND c.fecha_borrado IS NULL AND cl.fecha_borrado IS NULL AND m.fecha_mov <= cl.fecha_corte AND m.estado_movimiento::text <> 'previsto'::text AND NOT ((m.tipo_movimiento::text = ANY (ARRAY['contrato'::character varying, 'ampliacion'::character varying, 'renovacion'::character varying, 'paso_producto'::character varying]::text[])) AND m.interes_bruto = 0::numeric AND m.importe_rescate_bruto = 0::numeric);
--> statement-breakpoint
CREATE OR REPLACE VIEW v_informe_contratos AS
 WITH mov AS (
         SELECT m.id_contrato,
            count(*) FILTER (WHERE m.tipo_movimiento::text = ANY (ARRAY['contrato'::character varying, 'renovacion'::character varying, 'paso_producto'::character varying]::text[])) AS entradas_iniciales,
            COALESCE(sum(m.importe_nuevo + m.importe_reinvertido) FILTER (WHERE m.tipo_movimiento::text = ANY (ARRAY['contrato'::character varying, 'ampliacion'::character varying, 'renovacion'::character varying, 'paso_producto'::character varying]::text[])), 0::numeric) AS entradas,
            COALESCE(sum(m.importe_nuevo) FILTER (WHERE m.tipo_movimiento::text = ANY (ARRAY['contrato'::character varying, 'ampliacion'::character varying, 'renovacion'::character varying, 'paso_producto'::character varying]::text[])), 0::numeric) AS dinero_nuevo,
            COALESCE(sum(m.importe_nuevo + m.importe_reinvertido) FILTER (WHERE m.tipo_movimiento::text = 'ampliacion'::text), 0::numeric) AS ampliaciones,
            COALESCE(sum(m.interes_bruto) FILTER (WHERE m.tipo_movimiento::text = ANY (ARRAY['capitalizacion'::character varying, 'rescate_capital'::character varying]::text[])), 0::numeric) AS capitalizado,
            COALESCE(sum(m.importe_rescate_bruto) FILTER (WHERE m.tipo_movimiento::text = 'rescate_capital'::text), 0::numeric) AS rescatado,
            bool_or(m.tipo_movimiento::text = 'rescate_total'::text) AS rescate_total,
            COALESCE(sum(m.interes_bruto), 0::numeric) AS interes_bruto_acum,
            COALESCE(sum(m.retencion_practicada), 0::numeric) AS retencion_acum,
            COALESCE(sum(m.neto_estimado), 0::numeric) AS neto_est_acum,
            COALESCE(sum(m.interes_bruto) FILTER (WHERE EXTRACT(year FROM m.fecha_mov) = EXTRACT(year FROM cl.fecha_corte)), 0::numeric) AS interes_bruto_anio,
            COALESCE(sum(m.retencion_practicada) FILTER (WHERE EXTRACT(year FROM m.fecha_mov) = EXTRACT(year FROM cl.fecha_corte)), 0::numeric) AS retencion_anio,
            COALESCE(sum(m.impuesto_declarar) FILTER (WHERE EXTRACT(year FROM m.fecha_mov) = EXTRACT(year FROM cl.fecha_corte)), 0::numeric) AS impuesto_anio,
            COALESCE(sum(m.neto_estimado) FILTER (WHERE EXTRACT(year FROM m.fecha_mov) = EXTRACT(year FROM cl.fecha_corte)), 0::numeric) AS neto_anio
           FROM movimientos_liquidaciones m
             JOIN clientes cl ON cl.id_cliente::text = m.id_cliente::text
          WHERE m.fecha_borrado IS NULL AND m.fecha_mov <= cl.fecha_corte AND m.estado_movimiento::text <> 'previsto'::text
          GROUP BY m.id_contrato
        ), base AS (
         SELECT c.id_contrato,
            c.id_cliente,
            COALESCE(p."nombreProducto", ''::text) AS producto,
            COALESCE(co.nombrecompanhia, ''::text) AS entidad,
            c.codigo_ref,
            c.fecha_inicio,
            c.cobro_fiscal,
            c.capital_inicial,
            c.prox_vencimiento,
            c.est_prox_bruto,
            c.fecha_baja,
            c.id_contrato_origen,
            c.tasa_interes,
            c.periodo_interes,
            cl.fecha_corte,
            COALESCE(NULLIF(c.nombre_inversion::text, ''::text), p."nombreProducto", ''::text) AS inversion,
            COALESCE(mov.entradas_iniciales, 0::bigint) AS entradas_iniciales,
            COALESCE(mov.entradas, 0::numeric) AS entradas,
            COALESCE(mov.dinero_nuevo, 0::numeric) AS dinero_nuevo_mov,
            COALESCE(mov.ampliaciones, 0::numeric) AS ampliaciones,
            COALESCE(mov.capitalizado, 0::numeric) AS capitalizado,
            COALESCE(mov.rescatado, 0::numeric) AS rescatado,
            COALESCE(mov.rescate_total, false) OR c.fecha_baja IS NOT NULL AND c.fecha_baja <= cl.fecha_corte AS finalizado,
            COALESCE(mov.interes_bruto_acum, 0::numeric) AS interes_bruto_acum,
            COALESCE(mov.retencion_acum, 0::numeric) AS retencion_acum,
            COALESCE(mov.neto_est_acum, 0::numeric) AS neto_est_acum,
            COALESCE(mov.interes_bruto_anio, 0::numeric) AS interes_bruto_anio,
            COALESCE(mov.retencion_anio, 0::numeric) AS retencion_anio,
            COALESCE(mov.impuesto_anio, 0::numeric) AS impuesto_anio,
            COALESCE(mov.neto_anio, 0::numeric) AS neto_anio
           FROM contratos_inversion c
             JOIN clientes cl ON cl.id_cliente::text = c.id_cliente::text
             LEFT JOIN productos p ON p.id = c.id_producto
             LEFT JOIN companhia co ON co.id = p.comanhia
             LEFT JOIN mov ON mov.id_contrato::text = c.id_contrato::text
          WHERE c.fecha_borrado IS NULL AND cl.fecha_borrado IS NULL AND c.fecha_inicio <= cl.fecha_corte AND NOT (c.id_contrato::text IN ( SELECT v_contratos_previstos.id_contrato
                   FROM v_contratos_previstos))
        )
 SELECT id_contrato,
    id_cliente,
    producto,
    inversion,
    entidad,
    codigo_ref,
    fecha_inicio,
        CASE
            WHEN finalizado THEN 'Finalizado'::text
            ELSE 'Activo'::text
        END AS estado,
        CASE
            WHEN tasa_interes IS NULL THEN ''::text
            ELSE replace(to_char(round(tasa_interes * 100::numeric, 2), 'FM9999990.00'::text), '.'::text, ','::text) || ' %'::text
        END AS tipo_interes,
        CASE periodo_interes
            WHEN 'diario'::text THEN 'Diario'::character varying
            WHEN 'mensual'::text THEN 'Mensual'::character varying
            WHEN '45_dias'::text THEN 'Cada 45 días'::character varying
            WHEN 'trimestral'::text THEN 'Trimestral'::character varying
            WHEN 'semestral'::text THEN 'Semestral'::character varying
            WHEN 'anual'::text THEN 'Anual'::character varying
            ELSE COALESCE(periodo_interes, ''::character varying)
        END AS periodicidad,
    cobro_fiscal,
    capital_inicial,
    ampliaciones,
    capital_inicial + ampliaciones AS capital_aportado,
    dinero_nuevo_mov +
        CASE
            WHEN entradas_iniciales = 0 AND id_contrato_origen IS NULL THEN capital_inicial
            ELSE 0::numeric
        END AS dinero_nuevo,
    interes_bruto_acum,
    retencion_acum,
    neto_est_acum,
    interes_bruto_anio,
    retencion_anio,
    impuesto_anio,
    neto_anio,
        CASE
            WHEN finalizado THEN 0::numeric
            ELSE round(
            CASE
                WHEN entradas_iniciales = 0 THEN capital_inicial
                ELSE 0::numeric
            END + entradas + capitalizado - rescatado, 2)
        END AS capital_hoy,
    prox_vencimiento,
    est_prox_bruto,
    fecha_baja
   FROM base;
--> statement-breakpoint
CREATE OR REPLACE VIEW v_informe_clientes AS
 SELECT cl.id_cliente,
    cl.titular_1,
    cl.titular_2,
    cl.estado_informe,
    cl.fecha_corte AS situacion_a,
    EXTRACT(year FROM cl.fecha_corte)::integer AS anio,
    COALESCE(sum(c.capital_aportado), 0::numeric) AS capital_aportado,
    COALESCE(sum(c.dinero_nuevo), 0::numeric) AS dinero_nuevo,
    COALESCE(sum(c.capital_hoy), 0::numeric) AS capital_vivo,
    COALESCE(sum(c.interes_bruto_acum), 0::numeric) AS interes_bruto_acum,
    COALESCE(sum(c.interes_bruto_anio), 0::numeric) AS interes_bruto_anio,
    COALESCE(sum(c.retencion_anio), 0::numeric) AS retencion_anio,
    COALESCE(sum(c.impuesto_anio), 0::numeric) AS impuesto_pendiente_anio,
    COALESCE(sum(c.neto_anio), 0::numeric) AS neto_estimado_anio
   FROM clientes cl
     LEFT JOIN v_informe_contratos c ON c.id_cliente::text = cl.id_cliente::text
  WHERE cl.fecha_borrado IS NULL
  GROUP BY cl.id_cliente, cl.titular_1, cl.titular_2, cl.estado_informe, cl.fecha_corte;
