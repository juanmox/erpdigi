-- Vuelve a exigir correo único. No se puede si ya hay correos repetidos: se
-- aborta sin tocar nada y hay que resolverlos a mano primero.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "core"."usuarios" WHERE "email" IS NOT NULL GROUP BY "email" HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Hay correos repetidos en core.usuarios: corregirlos antes de volver a exigir correo único';
  END IF;
END
$$;
DROP INDEX "core"."usuarios_email_idx";
CREATE UNIQUE INDEX "usuarios_email_key" ON "core"."usuarios"("email");
