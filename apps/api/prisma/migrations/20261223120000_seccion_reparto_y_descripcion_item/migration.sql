-- Reporte «Órdenes actualizadas» por planificación (2026-12-23).
--
-- 1) Sección de reparto: el agrupador que Luis usa para repartir las órdenes
--    en las hojas del libro («BASKETBALL BASELINE SHORT», «BASEBALL V-NECK»…).
--    Es más fino que el estilo (JERSEY/SHORT) y se llena una vez por producto.
--    Mismo molde que estilos/líneas/géneros: nombre único sin distinguir
--    mayúsculas, activo, creado_en.
-- 2) Descripción del SAC por ítem: el texto del reporte WIP trae el diseño y el
--    color («… (UND782012-UA-WHITE)»), que el ERP no recibía.
--
-- Solo agrega: ninguna fila existente cambia ni se reevalúa.

CREATE TABLE recetas.secciones_reparto (
  id_seccion_reparto serial         PRIMARY KEY,
  nombre             varchar(80)    NOT NULL,
  activo             boolean        NOT NULL DEFAULT true,
  creado_en          timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT secciones_reparto_nombre_key UNIQUE (nombre),
  CONSTRAINT ck_secciones_reparto_nombre_no_vacio CHECK (btrim(nombre) <> '')
);
CREATE UNIQUE INDEX ux_secciones_reparto_nombre_lower
  ON recetas.secciones_reparto (lower(nombre));

ALTER TABLE recetas.productos ADD COLUMN id_seccion_reparto integer;
ALTER TABLE recetas.productos ADD CONSTRAINT productos_id_seccion_reparto_fkey
  FOREIGN KEY (id_seccion_reparto) REFERENCES recetas.secciones_reparto(id_seccion_reparto)
  ON UPDATE CASCADE ON DELETE RESTRICT;
CREATE INDEX idx_prod_seccion_reparto ON recetas.productos (id_seccion_reparto)
  WHERE id_seccion_reparto IS NOT NULL;

COMMENT ON TABLE recetas.secciones_reparto IS
  'Sección de reparto del producto en el reporte Órdenes actualizadas (Basketball Baseline Short, Baseball V-Neck…). Más fina que el estilo; sin ella el reporte usa el estilo.';

ALTER TABLE costeo.linea_produccion ADD COLUMN descripcion varchar(300);
COMMENT ON COLUMN costeo.linea_produccion.descripcion IS
  'Descripción del ítem tal como sale del SAC (trae diseño y color). NULL = se usa la del producto.';
