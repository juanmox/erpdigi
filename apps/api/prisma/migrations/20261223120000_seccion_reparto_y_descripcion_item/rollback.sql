-- Deshace 20261223120000. Pierde las secciones asignadas y las descripciones
-- del SAC guardadas por ítem: respaldar antes si importan.
ALTER TABLE costeo.linea_produccion DROP COLUMN IF EXISTS descripcion;
DROP INDEX IF EXISTS recetas.idx_prod_seccion_reparto;
ALTER TABLE recetas.productos DROP CONSTRAINT IF EXISTS productos_id_seccion_reparto_fkey;
ALTER TABLE recetas.productos DROP COLUMN IF EXISTS id_seccion_reparto;
DROP TABLE IF EXISTS recetas.secciones_reparto;
