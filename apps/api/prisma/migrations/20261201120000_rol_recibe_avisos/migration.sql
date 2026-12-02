-- Avisos solo para quien participa: casilla "Recibe avisos" por rol.
--
-- Hasta hoy el aviso de reposiciones (toast, contador del menú y notificación de
-- Windows) seguía al PERMISO: quien puede validar un paso recibe su aviso. ADMIN
-- tiene los permisos de todos los pasos, así que cualquier administrador recibía
-- la cola completa aunque no participara (caso real: Lissette, ADMIN + autorización
-- del paso 6, recibía los pasos 2 a 9).
--
-- Se separa "puede hacerlo" (permiso, sin cambios) de "le toca hacerlo" (aviso):
-- un aviso solo llega si el permiso viene de un rol con `recibe_avisos = true`.
-- Un administrador sigue pudiendo abrir las colas y actuar; solo deja de recibir
-- avisos por ser administrador. Si además tiene un rol de proceso, recibe lo de ese rol.
--
-- Default TRUE: todo rol existente se comporta como hasta hoy, salvo los dos que
-- por definición actúan en todo y no participan de nada en particular.
ALTER TABLE "core"."roles"
  ADD COLUMN "recibe_avisos" BOOLEAN NOT NULL DEFAULT true;

UPDATE "core"."roles"
   SET "recibe_avisos" = false
 WHERE "codigo" IN ('ADMIN', 'ADMIN_IT_COSTEO');
