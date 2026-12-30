-- Columnas que sobraban tras la facturación (las calcula la vista a partir de los movimientos o ya estaban
-- normalizadas): resumen escrito a mano de clientes y contratos, estado y ampliaciones del contrato,
-- producto / entidad (→ id_producto → productos → companhia), tipo_interes / periodicidad (→ tasa_interes,
-- periodo_interes) y tipo_operacion (→ tipo_movimiento). Las vistas del informe las componen.
-- Además, los movimientos «previsto» no cuentan en el informe (ni los contratos cuya entrada es prevista).
DROP VIEW IF EXISTS "v_informe_clientes";--> statement-breakpoint
DROP VIEW IF EXISTS "v_informe_contratos";--> statement-breakpoint
DROP VIEW IF EXISTS "v_informe_movimientos";--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "capital_aportado_hist";--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "capital_vivo_hoy";--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "interes_bruto_2026";--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "retencion_2026";--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "impuesto_pendiente_2026";--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "neto_estimado_2026";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "producto";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "entidad";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "estado";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "tipo_interes";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "periodicidad";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "ampliaciones";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "capital_hoy";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "interes_bruto_acum";--> statement-breakpoint
ALTER TABLE "contratos_inversion" DROP COLUMN "neto_est_acum";--> statement-breakpoint
ALTER TABLE "movimientos_liquidaciones" DROP COLUMN "tipo_operacion";;
--> statement-breakpoint
-- Contratos previstos: su entrada (contrato, renovación, paso de producto) está prevista y no hay ninguna realizada.
CREATE OR REPLACE VIEW "v_contratos_previstos" AS
SELECT m.id_contrato
FROM movimientos_liquidaciones m
WHERE m.tipo_movimiento IN ('contrato', 'renovacion', 'paso_producto')
GROUP BY m.id_contrato
HAVING bool_and(m.estado_movimiento = 'previsto');
--> statement-breakpoint
CREATE VIEW "v_informe_movimientos" AS
SELECT
  m.id_mov,
  m.id_contrato,
  m.id_cliente,
  m.fecha_mov,
  m.periodo,
  m.capital_base,
  m.interes_bruto,
  CASE m.tipo_movimiento
    WHEN 'contrato' THEN 'Aportación inicial'
    WHEN 'ampliacion' THEN 'Ampliación'
    WHEN 'capitalizacion' THEN 'Capitalización'
    WHEN 'rescate_intereses' THEN 'Rescate intereses'
    WHEN 'rescate_capital' THEN 'Rescate capital'
    WHEN 'rescate_total' THEN 'Rescate total'
    WHEN 'renovacion' THEN 'Renovación'
    WHEN 'paso_producto' THEN 'Paso de producto'
    ELSE COALESCE(m.tipo_movimiento, '')
  END AS tipo_operacion,
  m.tipo_movimiento,
  m.importe_nuevo,
  m.importe_reinvertido,
  m.importe_rescate_bruto,
  m.retencion_practicada,
  m.impuesto_declarar,
  m.neto_estimado,
  m.notas_auditoria,
  concat_ws(' · ', COALESCE(NULLIF(c.nombre_inversion, ''), p."nombreProducto"), co.nombrecompanhia, NULLIF(c.cobro_fiscal, '')) AS inversion
FROM movimientos_liquidaciones m
JOIN contratos_inversion c ON c.id_contrato = m.id_contrato
LEFT JOIN productos p ON p.id = c.id_producto
LEFT JOIN companhia co ON co.id = p.comanhia
JOIN clientes cl ON cl.id_cliente = m.id_cliente
WHERE m.fecha_mov <= cl.fecha_corte
  AND m.estado_movimiento <> 'previsto'
  AND NOT (
    m.tipo_movimiento IN ('contrato', 'ampliacion', 'renovacion', 'paso_producto')
    AND m.interes_bruto = 0 AND m.importe_rescate_bruto = 0
  );
--> statement-breakpoint
CREATE VIEW "v_informe_contratos" AS
WITH mov AS (
  SELECT
    m.id_contrato,
    COUNT(*) FILTER (WHERE m.tipo_movimiento IN ('contrato', 'renovacion', 'paso_producto')) AS entradas_iniciales,
    COALESCE(SUM(m.importe_nuevo + m.importe_reinvertido) FILTER (WHERE m.tipo_movimiento IN ('contrato', 'ampliacion', 'renovacion', 'paso_producto')), 0) AS entradas,
    COALESCE(SUM(m.importe_nuevo) FILTER (WHERE m.tipo_movimiento IN ('contrato', 'ampliacion', 'renovacion', 'paso_producto')), 0) AS dinero_nuevo,
    COALESCE(SUM(m.importe_nuevo + m.importe_reinvertido) FILTER (WHERE m.tipo_movimiento = 'ampliacion'), 0) AS ampliaciones,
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
    AND m.estado_movimiento <> 'previsto'
  GROUP BY m.id_contrato
), base AS (
  SELECT
    c.id_contrato,
    c.id_cliente,
    COALESCE(p."nombreProducto", '') AS producto,
    COALESCE(co.nombrecompanhia, '') AS entidad,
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
    COALESCE(NULLIF(c.nombre_inversion, ''), p."nombreProducto", '') AS inversion,
    COALESCE(mov.entradas_iniciales, 0) AS entradas_iniciales,
    COALESCE(mov.entradas, 0) AS entradas,
    COALESCE(mov.dinero_nuevo, 0) AS dinero_nuevo_mov,
    COALESCE(mov.ampliaciones, 0) AS ampliaciones,
    COALESCE(mov.capitalizado, 0) AS capitalizado,
    COALESCE(mov.rescatado, 0) AS rescatado,
    COALESCE(mov.rescate_total, false) OR (c.fecha_baja IS NOT NULL AND c.fecha_baja <= cl.fecha_corte) AS finalizado,
    COALESCE(mov.interes_bruto_acum, 0) AS interes_bruto_acum,
    COALESCE(mov.retencion_acum, 0) AS retencion_acum,
    COALESCE(mov.neto_est_acum, 0) AS neto_est_acum,
    COALESCE(mov.interes_bruto_anio, 0) AS interes_bruto_anio,
    COALESCE(mov.retencion_anio, 0) AS retencion_anio,
    COALESCE(mov.impuesto_anio, 0) AS impuesto_anio,
    COALESCE(mov.neto_anio, 0) AS neto_anio
  FROM contratos_inversion c
  JOIN clientes cl ON cl.id_cliente = c.id_cliente
  LEFT JOIN productos p ON p.id = c.id_producto
  LEFT JOIN companhia co ON co.id = p.comanhia
  LEFT JOIN mov ON mov.id_contrato = c.id_contrato
  WHERE c.fecha_inicio <= cl.fecha_corte
    AND c.id_contrato NOT IN (SELECT id_contrato FROM v_contratos_previstos)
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
  -- Interés y periodicidad compuestos con tasa_interes y periodo_interes («2,25 %», «Mensual»).
  CASE WHEN tasa_interes IS NULL THEN ''
       ELSE replace(to_char(round(tasa_interes * 100, 2), 'FM9999990.00'), '.', ',') || ' %'
  END AS tipo_interes,
  CASE periodo_interes
    WHEN 'diario' THEN 'Diario'
    WHEN 'mensual' THEN 'Mensual'
    WHEN '45_dias' THEN 'Cada 45 días'
    WHEN 'trimestral' THEN 'Trimestral'
    WHEN 'semestral' THEN 'Semestral'
    WHEN 'anual' THEN 'Anual'
    ELSE COALESCE(periodo_interes, '')
  END AS periodicidad,
  cobro_fiscal,
  capital_inicial,
  ampliaciones,
  capital_inicial + ampliaciones AS capital_aportado,
  -- Dinero nuevo del cliente (sin lo reinvertido desde otro contrato); sin movimiento de entrada, la partida.
  dinero_nuevo_mov + CASE WHEN entradas_iniciales = 0 AND id_contrato_origen IS NULL THEN capital_inicial ELSE 0 END AS dinero_nuevo,
  interes_bruto_acum,
  retencion_acum,
  neto_est_acum,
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
FROM base;
--> statement-breakpoint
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
