-- Rollback de 20261224140000_mes_pista_corte. Los bultos de la pista de Corte se borran
-- con su historia (lecturas automáticas y movimientos) porque ya no tendrían dónde vivir.
DELETE FROM produccion.contenedor_bulto WHERE id_bulto IN (SELECT id_bulto FROM produccion.bulto WHERE pista = 'CORTE');
DELETE FROM produccion.movimiento WHERE id_bulto IN (SELECT id_bulto FROM produccion.bulto WHERE pista = 'CORTE');
DELETE FROM produccion.bulto WHERE pista = 'CORTE';
DELETE FROM produccion.lectura l
 WHERE l.origen = 'AUTOMATICO' AND l.motivo = 'Ingreso automático al importar la orden'
   AND NOT EXISTS (SELECT 1 FROM produccion.movimiento m WHERE m.id_lectura = l.id_lectura);
ALTER TABLE produccion.estacion DROP COLUMN paralela;
DROP INDEX produccion.idx_bulto_linea_pista;
ALTER TABLE produccion.bulto DROP CONSTRAINT ck_bulto_pista;
ALTER TABLE produccion.bulto DROP COLUMN pista;
