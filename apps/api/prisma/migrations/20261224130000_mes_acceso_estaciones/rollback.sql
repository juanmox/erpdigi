-- Rollback de 20261224130000_mes_acceso_estaciones.
ALTER TABLE produccion.configuracion DROP COLUMN escaneo_por_estacion;
DROP TABLE produccion.usuario_estacion;
DELETE FROM core.permisos WHERE codigo = 'produccion.estacion.todas';
