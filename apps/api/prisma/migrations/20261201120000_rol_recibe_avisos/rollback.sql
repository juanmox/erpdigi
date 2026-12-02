-- Revierte 20261201120000_rol_recibe_avisos. Los avisos vuelven a seguir al permiso.
ALTER TABLE "core"."roles" DROP COLUMN IF EXISTS "recibe_avisos";
