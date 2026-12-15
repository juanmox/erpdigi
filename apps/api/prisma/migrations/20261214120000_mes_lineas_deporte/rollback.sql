-- ⚠️ Se pierde la restricción por deporte: cada línea queda haciendo sus estilos
-- de cualquier deporte. Correr con psql -1.
DELETE FROM produccion.linea_planta_estilo a
 USING produccion.linea_planta_estilo b
 WHERE a.id_linea_planta = b.id_linea_planta
   AND a.id_estilo = b.id_estilo
   AND a.id_linea_planta_estilo > b.id_linea_planta_estilo;
ALTER TABLE produccion.linea_planta_estilo
  DROP CONSTRAINT ux_linea_planta_estilo,
  DROP CONSTRAINT pk_linea_planta_estilo,
  DROP COLUMN id_deporte,
  DROP COLUMN id_linea_planta_estilo;
ALTER TABLE produccion.linea_planta_estilo
  ADD CONSTRAINT pk_linea_planta_estilo PRIMARY KEY (id_linea_planta, id_estilo);
