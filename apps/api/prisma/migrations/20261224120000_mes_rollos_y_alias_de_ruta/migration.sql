-- MES: «Rollos» (contenedor que se comporta como un tote: un rollo lleva varias OP)
-- y alias de ruta (nombre que se ve en pantalla, sin tocar el oficial).

-- 1) Rollos: tercer tipo de contenedor, sin nivel de rack (igual que el unipack).
ALTER TABLE produccion.contenedor DROP CONSTRAINT ck_contenedor_tipo;
ALTER TABLE produccion.contenedor ADD CONSTRAINT ck_contenedor_tipo
  CHECK (tipo IN ('TOTE', 'UNIPACK', 'ROLLO'));

-- Dónde se usan: Diseño (y su subestación Montaje, que hereda), Impresión y Transferencia.
ALTER TABLE produccion.estacion ADD COLUMN usa_rollo BOOLEAN NOT NULL DEFAULT false;
UPDATE produccion.estacion SET usa_rollo = true WHERE codigo IN ('DIS', 'IMP', 'TRA');

-- 2) Alias de ruta: NULL = se ve el nombre oficial.
ALTER TABLE produccion.ruta ADD COLUMN alias VARCHAR(80);
ALTER TABLE produccion.ruta ADD CONSTRAINT ck_ruta_alias
  CHECK (alias IS NULL OR length(btrim(alias)) > 0);
