-- Revierte 20261220130000_consumo_fuente_receta. Correr con `psql -1`.
-- Las filas tomadas de receta conservan sus yardas; se pierde solo de dónde salieron.
ALTER TABLE "costeo"."consumo_papel" DROP CONSTRAINT IF EXISTS "ck_consumo_papel_fuente";
ALTER TABLE "costeo"."consumo_papel" DROP COLUMN IF EXISTS "yd_por_pieza", DROP COLUMN IF EXISTS "fuente_consumo";
ALTER TABLE "core"."empresas" DROP COLUMN IF EXISTS "consumo_desde_receta";
