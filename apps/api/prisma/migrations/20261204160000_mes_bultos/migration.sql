-- MES, Fase 1: bultos, lecturas y movimientos.
-- Diseño y decisiones: docs/05-MES-SEGUIMIENTO-PRODUCCION.md
--
-- La unidad que se mueve es el BULTO: una porción de la cantidad de un ítem. Un
-- ítem no tiene bultos hasta su primera lectura (las ~45,000 líneas anteriores al
-- MES no se rellenan; la carga inicial de lo que está en proceso es otra fase), y
-- desde entonces la suma de sus bultos vivos es igual a la cantidad del ítem.
--
-- Nada se borra: cada acto es una LECTURA con sus movimientos, y cada movimiento
-- guarda cómo estaba el bulto ANTES, que es lo que permite anularla sin adivinar.

-- Despachado: la estación que fija la fecha de exportación. Es un dato del catálogo
-- y no el código 'EXP' escrito en el programa.
ALTER TABLE produccion.estacion ADD COLUMN marca_exportacion BOOLEAN NOT NULL DEFAULT false;
UPDATE produccion.estacion SET marca_exportacion = true WHERE codigo = 'EXP';

-- Para la FK compuesta de bulto: garantiza en la base que la empresa del bulto sea
-- la de su ítem (mismo recurso que orden ↔ línea).
CREATE UNIQUE INDEX ux_linea_produccion_id_empresa
  ON costeo.linea_produccion (id_linea_produccion, id_empresa);

-- ── Lectura: un acto de una persona (puede mover varios bultos) ───────────────
CREATE TABLE produccion.lectura (
  -- Lo genera el equipo: reenviar la misma lectura no la duplica.
  id_lectura       UUID PRIMARY KEY,
  id_empresa       INTEGER NOT NULL REFERENCES core.empresas (id_empresa) ON DELETE RESTRICT,
  tipo             VARCHAR(10) NOT NULL,
  id_estacion      INTEGER REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  -- La planta (DT1/DT2). Mismo catálogo físico que usan las reposiciones.
  id_area          INTEGER REFERENCES costeo.area_reposicion (id_area) ON DELETE RESTRICT,
  codigo_leido     VARCHAR(30),
  origen           VARCHAR(12) NOT NULL,
  -- Hora del equipo; la del servidor es creado_en.
  fecha_equipo     TIMESTAMPTZ(3),
  motivo           VARCHAR(300),
  dispositivo      VARCHAR(300),
  creado_en        TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  creado_por       INTEGER NOT NULL REFERENCES core.usuarios (id_usuario) ON DELETE RESTRICT,
  anulada_en       TIMESTAMPTZ(3),
  anulada_por      INTEGER REFERENCES core.usuarios (id_usuario) ON DELETE RESTRICT,
  motivo_anulacion VARCHAR(300),
  CONSTRAINT ck_lectura_tipo CHECK (tipo IN ('INGRESO', 'SALIDA', 'UNION', 'AJUSTE')),
  CONSTRAINT ck_lectura_origen CHECK (origen IN ('LECTOR', 'TECLEO', 'CAMARA', 'PANTALLA', 'AUTOMATICO')),
  CONSTRAINT ck_lectura_estacion CHECK (tipo NOT IN ('INGRESO', 'SALIDA') OR id_estacion IS NOT NULL),
  CONSTRAINT ck_lectura_anulacion CHECK (
    (anulada_en IS NULL AND anulada_por IS NULL AND motivo_anulacion IS NULL)
    OR (anulada_en IS NOT NULL AND anulada_por IS NOT NULL AND length(btrim(motivo_anulacion)) > 0)
  )
);
CREATE INDEX idx_lectura_empresa_fecha ON produccion.lectura (id_empresa, creado_en);

-- ── Bulto: dónde está cada porción de un ítem ─────────────────────────────────
CREATE TABLE produccion.bulto (
  id_bulto            SERIAL PRIMARY KEY,
  id_empresa          INTEGER NOT NULL,
  id_linea_produccion INTEGER NOT NULL,
  cantidad            INTEGER NOT NULL,
  estado              VARCHAR(12) NOT NULL,
  id_estacion         INTEGER REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  -- Último paso de SU RUTA por el que pasó: no lo cambian Hold, Devoluciones ni
  -- las estaciones que no son de ruta, así que al volver se sabe dónde iba.
  id_estacion_ruta    INTEGER REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  desde               TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  -- Del que se separó.
  id_bulto_origen     INTEGER REFERENCES produccion.bulto (id_bulto) ON DELETE RESTRICT,
  creado_en           TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  creado_por          INTEGER NOT NULL REFERENCES core.usuarios (id_usuario) ON DELETE RESTRICT,
  CONSTRAINT fk_bulto_linea FOREIGN KEY (id_linea_produccion, id_empresa)
    REFERENCES costeo.linea_produccion (id_linea_produccion, id_empresa) ON DELETE RESTRICT,
  CONSTRAINT ck_bulto_estado CHECK (estado IN ('POR_INICIAR', 'EN_PROCESO', 'TERMINADO', 'EXPORTADO', 'UNIDO', 'ANULADO')),
  -- Un bulto unido a otro o anulado queda en 0; uno vivo siempre tiene cantidad.
  CONSTRAINT ck_bulto_cantidad CHECK (
    (estado IN ('UNIDO', 'ANULADO') AND cantidad = 0)
    OR (estado NOT IN ('UNIDO', 'ANULADO') AND cantidad > 0)
  ),
  CONSTRAINT ck_bulto_estacion CHECK (
    (estado = 'POR_INICIAR' AND id_estacion IS NULL)
    OR (estado IN ('EN_PROCESO', 'TERMINADO', 'EXPORTADO') AND id_estacion IS NOT NULL)
    OR estado IN ('UNIDO', 'ANULADO')
  )
);
CREATE INDEX idx_bulto_linea ON produccion.bulto (id_linea_produccion);
-- Lo que hay en planta: lo que consultan los tableros por estación.
CREATE INDEX idx_bulto_vivo ON produccion.bulto (id_empresa, id_estacion)
  WHERE estado IN ('EN_PROCESO', 'TERMINADO');

-- ── Movimiento: qué le pasó a cada bulto en una lectura ───────────────────────
CREATE TABLE produccion.movimiento (
  id_movimiento          SERIAL PRIMARY KEY,
  id_lectura             UUID NOT NULL REFERENCES produccion.lectura (id_lectura) ON DELETE RESTRICT,
  id_bulto               INTEGER NOT NULL REFERENCES produccion.bulto (id_bulto) ON DELETE RESTRICT,
  tipo                   VARCHAR(12) NOT NULL,
  -- Cuántas prendas se movieron, se separaron, se unieron o se ajustaron.
  cantidad               INTEGER NOT NULL,
  fuera_secuencia        BOOLEAN NOT NULL DEFAULT false,
  nota                   VARCHAR(200),
  -- El bulto ANTES de la lectura (NULL = la lectura lo creó).
  antes_cantidad         INTEGER,
  antes_estado           VARCHAR(12),
  antes_id_estacion      INTEGER REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  antes_id_estacion_ruta INTEGER REFERENCES produccion.estacion (id_estacion) ON DELETE RESTRICT,
  antes_desde            TIMESTAMPTZ(3),
  -- Y DESPUÉS, para la línea de tiempo.
  despues_cantidad       INTEGER NOT NULL,
  despues_estado         VARCHAR(12) NOT NULL,
  CONSTRAINT ck_movimiento_tipo CHECK (tipo IN ('INGRESO', 'SALIDA', 'SEPARACION', 'UNION', 'AJUSTE')),
  CONSTRAINT ck_movimiento_cantidad CHECK (cantidad > 0),
  CONSTRAINT ck_movimiento_antes CHECK (
    (antes_estado IS NULL AND antes_cantidad IS NULL AND antes_desde IS NULL)
    OR (antes_estado IS NOT NULL AND antes_cantidad IS NOT NULL AND antes_desde IS NOT NULL)
  ),
  -- Un bulto aparece una sola vez por lectura: es lo que hace exacta la anulación.
  CONSTRAINT ux_movimiento_lectura_bulto UNIQUE (id_lectura, id_bulto)
);
CREATE INDEX idx_movimiento_bulto ON produccion.movimiento (id_bulto, id_movimiento);
