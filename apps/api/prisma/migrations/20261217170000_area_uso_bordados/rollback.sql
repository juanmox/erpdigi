-- Quita el área "Bordados" solo si ninguna receta la usa (la FK de
-- desarrollo_insumos lo impediría igual; así el mensaje es claro).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM recetas.desarrollo_insumos di
    JOIN recetas.areas_uso a ON a.id_area = di.id_area
    WHERE a.nombre = 'Bordados'
  ) THEN
    RAISE EXCEPTION 'El área Bordados ya está en uso en recetas; no se puede quitar';
  END IF;
  DELETE FROM recetas.areas_uso WHERE nombre = 'Bordados';
END $$;
