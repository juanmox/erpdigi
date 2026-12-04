-- Edición de datos de una reposición por un administrador (2026-12-04): nueva acción
-- en la línea de tiempo. No toca datos.
ALTER TABLE costeo.reposicion_evento DROP CONSTRAINT ck_reposicion_evento_accion;
ALTER TABLE costeo.reposicion_evento
  ADD CONSTRAINT ck_reposicion_evento_accion CHECK (
    accion IN ('CREAR', 'VALIDAR', 'DEVOLVER', 'CORREGIR', 'IMPRIMIR', 'REIMPRIMIR', 'PREPARAR', 'DESPACHAR', 'ANULAR', 'SIN_VALIDACION', 'ASIGNAR_IMPRESORA', 'EDITAR')
  );
