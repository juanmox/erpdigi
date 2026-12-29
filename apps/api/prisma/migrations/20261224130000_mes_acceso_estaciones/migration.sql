-- MES: escanear solo en las estaciones asignadas. El interruptor nace APAGADO: todos
-- siguen registrando como hasta hoy hasta que un administrador lo prenda.

CREATE TABLE produccion.usuario_estacion (
  id_usuario_estacion SERIAL PRIMARY KEY,
  id_usuario          INTEGER NOT NULL
    REFERENCES core.usuarios (id_usuario) ON UPDATE CASCADE ON DELETE CASCADE,
  id_estacion         INTEGER NOT NULL
    REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  creado_en           TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  creado_por          INTEGER
    REFERENCES core.usuarios (id_usuario) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT ux_usuario_estacion UNIQUE (id_usuario, id_estacion)
);
CREATE INDEX idx_usuario_estacion_estacion ON produccion.usuario_estacion (id_estacion);

ALTER TABLE produccion.configuracion
  ADD COLUMN escaneo_por_estacion BOOLEAN NOT NULL DEFAULT false;
