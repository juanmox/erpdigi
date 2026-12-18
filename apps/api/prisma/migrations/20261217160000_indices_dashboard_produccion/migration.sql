-- Índices para el "Dashboard Prod.": filtra los ítems por fecha del cliente y por
-- fecha de exportación (con empresa), y hoy ninguna de las dos columnas tiene
-- índice (51 mil ítems). Solo índices: no cambia ningún dato.
CREATE INDEX IF NOT EXISTS "idx_linea_empresa_fecha_cliente"
  ON "costeo"."linea_produccion" ("id_empresa", "fecha_cliente");

CREATE INDEX IF NOT EXISTS "idx_linea_empresa_fecha_exportacion"
  ON "costeo"."linea_produccion" ("id_empresa", "fecha_exportacion")
  WHERE "fecha_exportacion" IS NOT NULL;
