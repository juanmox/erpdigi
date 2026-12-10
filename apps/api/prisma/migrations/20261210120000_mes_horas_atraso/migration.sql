-- MES, WIP: horas a partir de las cuales un bulto detenido en la estación se considera atrasado.
-- NULL = usa el límite de la estación madre y, si no, el general (24 h, que vive en el código).
-- Aditiva: no toca ninguna fila existente.
ALTER TABLE produccion.estacion ADD COLUMN horas_atraso SMALLINT;
ALTER TABLE produccion.estacion
  ADD CONSTRAINT ck_estacion_horas_atraso CHECK (horas_atraso IS NULL OR horas_atraso BETWEEN 1 AND 720);
