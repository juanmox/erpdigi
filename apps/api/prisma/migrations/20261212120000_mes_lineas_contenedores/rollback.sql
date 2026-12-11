-- ⚠️ Se pierden las líneas, racks, contenedores y su historia. Las lecturas de tipo
-- LINEA y los movimientos LINEA/CARGA se borran para poder volver a las reglas de antes.
-- Correrlo en una sola transacción (psql -1 -v ON_ERROR_STOP=1).
DROP TABLE produccion.contenedor_bulto;
DROP TABLE produccion.contenedor;
DROP TABLE produccion.rack_nivel;
DROP TABLE produccion.rack;
DELETE FROM produccion.movimiento WHERE tipo IN ('LINEA', 'CARGA');
-- Un cambio de línea que separó una parte conserva ese movimiento: queda como ajuste.
UPDATE produccion.lectura l SET tipo = 'AJUSTE' WHERE l.tipo = 'LINEA'
  AND EXISTS (SELECT 1 FROM produccion.movimiento m WHERE m.id_lectura = l.id_lectura);
DELETE FROM produccion.lectura WHERE tipo = 'LINEA';
ALTER TABLE produccion.lectura DROP CONSTRAINT ck_lectura_tipo;
ALTER TABLE produccion.lectura ADD CONSTRAINT ck_lectura_tipo
  CHECK (tipo IN ('INGRESO', 'SALIDA', 'UNION', 'AJUSTE'));
ALTER TABLE produccion.movimiento DROP CONSTRAINT ck_movimiento_tipo;
ALTER TABLE produccion.movimiento ADD CONSTRAINT ck_movimiento_tipo
  CHECK (tipo IN ('INGRESO', 'SALIDA', 'SEPARACION', 'UNION', 'AJUSTE'));
ALTER TABLE produccion.movimiento DROP COLUMN id_linea_planta, DROP COLUMN antes_id_linea_planta;
ALTER TABLE produccion.bulto DROP COLUMN id_linea_planta;
DROP TABLE produccion.linea_planta_estilo;
DROP TABLE produccion.linea_planta;
UPDATE produccion.estacion SET usa_tote = false;
ALTER TABLE produccion.estacion DROP COLUMN asigna_linea, DROP COLUMN usa_linea, DROP COLUMN usa_unipack;
