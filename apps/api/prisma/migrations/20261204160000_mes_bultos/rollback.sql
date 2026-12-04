-- Rollback de 20261204160000_mes_bultos.
-- ⚠️ Se pierde todo lo escaneado: las tablas son la única copia del seguimiento.
-- Respaldar el schema `produccion` antes de correrlo.

DROP TABLE produccion.movimiento;
DROP TABLE produccion.bulto;
DROP TABLE produccion.lectura;
DROP INDEX costeo.ux_linea_produccion_id_empresa;
ALTER TABLE produccion.estacion DROP COLUMN marca_exportacion;
