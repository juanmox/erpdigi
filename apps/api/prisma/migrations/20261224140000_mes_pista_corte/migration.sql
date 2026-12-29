-- MES: al importar una orden, el ítem entra a la vez a Diseño y a Corte. Cada estación le
-- da salida por su lado, así que un ítem lleva dos "pistas" de bultos: la PRINCIPAL (la ruta
-- de siempre, que arranca en Diseño) y la de CORTE (la tela). Cada pista suma por separado
-- la cantidad del ítem.

ALTER TABLE produccion.bulto
  ADD COLUMN pista VARCHAR(10) NOT NULL DEFAULT 'PRINCIPAL';
ALTER TABLE produccion.bulto
  ADD CONSTRAINT ck_bulto_pista CHECK (pista IN ('PRINCIPAL', 'CORTE'));
CREATE INDEX idx_bulto_linea_pista ON produccion.bulto (id_linea_produccion, pista);

-- Estación que trabaja en paralelo a la ruta principal del ítem (Corte).
ALTER TABLE produccion.estacion
  ADD COLUMN paralela BOOLEAN NOT NULL DEFAULT false;
UPDATE produccion.estacion SET paralela = true WHERE codigo = 'COR';
