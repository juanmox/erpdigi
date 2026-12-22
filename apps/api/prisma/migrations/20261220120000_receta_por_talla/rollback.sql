-- Revierte 20261220120000_receta_por_talla. ⚠️ Borra las recetas por talla cargadas.
-- Correr con `psql -1`. Primero revertir 20261220130000 si estaba aplicada.
DROP TABLE IF EXISTS "recetas"."desarrollo_insumo_talla";
DROP TABLE IF EXISTS "recetas"."desarrollo_talla";
DROP TABLE IF EXISTS "recetas"."talla_factor";
ALTER TABLE "recetas"."desarrollo_insumos" DROP CONSTRAINT IF EXISTS "uq_desins_linea_desarrollo";
ALTER TABLE "recetas"."desarrollo_insumos" DROP COLUMN IF EXISTS "varia_por_talla", DROP COLUMN IF EXISTS "talla_decidida";
