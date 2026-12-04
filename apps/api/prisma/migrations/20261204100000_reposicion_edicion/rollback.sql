-- Falla si ya hay eventos EDITAR: son historial y no se borran solos.
ALTER TABLE costeo.reposicion_evento DROP CONSTRAINT ck_reposicion_evento_accion;
ALTER TABLE costeo.reposicion_evento
  ADD CONSTRAINT ck_reposicion_evento_accion CHECK (
    accion IN ('CREAR', 'VALIDAR', 'DEVOLVER', 'CORREGIR', 'IMPRIMIR', 'REIMPRIMIR', 'PREPARAR', 'DESPACHAR', 'ANULAR', 'SIN_VALIDACION', 'ASIGNAR_IMPRESORA')
  );
