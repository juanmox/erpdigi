-- Revierte los pedidos (PE). Aborta si ya hay pedidos: borrarlos o volverlos OF
-- es una decisión de negocio, no algo que un rollback deba hacer en silencio.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "costeo"."orden_facturacion" WHERE "tipo" <> 'OF') THEN
    RAISE EXCEPTION 'Hay pedidos (tipo PE) cargados; resolverlos antes de revertir';
  END IF;
END $$;

ALTER TABLE "costeo"."orden_facturacion"
  ALTER COLUMN "codigo" SET EXPRESSION AS
  (lpad("anio"::text, 2, '0') || 'OF' || lpad("correlativo"::text, 6, '0'));

DROP INDEX "costeo"."orden_facturacion_id_empresa_tipo_anio_correlativo_key";
CREATE UNIQUE INDEX "orden_facturacion_id_empresa_anio_correlativo_key"
  ON "costeo"."orden_facturacion" ("id_empresa", "anio", "correlativo");

ALTER TABLE "costeo"."orden_facturacion" DROP CONSTRAINT "ck_orden_facturacion_tipo";
ALTER TABLE "costeo"."orden_facturacion" DROP COLUMN "tipo";
