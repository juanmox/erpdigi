-- Receta por talla (docs/06, Fase 1). Solo AGREGA: ninguna tabla, columna ni vista existente
-- cambia de significado. `desarrollo_insumos.consumo` sigue siendo el valor de la talla base,
-- así que costos, cotizaciones y hoja de ruta dan lo mismo que antes.

-- Corrido de cada receta y estado de liberación de cada talla.
CREATE TABLE "recetas"."desarrollo_talla" (
  "id_desarrollo"     INTEGER NOT NULL,
  "id_talla"          INTEGER NOT NULL,
  "liberada_en"       TIMESTAMPTZ(3),
  "liberada_por"      INTEGER,
  "motivo_liberacion" TEXT,
  -- Yardas de papel de rollo por pieza, CONGELADAS al liberar: es lo único que la captura de
  -- consumo lee de la receta. Editar otra cosa después no mueve lo que se descuenta del rollo.
  "yd_papel"          DECIMAL(14,6),
  "reabierta_en"      TIMESTAMPTZ(3),
  "reabierta_por"     INTEGER,
  "motivo_reapertura" TEXT,
  CONSTRAINT "desarrollo_talla_pkey" PRIMARY KEY ("id_desarrollo", "id_talla"),
  CONSTRAINT "fk_destalla_desarrollo" FOREIGN KEY ("id_desarrollo")
    REFERENCES "recetas"."desarrollos"("id_desarrollo") ON DELETE CASCADE,
  CONSTRAINT "fk_destalla_talla" FOREIGN KEY ("id_talla") REFERENCES "recetas"."tallas"("id_talla"),
  CONSTRAINT "fk_destalla_liberada_por" FOREIGN KEY ("liberada_por")
    REFERENCES "core"."usuarios"("id_usuario") ON DELETE RESTRICT,
  CONSTRAINT "ck_desarrollo_talla_liberada" CHECK (
    ("liberada_en" IS NULL AND "liberada_por" IS NULL AND "yd_papel" IS NULL)
    OR ("liberada_en" IS NOT NULL AND "liberada_por" IS NOT NULL AND "yd_papel" IS NOT NULL AND "yd_papel" > 0)
  )
);

-- `varia_por_talla`: la línea tiene un valor por talla. `talla_decidida`: alguien ya decidió
-- (varía o igual en todas); el prellenado en lote no vuelve a tocar esa línea.
ALTER TABLE "recetas"."desarrollo_insumos"
  ADD COLUMN "varia_por_talla" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "talla_decidida"  BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "recetas"."desarrollo_insumos"
  ADD CONSTRAINT "uq_desins_linea_desarrollo" UNIQUE ("id_desarrollo_insumo", "id_desarrollo");

-- Valor de una línea en una talla distinta de la base. 0 = no lleva en esa talla (etiquetas).
CREATE TABLE "recetas"."desarrollo_insumo_talla" (
  "id_desarrollo_insumo" INTEGER NOT NULL,
  "id_desarrollo"        INTEGER NOT NULL,
  "id_talla"             INTEGER NOT NULL,
  "consumo"              DECIMAL(14,6) NOT NULL,
  "estado"               VARCHAR(10) NOT NULL DEFAULT 'SUGERIDO',
  "origen"               VARCHAR(10) NOT NULL,
  "actualizado_por"      INTEGER,
  "actualizado_en"       TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "desarrollo_insumo_talla_pkey" PRIMARY KEY ("id_desarrollo_insumo", "id_talla"),
  CONSTRAINT "fk_desinstalla_linea" FOREIGN KEY ("id_desarrollo_insumo", "id_desarrollo")
    REFERENCES "recetas"."desarrollo_insumos"("id_desarrollo_insumo", "id_desarrollo") ON DELETE CASCADE,
  CONSTRAINT "fk_desinstalla_corrido" FOREIGN KEY ("id_desarrollo", "id_talla")
    REFERENCES "recetas"."desarrollo_talla"("id_desarrollo", "id_talla") ON DELETE CASCADE,
  CONSTRAINT "ck_desinstalla_consumo" CHECK ("consumo" >= 0),
  CONSTRAINT "ck_desinstalla_estado" CHECK ("estado" IN ('SUGERIDO', 'VALIDADO')),
  CONSTRAINT "ck_desinstalla_origen" CHECK ("origen" IN ('PRODUCTO', 'GENERAL', 'MANUAL', 'COPIA', 'ETIQUETA', 'EXCEL'))
);
CREATE INDEX "idx_desinstalla_desarrollo" ON "recetas"."desarrollo_insumo_talla" ("id_desarrollo");

-- Proporción general de cada talla contra la L. Solo sirve para SUGERIR.
CREATE TABLE "recetas"."talla_factor" (
  "id_talla" INTEGER NOT NULL,
  "factor"   DECIMAL(6,4) NOT NULL,
  CONSTRAINT "talla_factor_pkey" PRIMARY KEY ("id_talla"),
  CONSTRAINT "fk_tallafactor_talla" FOREIGN KEY ("id_talla") REFERENCES "recetas"."tallas"("id_talla"),
  CONSTRAINT "ck_tallafactor_factor" CHECK ("factor" > 0)
);
-- Por nombre y no por id: los ids de talla difieren entre ambientes.
INSERT INTO "recetas"."talla_factor" ("id_talla", "factor")
SELECT t."id_talla", v.factor
FROM "recetas"."tallas" t
JOIN (VALUES ('YS', 0.706), ('YM', 0.758), ('YL', 0.854), ('YXL', 0.861), ('XS', 0.875), ('S', 0.913),
             ('M', 0.959), ('L', 1.000), ('XL', 1.062), ('2XL', 1.141), ('3XL', 1.233), ('4XL', 1.270)
     ) AS v(nombre, factor) ON v.nombre = t."nombre";
