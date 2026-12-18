-- Área de uso "Bordados" para las recetas (modal de receta del desarrollo).
-- El catálogo recetas.areas_uso no tiene pantalla de alta ni seed: se amplía
-- por migración. Idempotente por el UNIQUE del nombre.
INSERT INTO recetas.areas_uso (nombre)
VALUES ('Bordados')
ON CONFLICT (nombre) DO NOTHING;
