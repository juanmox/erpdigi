-- MES: configuración de la planta (una sola fila). Por ahora, si la semana de entrega de la
-- hoja de ruta se imprime con su color de fondo. Arranca sin color.
CREATE TABLE produccion.configuracion (
  id_configuracion   SMALLINT PRIMARY KEY DEFAULT 1,
  hoja_color_semana  BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT ck_configuracion_unica CHECK (id_configuracion = 1)
);
INSERT INTO produccion.configuracion (id_configuracion) VALUES (1);
