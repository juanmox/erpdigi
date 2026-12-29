-- Rollback de 20261224120000_mes_rollos_y_alias_de_ruta. Correrlo con `psql -1`.
-- ⚠️ Borra los rollos y lo que se cargó en ellos (su historia).
DELETE FROM produccion.contenedor_bulto cb
 USING produccion.contenedor c
 WHERE cb.id_contenedor = c.id_contenedor AND c.tipo = 'ROLLO';
DELETE FROM produccion.contenedor WHERE tipo = 'ROLLO';
ALTER TABLE produccion.contenedor DROP CONSTRAINT ck_contenedor_tipo;
ALTER TABLE produccion.contenedor ADD CONSTRAINT ck_contenedor_tipo
  CHECK (tipo IN ('TOTE', 'UNIPACK'));
ALTER TABLE produccion.estacion DROP COLUMN usa_rollo;
ALTER TABLE produccion.ruta DROP CONSTRAINT ck_ruta_alias;
ALTER TABLE produccion.ruta DROP COLUMN alias;
DELETE FROM core.permisos WHERE codigo = 'produccion.ruta.alias';
