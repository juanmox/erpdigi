-- Área de origen de la reposición: Digitexsa 1 (DT1) o Digitexsa 2 (DT2).
--
-- Pedido del usuario (2026-12-02): las reposiciones salen de DOS plantas/edificios y hay que
-- registrar de cuál. Son dos lugares físicos, y una reposición es de UNO solo (decisión del
-- usuario), así que el campo vive en la cabecera de la reposición y no en cada defecto.
--
-- ⚠️ Es una dimensión DISTINTA de `costeo.departamento`. El departamento responde "en qué proceso
-- se originó el defecto" (Transferencia, Confección, Corte Láser…); el área responde "de qué planta
-- salió la reposición". Meter DT1/DT2 como departamentos mezclaría las dos preguntas y rompería las
-- estadísticas por departamento que ya existen.
--
-- Por qué un catálogo y no un CHECK ('DT1','DT2'): agregar una tercera planta no exige desplegar.
-- Va ligado a la EMPRESA: Digitalpro no tiene áreas y no debe ver ni que se le exija el campo.
--
-- La columna nace NULL y las reposiciones anteriores se quedan "Sin área": no hay ninguna señal
-- confiable para deducirla (todas las que tienen impresora son del grupo MS_DT y 45 % no tiene
-- calandra), así que no se inventa. Que sea obligatoria al crear/corregir lo exige el servidor.
--
-- Agregar una columna NULL sin default no toca las filas ni reevalúa `ck_reposicion_tipo_regla`
-- (que es NOT VALID y abortaría cualquier UPDATE sobre filas que ya lo violan).

-- ── 1. Catálogo ────────────────────────────────────────────────────────────
CREATE TABLE costeo.area_reposicion (
  id_area     SERIAL       PRIMARY KEY,
  id_empresa  INTEGER      NOT NULL REFERENCES core.empresas (id_empresa) ON DELETE RESTRICT ON UPDATE CASCADE,
  codigo      VARCHAR(10)  NOT NULL,
  nombre      VARCHAR(60)  NOT NULL,
  orden       SMALLINT     NOT NULL DEFAULT 0,
  activo      BOOLEAN      NOT NULL DEFAULT true,
  CONSTRAINT uq_area_reposicion_codigo UNIQUE (id_empresa, codigo),
  CONSTRAINT ck_area_reposicion_codigo CHECK (btrim(codigo) <> '' AND codigo = upper(codigo)),
  CONSTRAINT ck_area_reposicion_nombre CHECK (btrim(nombre) <> '')
);

-- Se siembra aquí y no solo en el seed: el seed no corre solo al desplegar, y sin estas filas el
-- formulario de Digitexsa no tendría nada que ofrecer. (El seed las repite de forma idempotente
-- para una base nueva, donde la empresa todavía no existía al correr esta migración.)
INSERT INTO costeo.area_reposicion (id_empresa, codigo, nombre, orden)
SELECT e.id_empresa, v.codigo, v.nombre, v.orden
FROM core.empresas e
CROSS JOIN (VALUES ('DT1', 'Digitexsa 1', 1), ('DT2', 'Digitexsa 2', 2)) AS v (codigo, nombre, orden)
WHERE e.codigo = 'DIGITEXSA'
ON CONFLICT (id_empresa, codigo) DO NOTHING;

-- ── 2. La reposición apunta a su área ──────────────────────────────────────
-- RESTRICT: un área ya usada no se borra (se retira con activo = false).
ALTER TABLE costeo.reposicion
  ADD COLUMN id_area INTEGER REFERENCES costeo.area_reposicion (id_area) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Parcial: las anteriores (~8,700) quedan NULL y no aportan nada al índice.
CREATE INDEX idx_reposicion_area ON costeo.reposicion (id_area) WHERE id_area IS NOT NULL;

-- ── 3. Vistas de analítica ─────────────────────────────────────────────────
-- Columna `area` (el código: DT1 / DT2) AL FINAL: CREATE OR REPLACE solo permite agregar columnas
-- al final y así los tableros que ya existen siguen funcionando. En los datasets de Superset hay
-- que refrescar el dataset (PUT /api/v1/dataset/<id>/refresh) para ver la columna nueva.

CREATE OR REPLACE VIEW analitica.v_reposiciones AS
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
    r.comentario,
    ar.codigo AS area
   FROM costeo.reposicion r
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     LEFT JOIN recetas.clientes cli ON cli.id_cliente = op.id_cliente
     LEFT JOIN costeo.departamento dep ON dep.id_departamento = r.id_departamento
     LEFT JOIN costeo.empleado emp ON emp.id_empleado = r.id_empleado
     LEFT JOIN costeo.defecto d ON d.id_defecto = r.id_defecto
     LEFT JOIN costeo.impresora imp ON imp.id_impresora = r.id_impresora
     LEFT JOIN costeo.tipo_papel tp ON tp.id_tipo_papel = r.id_tipo_papel
     LEFT JOIN recetas.insumos ins ON ins.id_insumo = r.id_insumo_tela
     LEFT JOIN costeo.area_reposicion ar ON ar.id_area = r.id_area
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');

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
    ar.codigo AS area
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

CREATE OR REPLACE VIEW analitica.v_reposicion_prendas AS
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
    lp.codigo_line AS item,
    ar.codigo AS area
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
     LEFT JOIN costeo.area_reposicion ar ON ar.id_area = r.id_area
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');

CREATE OR REPLACE VIEW analitica.v_reposicion_tiempos AS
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
    r.corte_en,
    ar.codigo AS area
   FROM costeo.reposicion_evento e
     JOIN costeo.reposicion r ON r.id_reposicion = e.id_reposicion
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     LEFT JOIN costeo.area_reposicion ar ON ar.id_area = r.id_area;
