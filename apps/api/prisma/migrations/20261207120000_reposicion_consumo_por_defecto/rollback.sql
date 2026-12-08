-- Reversa de 20261207120000_reposicion_consumo_por_defecto.
--
-- ⚠️ Se pierde la tela e impresora POR DEFECTO (queda la de la cabecera) y los datos de
-- FR-RE-0002. Las reimpresiones que todavía no tengan consumo asignado quedan sin tela ni
-- yardas: el CHECK anterior vuelve como NOT VALID y fallaría solo al modificarlas.
-- La vista conserva las columnas `tela` e `impresora` (CREATE OR REPLACE no quita columnas):
-- se vuelven vacías.

BEGIN;

CREATE OR REPLACE VIEW analitica.v_reposicion_defectos AS
 SELECT rd.id_reposicion_defecto,
    r.id_reposicion,
    op.id_empresa,
    r.fecha,
    (r.fecha AT TIME ZONE 'America/Guatemala'::text)::date AS fecha_dia,
    to_char((r.fecha AT TIME ZONE 'America/Guatemala'::text), 'YYYY-MM'::text) AS anio_mes,
    r.codigo_repo,
    r.tipo,
    op.codigo AS codigo_op,
    cli.nombre AS cliente,
    rd.orden,
    dep.nombre AS departamento,
    emp.nombres AS responsable,
    d.nombre AS defecto,
    d.categoria AS defecto_categoria,
    d.imputable_a,
    rd.yardas_papel,
    rd.yardas_tela,
    ar.codigo AS area,
    NULL::character varying(250) AS tela,
    NULL::character varying(20) AS impresora
   FROM costeo.reposicion_defecto rd
     JOIN costeo.reposicion r ON r.id_reposicion = rd.id_reposicion
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     LEFT JOIN recetas.clientes cli ON cli.id_cliente = op.id_cliente
     LEFT JOIN costeo.departamento dep ON dep.id_departamento = rd.id_departamento
     LEFT JOIN costeo.empleado emp ON emp.id_empleado = rd.id_empleado
     LEFT JOIN costeo.defecto d ON d.id_defecto = rd.id_defecto
     LEFT JOIN costeo.area_reposicion ar ON ar.id_area = r.id_area
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');

DROP TABLE costeo.equivalencia_hoja;
ALTER TABLE costeo.area_reposicion DROP COLUMN hoja_solicitudes;

ALTER TABLE costeo.reposicion DROP CONSTRAINT ck_reposicion_tipo_regla;
ALTER TABLE costeo.reposicion
  DROP COLUMN consumo_asignado_en,
  DROP COLUMN consumo_asignado_por,
  DROP COLUMN fecha_exportacion,
  DROP COLUMN prioridad_despacho,
  DROP COLUMN solicitante,
  DROP COLUMN solicitud_enviada_en;
ALTER TABLE costeo.reposicion
  ADD CONSTRAINT ck_reposicion_tipo_regla CHECK (
    CASE tipo
      WHEN 'MATERIALES' THEN
        id_impresora IS NULL
        AND id_tipo_papel IS NULL
        AND id_montaje_rollo IS NULL
        AND id_insumo_tela IS NULL
        AND yardas_papel = 0
        AND yardas_tela = 0
      WHEN 'REIMPRESION' THEN
        yardas_papel > 0
        AND id_insumo_tela IS NOT NULL
        AND yardas_tela >= 0
        AND (id_montaje_rollo IS NULL OR (id_impresora IS NOT NULL AND id_tipo_papel IS NOT NULL))
      ELSE false
    END
  ) NOT VALID;

ALTER TABLE costeo.reposicion_defecto
  DROP COLUMN id_insumo_tela,
  DROP COLUMN id_impresora,
  DROP COLUMN id_montaje_rollo,
  DROP COLUMN id_tipo_papel;

COMMIT;
