-- Solo queda fecha_creacion: la antigua created_at / createdAt de las tablas auditadas pasa a fecha_creacion
-- (con el trigger de sellos desactivado, para conservar la fecha real de alta) y se borra.
-- user_sessions y bloqueos no tienen auditoría y mantienen su created_at.
-- Las vistas del informe dependen de esas tablas (v_informe_contratos usa c.*): se borran y se vuelven a crear
-- igual que en 0008.
DROP VIEW IF EXISTS "v_informe_clientes";--> statement-breakpoint
DROP VIEW IF EXISTS "v_informe_contratos";--> statement-breakpoint
DROP VIEW IF EXISTS "v_informe_movimientos";--> statement-breakpoint
ALTER TABLE "clientes" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "clientes" SET fecha_creacion = "created_at"::timestamptz WHERE "created_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "comisiones" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "comisiones" SET fecha_creacion = "created_at"::timestamptz WHERE "created_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "comisiones" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "contratos_inversion" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "contratos_inversion" SET fecha_creacion = "created_at"::timestamptz WHERE "created_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "contratos_inversion" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "facturas" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "facturas" SET fecha_creacion = "created_at"::timestamptz WHERE "created_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "facturas" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "movimientos_liquidaciones" SET fecha_creacion = "created_at"::timestamptz WHERE "created_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "pages" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "pages" SET fecha_creacion = "created_at"::timestamptz WHERE "created_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "propiedades" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "propiedades" SET fecha_creacion = "createdAt"::timestamptz WHERE "createdAt" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "propiedades" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "users" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "users" SET fecha_creacion = "createdAt"::timestamptz WHERE "createdAt" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "comisiones" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "facturas" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "pages" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "propiedades" DROP COLUMN "createdAt";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "createdAt";;--> statement-breakpoint
CREATE VIEW "v_informe_movimientos" AS
SELECT
  m.id_mov,
  m.id_contrato,
  m.id_cliente,
  m.fecha_mov,
  m.periodo,
  m.capital_base,
  m.interes_bruto,
  m.tipo_operacion,
  m.tipo_movimiento,
  m.importe_nuevo,
  m.importe_reinvertido,
  m.importe_rescate_bruto,
  m.retencion_practicada,
  m.impuesto_declarar,
  m.neto_estimado,
  m.notas_auditoria,
  concat_ws(' · ', COALESCE(NULLIF(c.nombre_inversion, ''), c.producto), c.entidad, NULLIF(c.cobro_fiscal, '')) AS inversion
FROM movimientos_liquidaciones m
JOIN contratos_inversion c ON c.id_contrato = m.id_contrato
JOIN clientes cl ON cl.id_cliente = m.id_cliente
WHERE m.fecha_mov <= cl.fecha_corte
  AND NOT (
    m.tipo_movimiento IN ('contrato', 'ampliacion', 'renovacion', 'paso_producto')
    AND m.interes_bruto = 0 AND m.importe_rescate_bruto = 0
  );--> statement-breakpoint
CREATE VIEW "v_informe_contratos" AS
WITH mov AS (
  SELECT
    m.id_contrato,
    COUNT(*) FILTER (WHERE m.tipo_movimiento IN ('contrato', 'renovacion', 'paso_producto')) AS entradas_iniciales,
    COALESCE(SUM(m.importe_nuevo + m.importe_reinvertido) FILTER (WHERE m.tipo_movimiento IN ('contrato', 'ampliacion', 'renovacion', 'paso_producto')), 0) AS entradas,
    COALESCE(SUM(m.importe_nuevo) FILTER (WHERE m.tipo_movimiento IN ('contrato', 'ampliacion', 'renovacion', 'paso_producto')), 0) AS dinero_nuevo,
    COALESCE(SUM(m.importe_nuevo + m.importe_reinvertido) FILTER (WHERE m.tipo_movimiento = 'ampliacion'), 0) AS ampliaciones,
    COUNT(*) FILTER (WHERE m.tipo_movimiento = 'ampliacion') AS n_ampliaciones,
    COALESCE(SUM(m.interes_bruto) FILTER (WHERE m.tipo_movimiento IN ('capitalizacion', 'rescate_capital')), 0) AS capitalizado,
    COALESCE(SUM(m.importe_rescate_bruto) FILTER (WHERE m.tipo_movimiento = 'rescate_capital'), 0) AS rescatado,
    BOOL_OR(m.tipo_movimiento = 'rescate_total') AS rescate_total,
    COALESCE(SUM(m.interes_bruto), 0) AS interes_bruto_acum,
    COALESCE(SUM(m.retencion_practicada), 0) AS retencion_acum,
    COALESCE(SUM(m.neto_estimado), 0) AS neto_est_acum,
    COALESCE(SUM(m.interes_bruto) FILTER (WHERE EXTRACT(YEAR FROM m.fecha_mov) = EXTRACT(YEAR FROM cl.fecha_corte)), 0) AS interes_bruto_anio,
    COALESCE(SUM(m.retencion_practicada) FILTER (WHERE EXTRACT(YEAR FROM m.fecha_mov) = EXTRACT(YEAR FROM cl.fecha_corte)), 0) AS retencion_anio,
    COALESCE(SUM(m.impuesto_declarar) FILTER (WHERE EXTRACT(YEAR FROM m.fecha_mov) = EXTRACT(YEAR FROM cl.fecha_corte)), 0) AS impuesto_anio,
    COALESCE(SUM(m.neto_estimado) FILTER (WHERE EXTRACT(YEAR FROM m.fecha_mov) = EXTRACT(YEAR FROM cl.fecha_corte)), 0) AS neto_anio
  FROM movimientos_liquidaciones m
  JOIN clientes cl ON cl.id_cliente = m.id_cliente
  WHERE m.fecha_mov <= cl.fecha_corte
  GROUP BY m.id_contrato
), base AS (
  SELECT
    c.*,
    cl.fecha_corte,
    COALESCE(NULLIF(c.nombre_inversion, ''), c.producto) AS inversion,
    COALESCE(mov.entradas_iniciales, 0) AS entradas_iniciales,
    COALESCE(mov.entradas, 0) AS entradas,
    COALESCE(mov.dinero_nuevo, 0) AS dinero_nuevo_mov,
    CASE WHEN COALESCE(mov.n_ampliaciones, 0) > 0 THEN mov.ampliaciones ELSE c.ampliaciones END AS ampliaciones_calc,
    COALESCE(mov.capitalizado, 0) AS capitalizado,
    COALESCE(mov.rescatado, 0) AS rescatado,
    COALESCE(mov.rescate_total, false) OR (c.fecha_baja IS NOT NULL AND c.fecha_baja <= cl.fecha_corte) AS finalizado,
    COALESCE(mov.interes_bruto_acum, 0) AS interes_bruto_acum_calc,
    COALESCE(mov.retencion_acum, 0) AS retencion_acum,
    COALESCE(mov.neto_est_acum, 0) AS neto_est_acum_calc,
    COALESCE(mov.interes_bruto_anio, 0) AS interes_bruto_anio,
    COALESCE(mov.retencion_anio, 0) AS retencion_anio,
    COALESCE(mov.impuesto_anio, 0) AS impuesto_anio,
    COALESCE(mov.neto_anio, 0) AS neto_anio
  FROM contratos_inversion c
  JOIN clientes cl ON cl.id_cliente = c.id_cliente
  LEFT JOIN mov ON mov.id_contrato = c.id_contrato
  WHERE c.fecha_inicio <= cl.fecha_corte
)
SELECT
  id_contrato,
  id_cliente,
  producto,
  inversion,
  entidad,
  codigo_ref,
  fecha_inicio,
  CASE WHEN finalizado THEN 'Finalizado' ELSE 'Activo' END AS estado,
  tipo_interes,
  periodicidad,
  cobro_fiscal,
  capital_inicial,
  ampliaciones_calc AS ampliaciones,
  capital_inicial + ampliaciones_calc AS capital_aportado,
  -- Dinero nuevo del cliente (sin lo reinvertido desde otro contrato); sin movimiento de entrada, la partida.
  dinero_nuevo_mov + CASE WHEN entradas_iniciales = 0 AND id_contrato_origen IS NULL THEN capital_inicial ELSE 0 END AS dinero_nuevo,
  interes_bruto_acum_calc AS interes_bruto_acum,
  retencion_acum,
  neto_est_acum_calc AS neto_est_acum,
  interes_bruto_anio,
  retencion_anio,
  impuesto_anio,
  neto_anio,
  CASE WHEN finalizado THEN 0
       ELSE ROUND(CASE WHEN entradas_iniciales = 0 THEN capital_inicial ELSE 0 END + entradas + capitalizado - rescatado, 2)
  END AS capital_hoy,
  prox_vencimiento,
  est_prox_bruto,
  fecha_baja
FROM base;--> statement-breakpoint
CREATE VIEW "v_informe_clientes" AS
SELECT
  cl.id_cliente,
  cl.titular_1,
  cl.titular_2,
  cl.estado_informe,
  cl.fecha_corte AS situacion_a,
  EXTRACT(YEAR FROM cl.fecha_corte)::int AS anio,
  COALESCE(SUM(c.capital_aportado), 0) AS capital_aportado,
  COALESCE(SUM(c.dinero_nuevo), 0) AS dinero_nuevo,
  COALESCE(SUM(c.capital_hoy), 0) AS capital_vivo,
  COALESCE(SUM(c.interes_bruto_acum), 0) AS interes_bruto_acum,
  COALESCE(SUM(c.interes_bruto_anio), 0) AS interes_bruto_anio,
  COALESCE(SUM(c.retencion_anio), 0) AS retencion_anio,
  COALESCE(SUM(c.impuesto_anio), 0) AS impuesto_pendiente_anio,
  COALESCE(SUM(c.neto_anio), 0) AS neto_estimado_anio
FROM clientes cl
LEFT JOIN v_informe_contratos c ON c.id_cliente = cl.id_cliente
GROUP BY cl.id_cliente, cl.titular_1, cl.titular_2, cl.estado_informe, cl.fecha_corte;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION auditoria_sello() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  u integer := auditoria_usuario();
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Un usuario de la aplicación crea con la fecha de ahora; la carga inicial (seed) y las importaciones,
    -- sin usuario, pueden traer la fecha de creación original.
    NEW.fecha_creacion := CASE WHEN u IS NULL THEN COALESCE(NEW.fecha_creacion, now()) ELSE now() END;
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
