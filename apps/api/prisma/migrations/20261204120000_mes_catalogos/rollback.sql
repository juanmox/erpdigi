-- Revierte 20261204120000_mes_catalogos.
-- Pierde la ruta y el tipo de orden asignados; la columna de texto `prioridad`
-- no se tocó, así que lo que decía la plantilla se conserva.
-- Si alguna fase posterior ya creó bultos o movimientos en `produccion`, este
-- script falla a propósito (DROP SCHEMA sin CASCADE): revertir primero esas.

ALTER TABLE costeo.orden_produccion DROP COLUMN fecha_exportacion;

ALTER TABLE costeo.linea_produccion
  DROP COLUMN fecha_exportacion,
  DROP COLUMN id_tipo_orden,
  DROP COLUMN id_ruta;

DROP TABLE produccion.ruta_estacion;
DROP TABLE produccion.ruta;
DROP TABLE produccion.tipo_orden;
DROP TABLE produccion.estacion;
DROP SCHEMA produccion;
