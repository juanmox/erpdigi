DROP INDEX "costeo"."tipo_papel_id_insumo_idx";
ALTER TABLE "costeo"."tipo_papel" DROP CONSTRAINT "tipo_papel_id_insumo_fkey";
ALTER TABLE "costeo"."tipo_papel" DROP COLUMN "id_insumo";
