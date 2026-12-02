-- Reposiciones: varios defectos, prendas por ÍTEM y impresora asignada por el equipo de impresión
-- (2026-11-30).
--
--   1. Una reposición puede tener VARIOS defectos, cada uno con su departamento, responsable,
--      consumo y prendas. `reposicion.yardas_papel`/`yardas_tela` pasan a ser la SUMA de sus
--      defectos y `id_defecto`/`id_departamento`/`id_empleado` el del defecto 1 ("principal"):
--      así el rollo, el reporte y las vistas existentes siguen leyendo lo mismo.
--   2. Las prendas se eligen por ÍTEM de la orden (linea_produccion) y no por producto: el
--      mismo producto aparece en varios ítems de una OP.
--   3. La impresora ya no la elige quien crea: la asigna el equipo de impresión, hasta el
--      final. El papel se descuenta cuando están autorización E impresora (con rollo montado).
--
-- ⚠️ Ninguna fila de `reposicion` se toca con UPDATE: `ck_reposicion_tipo_regla` es NOT VALID y
-- hay filas que lo violan; un UPDATE lo reevalúa y abortaría. `descuento_pendiente` entra con
-- DEFAULT constante (no reescribe filas). Lo único que se rellena es lo nuevo.

-- ── 1. Defectos de la reposición ────────────────────────────────────────────
CREATE TABLE costeo.reposicion_defecto (
  id_reposicion_defecto serial PRIMARY KEY,
  id_reposicion   integer NOT NULL REFERENCES costeo.reposicion(id_reposicion) ON UPDATE CASCADE ON DELETE CASCADE,
  orden           smallint NOT NULL,
  id_defecto      integer NOT NULL REFERENCES costeo.defecto(id_defecto) ON UPDATE CASCADE ON DELETE RESTRICT,
  id_departamento integer NOT NULL REFERENCES costeo.departamento(id_departamento) ON UPDATE CASCADE ON DELETE RESTRICT,
  id_empleado     integer REFERENCES costeo.empleado(id_empleado) ON UPDATE CASCADE ON DELETE SET NULL,
  yardas_papel    numeric(12,4) NOT NULL DEFAULT 0,
  yardas_tela     numeric(12,4) NOT NULL DEFAULT 0,
  creado_en       timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT ck_reposicion_defecto_orden CHECK (orden >= 1),
  CONSTRAINT ck_reposicion_defecto_yardas CHECK (yardas_papel >= 0 AND yardas_tela >= 0),
  CONSTRAINT uq_reposicion_defecto_orden UNIQUE (id_reposicion, orden)
);
CREATE INDEX idx_reposicion_defecto_defecto ON costeo.reposicion_defecto (id_defecto);
CREATE INDEX idx_reposicion_defecto_departamento ON costeo.reposicion_defecto (id_departamento);

-- Un defecto por cada reposición existente, desde sus columnas actuales.
INSERT INTO costeo.reposicion_defecto
  (id_reposicion, orden, id_defecto, id_departamento, id_empleado, yardas_papel, yardas_tela, creado_en)
SELECT r.id_reposicion, 1, r.id_defecto, r.id_departamento, r.id_empleado, r.yardas_papel, r.yardas_tela, r.creado_en
  FROM costeo.reposicion r;

-- ── 2. Prendas: de qué defecto y de qué ítem ────────────────────────────────
ALTER TABLE costeo.reposicion_prenda
  ADD COLUMN id_reposicion_defecto integer,
  ADD COLUMN id_linea_produccion integer;

UPDATE costeo.reposicion_prenda rp
   SET id_reposicion_defecto = rd.id_reposicion_defecto
  FROM costeo.reposicion_defecto rd
 WHERE rd.id_reposicion = rp.id_reposicion AND rd.orden = 1;

-- El ítem se resuelve solo si el producto está en UN único ítem de la orden; si el producto
-- está en varios no se inventa cuál: queda NULL ("ítem no determinado").
UPDATE costeo.reposicion_prenda rp
   SET id_linea_produccion = x.id_linea_produccion
  FROM (
    SELECT rp2.id_reposicion_prenda, min(lp.id_linea_produccion) AS id_linea_produccion
      FROM costeo.reposicion_prenda rp2
      JOIN costeo.reposicion r ON r.id_reposicion = rp2.id_reposicion
      JOIN costeo.linea_produccion lp
        ON lp.id_orden_produccion = r.id_orden_produccion AND lp.id_producto = rp2.id_producto
     GROUP BY rp2.id_reposicion_prenda
    HAVING count(*) = 1
  ) x
 WHERE x.id_reposicion_prenda = rp.id_reposicion_prenda;

ALTER TABLE costeo.reposicion_prenda
  ALTER COLUMN id_reposicion_defecto SET NOT NULL,
  ADD CONSTRAINT reposicion_prenda_id_reposicion_defecto_fkey
    FOREIGN KEY (id_reposicion_defecto) REFERENCES costeo.reposicion_defecto(id_reposicion_defecto)
    ON UPDATE CASCADE ON DELETE CASCADE,
  ADD CONSTRAINT reposicion_prenda_id_linea_produccion_fkey
    FOREIGN KEY (id_linea_produccion) REFERENCES costeo.linea_produccion(id_linea_produccion)
    ON UPDATE CASCADE ON DELETE RESTRICT;

-- Sin repetir ítem+talla+pieza DENTRO de un defecto (sí entre defectos distintos). NULLS NOT
-- DISTINCT: las históricas sin ítem se siguen distinguiendo por producto.
DROP INDEX costeo.ux_reposicion_prenda;
CREATE UNIQUE INDEX ux_reposicion_prenda
  ON costeo.reposicion_prenda (id_reposicion_defecto, id_producto, id_linea_produccion, id_talla, id_pieza)
  NULLS NOT DISTINCT;
CREATE INDEX idx_reposicion_prenda_defecto ON costeo.reposicion_prenda (id_reposicion_defecto);
CREATE INDEX idx_reposicion_prenda_linea ON costeo.reposicion_prenda (id_linea_produccion);

-- ── 3. Descuento diferido ───────────────────────────────────────────────────
-- Autorizada sin impresora (o con una sin rollo): el papel todavía no salió del rollo. Es una
-- marca explícita y no se deduce de "sin montaje": las históricas tampoco tienen montaje.
ALTER TABLE costeo.reposicion ADD COLUMN descuento_pendiente boolean NOT NULL DEFAULT false;
CREATE INDEX ix_reposicion_descuento_pendiente ON costeo.reposicion (id_reposicion)
  WHERE descuento_pendiente AND anulado_en IS NULL;

-- La impresora y el tipo de papel solo se exigen cuando ya hay rollo (o sea, cuando ya se descontó).
ALTER TABLE costeo.reposicion DROP CONSTRAINT ck_reposicion_tipo_regla;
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

-- ── 4. Eventos: la asignación de impresora (paso 10, paralelo a la secuencia) ──
ALTER TABLE costeo.reposicion_evento DROP CONSTRAINT ck_reposicion_evento_accion;
ALTER TABLE costeo.reposicion_evento
  ADD CONSTRAINT ck_reposicion_evento_accion CHECK (
    accion IN ('CREAR', 'VALIDAR', 'DEVOLVER', 'CORREGIR', 'IMPRIMIR', 'REIMPRIMIR', 'DESPACHAR', 'ANULAR', 'SIN_VALIDACION', 'PREPARAR', 'ASIGNAR_IMPRESORA')
  );
ALTER TABLE costeo.reposicion_evento DROP CONSTRAINT ck_reposicion_evento_paso;
ALTER TABLE costeo.reposicion_evento
  ADD CONSTRAINT ck_reposicion_evento_paso CHECK (paso BETWEEN 1 AND 10);

-- ── 5. Vistas de analitica ──────────────────────────────────────────────────
-- v_reposiciones no cambia: una fila por reposición, con el total y el defecto principal.
-- v_reposicion_prendas: departamento y defecto salen del defecto DE LA PRENDA (el de su línea),
-- y se agrega el ítem. CREATE OR REPLACE solo permite agregar columnas AL FINAL.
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

-- Una fila por DEFECTO de reposición, con su propio consumo. Suma igual que `v_reposiciones`.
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

-- Lectura para Superset (el rol puede no existir en un ambiente sin BI).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bi_lector') THEN
    GRANT SELECT ON analitica.v_reposicion_defectos TO bi_lector;
  END IF;
END $$;
