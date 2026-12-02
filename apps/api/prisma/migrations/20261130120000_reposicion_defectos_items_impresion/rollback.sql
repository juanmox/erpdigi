-- Deshace 20261130120000_reposicion_defectos_items_impresion.
BEGIN;
-- ⚠️ Pierde: los defectos 2..N de cada reposición (queda el principal, que ya vive en
-- `reposicion`), a qué defecto pertenecía cada prenda y el ítem de cada prenda. Antes de
-- revertir hay que asignar impresora y descontar las pendientes: el CHECK viejo exige impresora
-- en toda REIMPRESION.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM costeo.reposicion WHERE descuento_pendiente AND anulado_en IS NULL) THEN
    RAISE EXCEPTION 'Hay reposiciones con el descuento pendiente: asignales impresora antes de revertir';
  END IF;
  IF EXISTS (SELECT 1 FROM costeo.reposicion_evento WHERE accion = 'ASIGNAR_IMPRESORA' OR paso = 10) THEN
    RAISE EXCEPTION 'Hay eventos ASIGNAR_IMPRESORA: no se puede restaurar el CHECK viejo sin borrarlos';
  END IF;
END $$;

DROP VIEW IF EXISTS analitica.v_reposicion_defectos;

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
    NULL::varchar(40) AS item
   FROM costeo.reposicion_prenda rp
     JOIN costeo.reposicion r ON r.id_reposicion = rp.id_reposicion
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     JOIN recetas.productos p ON p.id_producto = rp.id_producto
     JOIN recetas.tallas t ON t.id_talla = rp.id_talla
     JOIN costeo.pieza pz ON pz.id_pieza = rp.id_pieza
     LEFT JOIN recetas.clientes cli ON cli.id_cliente = op.id_cliente
     LEFT JOIN recetas.subclientes sub ON sub.id_subcliente = p.id_subcliente
     LEFT JOIN recetas.estilos es ON es.id_estilo = p.id_estilo
     LEFT JOIN recetas.lineas li ON li.id_linea = p.id_linea
     LEFT JOIN recetas.generos ge ON ge.id_genero = p.id_genero
     LEFT JOIN recetas.composiciones co ON co.id_composicion = p.id_composicion
     LEFT JOIN costeo.departamento dep ON dep.id_departamento = r.id_departamento
     LEFT JOIN costeo.defecto d ON d.id_defecto = r.id_defecto
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');
-- (la columna `item` agregada al final no se puede quitar con CREATE OR REPLACE: queda en NULL)

ALTER TABLE costeo.reposicion_evento DROP CONSTRAINT ck_reposicion_evento_accion;
ALTER TABLE costeo.reposicion_evento
  ADD CONSTRAINT ck_reposicion_evento_accion CHECK (
    accion IN ('CREAR', 'VALIDAR', 'DEVOLVER', 'CORREGIR', 'IMPRIMIR', 'REIMPRIMIR', 'DESPACHAR', 'ANULAR', 'SIN_VALIDACION', 'PREPARAR')
  );
ALTER TABLE costeo.reposicion_evento DROP CONSTRAINT ck_reposicion_evento_paso;
ALTER TABLE costeo.reposicion_evento ADD CONSTRAINT ck_reposicion_evento_paso CHECK (paso BETWEEN 1 AND 9);

ALTER TABLE costeo.reposicion DROP CONSTRAINT ck_reposicion_tipo_regla;
ALTER TABLE costeo.reposicion
  ADD CONSTRAINT ck_reposicion_tipo_regla CHECK (
    CASE tipo
      WHEN 'MATERIALES' THEN
        id_impresora IS NULL AND id_tipo_papel IS NULL AND id_montaje_rollo IS NULL
        AND id_insumo_tela IS NULL AND yardas_papel = 0 AND yardas_tela = 0
      WHEN 'REIMPRESION' THEN
        id_impresora IS NOT NULL
        AND (id_tipo_papel IS NOT NULL OR estado IN ('EN_VALIDACION', 'DEVUELTA'))
        AND yardas_papel > 0 AND id_insumo_tela IS NOT NULL AND yardas_tela >= 0
      ELSE false
    END
  ) NOT VALID;
DROP INDEX IF EXISTS costeo.ix_reposicion_descuento_pendiente;
ALTER TABLE costeo.reposicion DROP COLUMN descuento_pendiente;

-- Prendas: se funden las que quedan repetidas al perder el defecto/ítem (se suman las piezas).
DROP INDEX costeo.idx_reposicion_prenda_defecto;
DROP INDEX costeo.idx_reposicion_prenda_linea;
DROP INDEX costeo.ux_reposicion_prenda;
UPDATE costeo.reposicion_prenda rp SET cantidad = s.total
  FROM (SELECT id_reposicion, id_producto, id_talla, id_pieza,
               min(id_reposicion_prenda) AS conserva, sum(cantidad) AS total
          FROM costeo.reposicion_prenda GROUP BY 1,2,3,4 HAVING count(*) > 1) s
 WHERE rp.id_reposicion_prenda = s.conserva;
DELETE FROM costeo.reposicion_prenda rp
 USING (SELECT id_reposicion, id_producto, id_talla, id_pieza, min(id_reposicion_prenda) AS conserva
          FROM costeo.reposicion_prenda GROUP BY 1,2,3,4 HAVING count(*) > 1) s
 WHERE rp.id_reposicion = s.id_reposicion AND rp.id_producto = s.id_producto
   AND rp.id_talla = s.id_talla AND rp.id_pieza = s.id_pieza AND rp.id_reposicion_prenda <> s.conserva;
CREATE UNIQUE INDEX ux_reposicion_prenda ON costeo.reposicion_prenda (id_reposicion, id_producto, id_talla, id_pieza);
ALTER TABLE costeo.reposicion_prenda
  DROP COLUMN id_reposicion_defecto,
  DROP COLUMN id_linea_produccion;

DROP TABLE costeo.reposicion_defecto;
COMMIT;
