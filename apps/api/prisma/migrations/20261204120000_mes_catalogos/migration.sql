-- MES, Fase 0: catálogos de producción (estaciones con subestaciones, rutas por ítem y
-- tipo de orden), columnas nuevas en las líneas de OP y fechas de exportación.
-- Diseño y decisiones: docs/05-MES-SEGUIMIENTO-PRODUCCION.md
--
-- Los catálogos son GLOBALES (sin id_empresa): la planta y sus estaciones son una sola,
-- igual que las impresoras. Lo que sí se separa por empresa son los bultos y los
-- movimientos, que llegan en la fase siguiente.
--
-- Los datos se siembran acá y no en seed.ts: la columna id_tipo_orden tiene FK con
-- default y el import de Órdenes necesita las rutas, y el seed no corre solo al
-- desplegar. Después se administran desde la aplicación; nada los vuelve a pisar.

CREATE SCHEMA IF NOT EXISTS produccion;

-- ── Estaciones (dos niveles: estación y subestación) ─────────────────────────
CREATE TABLE produccion.estacion (
  id_estacion       SERIAL PRIMARY KEY,
  codigo            VARCHAR(10) NOT NULL,
  nombre            VARCHAR(60) NOT NULL,
  id_estacion_padre INTEGER REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  orden             INTEGER NOT NULL DEFAULT 0,
  -- Se puede usar desde cualquier punto de la ruta sin avisar de salto (Hold, etc.).
  fuera_de_ruta     BOOLEAN NOT NULL DEFAULT false,
  requiere_motivo   BOOLEAN NOT NULL DEFAULT false,
  pide_salida       BOOLEAN NOT NULL DEFAULT false,
  usa_tote          BOOLEAN NOT NULL DEFAULT false,
  activa            BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT ux_estacion_codigo UNIQUE (codigo),
  -- Solo letras y números: es lo que va en el QR del cartel de la estación, y un
  -- lector en modo teclado puede cambiar los símbolos según la distribución.
  CONSTRAINT ck_estacion_codigo CHECK (codigo ~ '^[A-Z0-9]+$'),
  CONSTRAINT ck_estacion_padre CHECK (id_estacion_padre IS DISTINCT FROM id_estacion)
);
CREATE INDEX idx_estacion_padre ON produccion.estacion (id_estacion_padre);

-- ── Rutas ─────────────────────────────────────────────────────────────────────
CREATE TABLE produccion.ruta (
  id_ruta SERIAL PRIMARY KEY,
  numero  SMALLINT NOT NULL,
  nombre  VARCHAR(80) NOT NULL,
  activa  BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT ux_ruta_numero UNIQUE (numero),
  CONSTRAINT ck_ruta_numero CHECK (numero > 0)
);

CREATE TABLE produccion.ruta_estacion (
  id_ruta_estacion SERIAL PRIMARY KEY,
  id_ruta          INTEGER NOT NULL REFERENCES produccion.ruta (id_ruta) ON DELETE CASCADE,
  id_estacion      INTEGER NOT NULL REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  secuencia        SMALLINT NOT NULL,
  CONSTRAINT ux_ruta_estacion_secuencia UNIQUE (id_ruta, secuencia),
  CONSTRAINT ux_ruta_estacion_estacion UNIQUE (id_ruta, id_estacion),
  CONSTRAINT ck_ruta_estacion_secuencia CHECK (secuencia > 0)
);
CREATE INDEX idx_ruta_estacion_estacion ON produccion.ruta_estacion (id_estacion);

-- ── Tipo de orden ─────────────────────────────────────────────────────────────
CREATE TABLE produccion.tipo_orden (
  id_tipo_orden SERIAL PRIMARY KEY,
  codigo        VARCHAR(20) NOT NULL,
  nombre        VARCHAR(60) NOT NULL,
  orden         SMALLINT NOT NULL DEFAULT 0,
  activo        BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT ux_tipo_orden_codigo UNIQUE (codigo),
  CONSTRAINT ck_tipo_orden_codigo CHECK (codigo ~ '^[A-Z0-9]+$')
);

-- El id 1 es NORMAL a propósito: es el default de linea_produccion.id_tipo_orden.
INSERT INTO produccion.tipo_orden (id_tipo_orden, codigo, nombre, orden) VALUES
  (1, 'NORMAL',  'Normal',        10),
  (2, 'RUSH',    'Urgente',       20),
  (3, 'STH',     'Ship to Home',  30),
  (4, 'MTS',     'My Team Shop',  40),
  (5, 'MUESTRA', 'Muestra',       50);
SELECT setval(pg_get_serial_sequence('produccion.tipo_orden', 'id_tipo_orden'), 5);

INSERT INTO produccion.estacion (codigo, nombre, orden, fuera_de_ruta, requiere_motivo) VALUES
  ('DIS',  'Diseño',          10,  false, false),
  ('IMP',  'Impresión',       20,  false, false),
  ('COR',  'Corte',           30,  false, false),
  ('TRA',  'Transferencia',   40,  false, false),
  ('LAS',  'Láser',           50,  false, false),
  ('BOR',  'Bordado',         60,  false, false),
  ('HT',   'Heat Transfer',   70,  false, false),
  ('AUD',  'Auditoría',       80,  false, false),
  ('REP',  'Reposiciones',    90,  false, false),
  ('SUP',  'Supermercado',   100,  false, false),
  ('PRE',  'Pre-confección', 110,  false, false),
  ('CON',  'Confección',     120,  false, false),
  ('DES',  'Despite',        130,  false, false),
  ('EMP',  'Empaque',        140,  false, false),
  ('EXP',  'Despachado',     150,  false, false),
  -- Subestaciones sin estación padre todavía (decisión 2026-12-04): se cuelgan
  -- cuando se defina, sin perder su historia.
  ('DEV',  'Devoluciones',   900,  true,  false),
  ('HOLD', 'Hold',           910,  true,  true),
  ('TRN',  'Tránsito',       920,  true,  false);

-- Montaje es la subestación de Diseño donde se hace el nesting.
INSERT INTO produccion.estacion (codigo, nombre, id_estacion_padre, orden)
SELECT 'MON', 'Montaje', id_estacion, 11 FROM produccion.estacion WHERE codigo = 'DIS';

INSERT INTO produccion.ruta (numero, nombre) VALUES
  (1, 'Corte'),
  (2, 'Láser'),
  (3, 'Corte + Láser'),
  (4, 'Corte + Láser + Bordado'),
  (5, 'Corte + Bordado'),
  (6, 'Láser sin Heat Transfer');

-- Las seis secuencias, tal como se definieron. Se escriben como listas de códigos y la
-- posición en la lista es la secuencia.
INSERT INTO produccion.ruta_estacion (id_ruta, id_estacion, secuencia)
SELECT r.id_ruta, e.id_estacion, paso.secuencia
FROM (VALUES
  (1, ARRAY['IMP','COR','TRA','HT','AUD','REP','SUP','PRE','CON','DES','EMP','EXP']),
  (2, ARRAY['IMP','TRA','LAS','HT','AUD','REP','SUP','PRE','CON','DES','EMP','EXP']),
  (3, ARRAY['IMP','COR','TRA','LAS','HT','AUD','REP','SUP','PRE','CON','DES','EMP','EXP']),
  (4, ARRAY['IMP','COR','TRA','LAS','BOR','HT','AUD','REP','SUP','PRE','CON','DES','EMP','EXP']),
  (5, ARRAY['IMP','COR','TRA','BOR','HT','AUD','REP','SUP','PRE','CON','DES','EMP','EXP']),
  (6, ARRAY['IMP','TRA','LAS','AUD','REP','SUP','PRE','CON','DES','EMP','EXP'])
) AS def (numero, codigos)
JOIN produccion.ruta r ON r.numero = def.numero
CROSS JOIN LATERAL unnest(def.codigos) WITH ORDINALITY AS paso (codigo, secuencia)
JOIN produccion.estacion e ON e.codigo = paso.codigo;

-- Si algún código de la lista estuviera mal escrito, el JOIN lo descartaría en silencio.
DO $$
DECLARE total INTEGER;
BEGIN
  SELECT count(*) INTO total FROM produccion.ruta_estacion;
  IF total <> 12 + 12 + 13 + 14 + 13 + 11 THEN
    RAISE EXCEPTION 'Las rutas quedaron incompletas: % pasos', total;
  END IF;
END $$;

-- ── Líneas de OP: ruta, tipo de orden y exportación ──────────────────────────
-- Un ítem = una ruta: una OP puede llevar jersey y pantalón, cada uno en otra línea.
ALTER TABLE costeo.linea_produccion
  ADD COLUMN id_ruta INTEGER
    REFERENCES produccion.ruta (id_ruta) ON DELETE RESTRICT,
  -- NOT NULL con default constante: "vacío" es NORMAL, y agregar la columna no
  -- reescribe la tabla.
  ADD COLUMN id_tipo_orden INTEGER NOT NULL DEFAULT 1
    REFERENCES produccion.tipo_orden (id_tipo_orden) ON DELETE RESTRICT,
  ADD COLUMN fecha_exportacion TIMESTAMPTZ(3);

CREATE INDEX idx_linea_ruta ON costeo.linea_produccion (id_ruta) WHERE id_ruta IS NOT NULL;
CREATE INDEX idx_linea_tipo_orden ON costeo.linea_produccion (id_tipo_orden)
  WHERE id_tipo_orden <> 1;

ALTER TABLE costeo.orden_produccion ADD COLUMN fecha_exportacion TIMESTAMPTZ(3);

-- Normaliza lo ya cargado. La columna de texto `prioridad` NO se toca: queda como
-- registro de lo que decía la plantilla ("\"RUSH\"", "!!RUSH!!"). Lo que no se
-- reconozca queda como NORMAL.
UPDATE costeo.linea_produccion l
SET id_tipo_orden = t.id_tipo_orden
FROM produccion.tipo_orden t
WHERE l.prioridad IS NOT NULL
  AND t.codigo <> 'NORMAL'
  AND upper(regexp_replace(l.prioridad, '[^A-Za-z]', '', 'g')) = t.codigo;

-- El tablero gerencial (Superset) lee solo el schema `analitica`; las vistas de
-- producción llegan en su fase.
