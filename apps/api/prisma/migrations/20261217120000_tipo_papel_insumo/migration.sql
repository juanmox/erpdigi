-- El tipo de papel se liga con su insumo del catálogo: de ahí sale el CÓDIGO que lleva la
-- requisición de bodega (antes la fila del papel salía sin código). Opcional: un papel sin
-- ligar sigue saliendo, solo que sin código. Varios tipos pueden compartir insumo.
ALTER TABLE "costeo"."tipo_papel" ADD COLUMN "id_insumo" INTEGER;
ALTER TABLE "costeo"."tipo_papel"
  ADD CONSTRAINT "tipo_papel_id_insumo_fkey" FOREIGN KEY ("id_insumo")
  REFERENCES "recetas"."insumos"("id_insumo") ON DELETE NO ACTION ON UPDATE NO ACTION;
CREATE INDEX "tipo_papel_id_insumo_idx" ON "costeo"."tipo_papel"("id_insumo") WHERE "id_insumo" IS NOT NULL;

-- Solo los que el nombre deja claros; el resto se liga a mano (se resuelve por código, nunca por id).
UPDATE "costeo"."tipo_papel" t SET "id_insumo" = i."id_insumo"
FROM (VALUES
  ('HIGH_SPEED', '173002'),
  ('DIGITAL_PROTECT_100', '173015'),
  ('TEXTPRINT_XP_105_K2_1000', '173014')
) AS m(tipo, insumo)
JOIN "recetas"."insumos" i ON i."codigo" = m.insumo
WHERE t."codigo" = m.tipo AND t."id_insumo" IS NULL;
