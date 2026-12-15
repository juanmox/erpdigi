-- MES: una línea de producción puede hacer un estilo solo de ciertos deportes.
-- id_deporte NULL = de cualquier deporte (lo que había hasta ahora).
ALTER TABLE produccion.linea_planta_estilo
  DROP CONSTRAINT pk_linea_planta_estilo,
  ADD COLUMN id_linea_planta_estilo SERIAL,
  ADD COLUMN id_deporte INTEGER REFERENCES recetas.deportes (id_deporte)
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE produccion.linea_planta_estilo
  ADD CONSTRAINT pk_linea_planta_estilo PRIMARY KEY (id_linea_planta_estilo),
  ADD CONSTRAINT ux_linea_planta_estilo
    UNIQUE NULLS NOT DISTINCT (id_linea_planta, id_estilo, id_deporte);
