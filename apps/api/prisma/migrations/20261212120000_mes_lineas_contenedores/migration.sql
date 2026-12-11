-- MES: líneas de producción, racks, totes y unipacks.

-- ── En qué estaciones aplica cada cosa (datos del catálogo, no códigos en el programa) ──
ALTER TABLE produccion.estacion
  -- Al dar salida de aquí se asigna la línea de producción (Supermercado).
  ADD COLUMN asigna_linea BOOLEAN NOT NULL DEFAULT false,
  -- Aquí se trabaja por línea (Confección a Empaque).
  ADD COLUMN usa_linea    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN usa_unipack  BOOLEAN NOT NULL DEFAULT false;
UPDATE produccion.estacion SET asigna_linea = true WHERE codigo = 'SUP';
UPDATE produccion.estacion SET usa_linea = true WHERE codigo IN ('CON', 'DES', 'EMP');
UPDATE produccion.estacion SET usa_tote = true WHERE codigo IN ('SUP', 'PRE');
UPDATE produccion.estacion SET usa_unipack = true WHERE codigo = 'AUD';

-- ── Líneas de producción ──
CREATE TABLE produccion.linea_planta (
  id_linea_planta SERIAL PRIMARY KEY,
  numero          SMALLINT NOT NULL,
  nombre          VARCHAR(60),
  activa          BOOLEAN NOT NULL DEFAULT true,
  creado_en       TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT ux_linea_planta_numero UNIQUE (numero),
  CONSTRAINT ck_linea_planta_numero CHECK (numero BETWEEN 1 AND 999)
);
CREATE TABLE produccion.linea_planta_estilo (
  id_linea_planta INTEGER NOT NULL REFERENCES produccion.linea_planta (id_linea_planta) ON DELETE CASCADE,
  id_estilo       INTEGER NOT NULL REFERENCES recetas.estilos (id_estilo) ON DELETE CASCADE,
  CONSTRAINT pk_linea_planta_estilo PRIMARY KEY (id_linea_planta, id_estilo)
);
-- Las 20 líneas de la planta; sus estilos se eligen en Configuración.
INSERT INTO produccion.linea_planta (numero) SELECT generate_series(1, 20);

ALTER TABLE produccion.bulto
  ADD COLUMN id_linea_planta INTEGER REFERENCES produccion.linea_planta (id_linea_planta) ON DELETE RESTRICT;
ALTER TABLE produccion.movimiento
  ADD COLUMN id_linea_planta       INTEGER REFERENCES produccion.linea_planta (id_linea_planta) ON DELETE RESTRICT,
  ADD COLUMN antes_id_linea_planta INTEGER REFERENCES produccion.linea_planta (id_linea_planta) ON DELETE RESTRICT;

-- Cambiar de línea y cargar un contenedor también quedan en la historia.
ALTER TABLE produccion.lectura DROP CONSTRAINT ck_lectura_tipo;
ALTER TABLE produccion.lectura ADD CONSTRAINT ck_lectura_tipo
  CHECK (tipo IN ('INGRESO', 'SALIDA', 'UNION', 'AJUSTE', 'LINEA'));
ALTER TABLE produccion.movimiento DROP CONSTRAINT ck_movimiento_tipo;
ALTER TABLE produccion.movimiento ADD CONSTRAINT ck_movimiento_tipo
  CHECK (tipo IN ('INGRESO', 'SALIDA', 'SEPARACION', 'UNION', 'AJUSTE', 'LINEA', 'CARGA'));

-- ── Racks, niveles, totes y unipacks ──
CREATE TABLE produccion.rack (
  id_rack     SERIAL PRIMARY KEY,
  codigo      VARCHAR(3) NOT NULL,
  nombre      VARCHAR(60),
  id_estacion INTEGER NOT NULL REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  activo      BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT ux_rack_codigo UNIQUE (codigo),
  -- Solo letras: el QR del nivel es NV + rack + número.
  CONSTRAINT ck_rack_codigo CHECK (codigo ~ '^[A-Z]{1,3}$')
);
CREATE TABLE produccion.rack_nivel (
  id_rack_nivel SERIAL PRIMARY KEY,
  id_rack       INTEGER NOT NULL REFERENCES produccion.rack (id_rack) ON DELETE CASCADE,
  numero        SMALLINT NOT NULL,
  activo        BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT ux_rack_nivel UNIQUE (id_rack, numero),
  CONSTRAINT ck_rack_nivel_numero CHECK (numero BETWEEN 1 AND 99)
);
CREATE TABLE produccion.contenedor (
  id_contenedor SERIAL PRIMARY KEY,
  tipo          VARCHAR(8) NOT NULL,
  numero        INTEGER NOT NULL,
  id_rack_nivel INTEGER REFERENCES produccion.rack_nivel (id_rack_nivel) ON DELETE SET NULL,
  activo        BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT ux_contenedor UNIQUE (tipo, numero),
  CONSTRAINT ck_contenedor_tipo CHECK (tipo IN ('TOTE', 'UNIPACK')),
  CONSTRAINT ck_contenedor_numero CHECK (numero > 0),
  CONSTRAINT ck_contenedor_nivel CHECK (tipo = 'TOTE' OR id_rack_nivel IS NULL)
);
-- Qué bultos lleva cada contenedor. Nada se borra: salir es cerrar la fila.
CREATE TABLE produccion.contenedor_bulto (
  id_contenedor_bulto SERIAL PRIMARY KEY,
  id_contenedor       INTEGER NOT NULL REFERENCES produccion.contenedor (id_contenedor) ON DELETE RESTRICT,
  id_bulto            INTEGER NOT NULL REFERENCES produccion.bulto (id_bulto) ON DELETE RESTRICT,
  -- Estación donde se cargó.
  id_estacion         INTEGER NOT NULL REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  id_lectura_carga    UUID NOT NULL REFERENCES produccion.lectura (id_lectura) ON DELETE RESTRICT,
  desde               TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  hasta               TIMESTAMPTZ(3),
  id_lectura_descarga UUID REFERENCES produccion.lectura (id_lectura) ON DELETE RESTRICT,
  CONSTRAINT ck_contenedor_bulto_cierre CHECK ((hasta IS NULL) = (id_lectura_descarga IS NULL))
);
-- Un bulto está en un solo contenedor a la vez.
CREATE UNIQUE INDEX ux_contenedor_bulto_actual ON produccion.contenedor_bulto (id_bulto) WHERE hasta IS NULL;
CREATE INDEX idx_contenedor_bulto_contenedor ON produccion.contenedor_bulto (id_contenedor) WHERE hasta IS NULL;
