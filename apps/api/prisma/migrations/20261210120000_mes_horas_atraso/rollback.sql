-- Rollback de 20261210120000_mes_horas_atraso. Se pierden los límites configurados por estación.
ALTER TABLE produccion.estacion DROP CONSTRAINT ck_estacion_horas_atraso;
ALTER TABLE produccion.estacion DROP COLUMN horas_atraso;
