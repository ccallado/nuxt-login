-- Vistas de los informes de inversiones (/informe y /informe-inversiones). Calculan la situación de cada contrato y
-- cliente a partir de los movimientos hasta hoy, en lugar de las columnas de resumen escritas a mano
-- (clientes.capital_vivo_hoy, contratos_inversion.capital_hoy, interes_bruto_acum…), que no se actualizan solas.
--
-- Capital de un contrato hoy:
--   partida inicial (capital_inicial si no hay movimiento de entrada) + entradas (contrato, ampliación, renovación,
--   paso de producto: dinero nuevo + reinvertido) + intereses capitalizados (capitalización y rescate de capital,
--   que capitaliza el periodo y saca el importe rescatado) − importes rescatados; 0 tras un rescate total o la baja.
-- Dinero aportado por el cliente: el dinero nuevo de las entradas (lo reinvertido de otro contrato no se cuenta dos veces).
DROP VIEW IF EXISTS "v_informe_clientes";--> statement-breakpoint
DROP VIEW IF EXISTS "v_informe_contratos";--> statement-breakpoint
DROP VIEW IF EXISTS "v_informe_movimientos";--> statement-breakpoint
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
WHERE m.fecha_mov <= CURRENT_DATE;--> statement-breakpoint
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
    COALESCE(SUM(m.neto_estimado), 0) AS neto_est_acum
  FROM movimientos_liquidaciones m
  WHERE m.fecha_mov <= CURRENT_DATE
  GROUP BY m.id_contrato
), base AS (
  SELECT
    c.*,
    COALESCE(NULLIF(c.nombre_inversion, ''), c.producto) AS inversion,
    COALESCE(mov.entradas_iniciales, 0) AS entradas_iniciales,
    COALESCE(mov.entradas, 0) AS entradas,
    COALESCE(mov.dinero_nuevo, 0) AS dinero_nuevo_mov,
    CASE WHEN COALESCE(mov.n_ampliaciones, 0) > 0 THEN mov.ampliaciones ELSE c.ampliaciones END AS ampliaciones_calc,
    COALESCE(mov.capitalizado, 0) AS capitalizado,
    COALESCE(mov.rescatado, 0) AS rescatado,
    COALESCE(mov.rescate_total, false) OR (c.fecha_baja IS NOT NULL AND c.fecha_baja <= CURRENT_DATE) AS finalizado,
    COALESCE(mov.interes_bruto_acum, 0) AS interes_bruto_acum_calc,
    COALESCE(mov.retencion_acum, 0) AS retencion_acum,
    COALESCE(mov.neto_est_acum, 0) AS neto_est_acum_calc
  FROM contratos_inversion c
  LEFT JOIN mov ON mov.id_contrato = c.id_contrato
  WHERE c.fecha_inicio <= CURRENT_DATE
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
  -- Sin movimiento de entrada, la partida inicial cuenta como dinero nuevo (salvo que venga de otro contrato).
  dinero_nuevo_mov + CASE WHEN entradas_iniciales = 0 AND id_contrato_origen IS NULL THEN capital_inicial ELSE 0 END AS dinero_nuevo,
  interes_bruto_acum_calc AS interes_bruto_acum,
  retencion_acum,
  neto_est_acum_calc AS neto_est_acum,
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
  CURRENT_DATE AS situacion_a,
  EXTRACT(YEAR FROM CURRENT_DATE)::int AS anio,
  COALESCE((SELECT SUM(c.dinero_nuevo) FROM v_informe_contratos c WHERE c.id_cliente = cl.id_cliente), 0) AS capital_aportado,
  COALESCE((SELECT SUM(c.capital_hoy) FROM v_informe_contratos c WHERE c.id_cliente = cl.id_cliente), 0) AS capital_vivo,
  COALESCE((SELECT SUM(c.interes_bruto_acum) FROM v_informe_contratos c WHERE c.id_cliente = cl.id_cliente), 0) AS interes_bruto_acum,
  COALESCE(a.interes_bruto, 0) AS interes_bruto_anio,
  COALESCE(a.retencion, 0) AS retencion_anio,
  COALESCE(a.impuesto, 0) AS impuesto_pendiente_anio,
  COALESCE(a.neto, 0) AS neto_estimado_anio
FROM clientes cl
LEFT JOIN (
  SELECT
    id_cliente,
    SUM(interes_bruto) AS interes_bruto,
    SUM(retencion_practicada) AS retencion,
    SUM(impuesto_declarar) AS impuesto,
    SUM(neto_estimado) AS neto
  FROM movimientos_liquidaciones
  WHERE fecha_mov <= CURRENT_DATE AND EXTRACT(YEAR FROM fecha_mov) = EXTRACT(YEAR FROM CURRENT_DATE)
  GROUP BY id_cliente
) a ON a.id_cliente = cl.id_cliente;
