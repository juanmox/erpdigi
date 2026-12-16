-- El correo deja de ser único: varias personas comparten uno (carga masiva de
-- usuarios, 2026-12-16). No identifica a nadie, el login es por username.
DROP INDEX "core"."usuarios_email_key";
CREATE INDEX "usuarios_email_idx" ON "core"."usuarios"("email");
