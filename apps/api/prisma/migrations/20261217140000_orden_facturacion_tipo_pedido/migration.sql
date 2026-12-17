-- Pedidos (PE) junto a las Órdenes de Facturación (OF).
-- Facturación reportó que hay dos clases de documento igualmente válidas
-- (facturas y pedidos): el archivo de OP → OF trae códigos 26OF000159 y
-- 26PE000086, y el segundo se rechazaba como "OF inválida". Se guardan en la
-- misma tabla, con un tipo que forma parte del código y de la llave natural.
--
-- Las filas existentes son todas OF (default). Ninguna se actualiza.

ALTER TABLE "costeo"."orden_facturacion"
  ADD COLUMN "tipo" VARCHAR(2) NOT NULL DEFAULT 'OF';

ALTER TABLE "costeo"."orden_facturacion"
  ADD CONSTRAINT "ck_orden_facturacion_tipo" CHECK ("tipo" IN ('OF', 'PE'));

-- Un pedido y una OF pueden compartir número (26PE000086 y 26OF000086 son
-- documentos distintos), así que el tipo entra a la llave única.
DROP INDEX "costeo"."orden_facturacion_id_empresa_anio_correlativo_key";
-- Quedaba además el UNIQUE global (anio, correlativo) de F1: la migración de
-- OF por empresa intentó quitarlo con DROP CONSTRAINT, pero era un índice y no
-- una restricción, así que nunca se borró. Con él, un pedido y una OF con el
-- mismo número (o dos empresas con el mismo número) chocaban.
DROP INDEX IF EXISTS "costeo"."orden_facturacion_anio_correlativo_key";
CREATE UNIQUE INDEX "orden_facturacion_id_empresa_tipo_anio_correlativo_key"
  ON "costeo"."orden_facturacion" ("id_empresa", "tipo", "anio", "correlativo");

-- La columna generada pasa a llevar el tipo en lugar del literal 'OF'.
-- SET EXPRESSION (PostgreSQL 17+) la reescribe en el lugar y conserva las
-- vistas de `analitica` que dependen de ella.
ALTER TABLE "costeo"."orden_facturacion"
  ALTER COLUMN "codigo" SET EXPRESSION AS
  (lpad("anio"::text, 2, '0') || "tipo" || lpad("correlativo"::text, 6, '0'));
