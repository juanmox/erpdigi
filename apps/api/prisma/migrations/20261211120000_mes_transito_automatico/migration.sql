-- El tránsito pasa a calcularse solo (lo que salió de una estación y no entró a
-- otra). La estación manual "Tránsito" (TRN) se retira para no tener dos cosas
-- distintas con el mismo nombre. Si tuviera bultos adentro se deja activa: al
-- desactivarla desaparecerían de la vista de planta.
UPDATE produccion.estacion
   SET activa = false
 WHERE codigo = 'TRN'
   AND NOT EXISTS (
     SELECT 1 FROM produccion.bulto b
      WHERE b.id_estacion = estacion.id_estacion
        AND b.estado IN ('EN_PROCESO', 'TERMINADO')
   );
