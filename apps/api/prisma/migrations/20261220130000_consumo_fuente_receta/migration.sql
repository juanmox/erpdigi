-- De dónde sale el papel de cada consumo (docs/06, Fase 2). El interruptor nace APAGADO:
-- mientras no se prenda, todo sigue saliendo de Consumo Estándar como hoy.
ALTER TABLE "core"."empresas" ADD COLUMN "consumo_desde_receta" BOOLEAN NOT NULL DEFAULT FALSE;

-- Con default constante no se reescribe la tabla; ninguna fila existente se toca con UPDATE.
ALTER TABLE "costeo"."consumo_papel"
  ADD COLUMN "fuente_consumo" VARCHAR(10) NOT NULL DEFAULT 'ESTANDAR',
  ADD COLUMN "yd_por_pieza"   DECIMAL(14,6);

ALTER TABLE "costeo"."consumo_papel" ADD CONSTRAINT "ck_consumo_papel_fuente" CHECK (
  ("fuente_consumo" = 'ESTANDAR' AND "yd_por_pieza" IS NULL)
  OR ("fuente_consumo" = 'RECETA' AND "yd_por_pieza" IS NOT NULL AND "yd_por_pieza" > 0 AND "id_consumo_estandar" IS NULL)
);
