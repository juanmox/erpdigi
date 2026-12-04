-- Revierte 20261202120000_reposicion_area.
--
-- ⚠️ Se PIERDE el área que se haya registrado en las reposiciones (la columna se borra). Si hay
-- que conservarla, respaldar antes: SELECT id_reposicion, id_area FROM costeo.reposicion
-- WHERE id_area IS NOT NULL.
--
-- Las vistas no pueden quitar una columna con CREATE OR REPLACE: se borran y se recrean sin `area`
-- (ninguna otra vista depende de ellas) y se les vuelve a dar lectura a bi_lector, porque al
-- borrarlas se pierden sus permisos.

DROP VIEW IF EXISTS analitica.v_reposicion_tiempos;
DROP VIEW IF EXISTS analitica.v_reposicion_prendas;
DROP VIEW IF EXISTS analitica.v_reposicion_defectos;
DROP VIEW IF EXISTS analitica.v_reposiciones;

DROP INDEX IF EXISTS costeo.idx_reposicion_area;
ALTER TABLE costeo.reposicion DROP COLUMN IF EXISTS id_area;
DROP TABLE IF EXISTS costeo.area_reposicion;

CREATE VIEW analitica.v_reposiciones AS
 SELECT r.id_reposicion,
    op.id_empresa,
    r.fecha,
    (r.fecha AT TIME ZONE 'America/Guatemala'::text)::date AS fecha_dia,
    to_char((r.fecha AT TIME ZONE 'America/Guatemala'::text), 'YYYY-MM'::text) AS anio_mes,
    r.codigo_repo,
    r.tipo,
    op.codigo AS codigo_op,
    cli.nombre AS cliente,
    ( SELECT string_agg(DISTINCT COALESCE(es.nombre, es_op.nombre)::text, ', '::text ORDER BY (COALESCE(es.nombre, es_op.nombre)::text)) AS string_agg
           FROM costeo.linea_produccion lp
             JOIN recetas.productos p ON p.id_producto = lp.id_producto
             LEFT JOIN recetas.estilos es ON es.id_estilo = p.id_estilo
             LEFT JOIN recetas.estilos es_op ON es_op.id_estilo = op.id_estilo
          WHERE lp.id_orden_produccion = op.id_orden_produccion) AS estilos,
    dep.nombre AS departamento,
    emp.nombres AS responsable,
    d.nombre AS defecto,
    d.categoria AS defecto_categoria,
    d.imputable_a,
    imp.codigo AS impresora,
    tp.nombre AS tipo_papel,
    r.yardas_papel,
    ins.descripcion AS tela,
    r.yardas_tela,
    ( SELECT count(*) AS count
           FROM costeo.reposicion_insumo ri
          WHERE ri.id_reposicion = r.id_reposicion) AS materiales_items,
    r.comentario
   FROM costeo.reposicion r
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     LEFT JOIN recetas.clientes cli ON cli.id_cliente = op.id_cliente
     LEFT JOIN costeo.departamento dep ON dep.id_departamento = r.id_departamento
     LEFT JOIN costeo.empleado emp ON emp.id_empleado = r.id_empleado
     LEFT JOIN costeo.defecto d ON d.id_defecto = r.id_defecto
     LEFT JOIN costeo.impresora imp ON imp.id_impresora = r.id_impresora
     LEFT JOIN costeo.tipo_papel tp ON tp.id_tipo_papel = r.id_tipo_papel
     LEFT JOIN recetas.insumos ins ON ins.id_insumo = r.id_insumo_tela
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');

CREATE VIEW analitica.v_reposicion_defectos AS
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
    rd.yardas_tela
   FROM costeo.reposicion_defecto rd
     JOIN costeo.reposicion r ON r.id_reposicion = rd.id_reposicion
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     LEFT JOIN recetas.clientes cli ON cli.id_cliente = op.id_cliente
     LEFT JOIN costeo.departamento dep ON dep.id_departamento = rd.id_departamento
     LEFT JOIN costeo.empleado emp ON emp.id_empleado = rd.id_empleado
     LEFT JOIN costeo.defecto d ON d.id_defecto = rd.id_defecto
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');

CREATE VIEW analitica.v_reposicion_prendas AS
 SELECT rp.id_reposicion_prenda,
    op.id_empresa,
    r.fecha,
    (r.fecha AT TIME ZONE 'America/Guatemala'::text)::date AS fecha_dia,
    to_char((r.fecha AT TIME ZONE 'America/Guatemala'::text), 'YYYY-MM'::text) AS anio_mes,
    r.codigo_repo,
    r.tipo,
    op.codigo AS codigo_op,
    cli.nombre AS cliente,
    sub.nombre AS marca,
    p.codigo AS producto,
    p.descripcion AS producto_descripcion,
    p.deporte,
    es.nombre AS estilo,
    li.nombre AS linea,
    ge.nombre AS genero,
    co.nombre AS composicion,
    t.nombre AS talla,
    pz.nombre AS pieza,
    rp.cantidad AS piezas,
    dep.nombre AS departamento,
    d.nombre AS defecto,
    d.categoria AS defecto_categoria,
    d.imputable_a,
    lp.codigo_line AS item
   FROM costeo.reposicion_prenda rp
     JOIN costeo.reposicion r ON r.id_reposicion = rp.id_reposicion
     JOIN costeo.reposicion_defecto rd ON rd.id_reposicion_defecto = rp.id_reposicion_defecto
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     JOIN recetas.productos p ON p.id_producto = rp.id_producto
     JOIN recetas.tallas t ON t.id_talla = rp.id_talla
     JOIN costeo.pieza pz ON pz.id_pieza = rp.id_pieza
     LEFT JOIN costeo.linea_produccion lp ON lp.id_linea_produccion = rp.id_linea_produccion
     LEFT JOIN recetas.clientes cli ON cli.id_cliente = op.id_cliente
     LEFT JOIN recetas.subclientes sub ON sub.id_subcliente = p.id_subcliente
     LEFT JOIN recetas.estilos es ON es.id_estilo = p.id_estilo
     LEFT JOIN recetas.lineas li ON li.id_linea = p.id_linea
     LEFT JOIN recetas.generos ge ON ge.id_genero = p.id_genero
     LEFT JOIN recetas.composiciones co ON co.id_composicion = p.id_composicion
     LEFT JOIN costeo.departamento dep ON dep.id_departamento = rd.id_departamento
     LEFT JOIN costeo.defecto d ON d.id_defecto = rd.id_defecto
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');

CREATE VIEW analitica.v_reposicion_tiempos AS
 SELECT e.id_evento,
    e.id_empresa,
    e.id_reposicion,
    op.codigo AS codigo_op,
    r.codigo_repo,
    r.tipo,
    e.accion,
    e.paso,
        CASE e.paso
            WHEN 1 THEN 'Creación'::text
            WHEN 2 THEN 'Responsable del área'::text
            WHEN 3 THEN 'Calidad'::text
            WHEN 4 THEN 'Auditoría'::text
            WHEN 5 THEN 'Administración'::text
            WHEN 6 THEN 'Autorización'::text
            WHEN 7 THEN 'Impresión de requisición'::text
            WHEN 8 THEN 'Preparación en bodega'::text
            WHEN 9 THEN 'Entrega al solicitante'::text
            ELSE NULL::text
        END AS paso_nombre,
    e.usuario_nombre AS usuario,
    e.desde,
    e.creado_en,
    (e.creado_en AT TIME ZONE 'America/Guatemala'::text)::date AS fecha_dia,
    e.segundos,
    round(e.segundos::numeric / 3600.0, 2) AS horas,
    e.motivo,
    r.corte_en
   FROM costeo.reposicion_evento e
     JOIN costeo.reposicion r ON r.id_reposicion = e.id_reposicion
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bi_lector') THEN
    GRANT SELECT ON analitica.v_reposiciones TO bi_lector;
    GRANT SELECT ON analitica.v_reposicion_defectos TO bi_lector;
    GRANT SELECT ON analitica.v_reposicion_prendas TO bi_lector;
    GRANT SELECT ON analitica.v_reposicion_tiempos TO bi_lector;
  END IF;
END $$;
