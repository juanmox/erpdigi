-- Reposiciones: el consumo lo asigna el equipo de impresión, POR DEFECTO.
--
-- Quien registra ya no escribe tela ni yardas. Después, impresión asigna a cada defecto
-- su impresora, su tela y sus yardas de papel y tela. Las columnas de la cabecera se
-- conservan (yardas = suma; tela, impresora, rollo y tipo de papel = los del primer
-- defecto con papel) para que el rollo, los reportes y las vistas sigan funcionando.
--
-- Además: los datos que pide la hoja FR-RE-0002 (fecha de exportación, prioridad y
-- solicitante) para las plantas que la usan, y las equivalencias de nombres con esa hoja.

-- ── 1. Por defecto ──
ALTER TABLE costeo.reposicion_defecto
  ADD COLUMN id_insumo_tela INTEGER,
  ADD COLUMN id_impresora INTEGER,
  ADD COLUMN id_montaje_rollo INTEGER,
  ADD COLUMN id_tipo_papel INTEGER,
  ADD CONSTRAINT reposicion_defecto_id_insumo_tela_fkey FOREIGN KEY (id_insumo_tela)
    REFERENCES recetas.insumos (id_insumo) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT reposicion_defecto_id_impresora_fkey FOREIGN KEY (id_impresora)
    REFERENCES costeo.impresora (id_impresora) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT reposicion_defecto_id_montaje_rollo_fkey FOREIGN KEY (id_montaje_rollo)
    REFERENCES costeo.montaje_rollo (id_montaje_rollo) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT reposicion_defecto_id_tipo_papel_fkey FOREIGN KEY (id_tipo_papel)
    REFERENCES costeo.tipo_papel (id_tipo_papel) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Lo ya registrado tenía una sola tela e impresora por reposición: se copia a sus defectos.
-- (Solo se toca reposicion_defecto: un UPDATE sobre reposicion reevaluaría el CHECK viejo.)
UPDATE costeo.reposicion_defecto d
   SET id_insumo_tela = r.id_insumo_tela,
       id_impresora = r.id_impresora,
       id_montaje_rollo = r.id_montaje_rollo,
       id_tipo_papel = r.id_tipo_papel
  FROM costeo.reposicion r
 WHERE r.id_reposicion = d.id_reposicion
   AND r.tipo = 'REIMPRESION';

-- ── 2. Cabecera ──
ALTER TABLE costeo.reposicion
  ADD COLUMN consumo_asignado_en TIMESTAMPTZ(3),
  ADD COLUMN consumo_asignado_por INTEGER,
  ADD COLUMN fecha_exportacion DATE,
  ADD COLUMN prioridad_despacho VARCHAR(40),
  ADD COLUMN solicitante VARCHAR(80),
  -- Cuándo llegó a FR-RE-0002. NULL con el consumo asignado = todavía falta enviarla.
  ADD COLUMN solicitud_enviada_en TIMESTAMPTZ(3),
  ADD CONSTRAINT reposicion_consumo_asignado_por_fkey FOREIGN KEY (consumo_asignado_por)
    REFERENCES core.usuarios (id_usuario) ON DELETE SET NULL ON UPDATE CASCADE;

-- Una reimpresión ya puede nacer sin tela ni yardas; se exigen cuando se asigna el consumo.
ALTER TABLE costeo.reposicion DROP CONSTRAINT ck_reposicion_tipo_regla;
ALTER TABLE costeo.reposicion
  ADD CONSTRAINT ck_reposicion_tipo_regla CHECK (
    CASE tipo
      WHEN 'MATERIALES' THEN
        id_impresora IS NULL
        AND id_tipo_papel IS NULL
        AND id_montaje_rollo IS NULL
        AND id_insumo_tela IS NULL
        AND yardas_papel = 0
        AND yardas_tela = 0
      WHEN 'REIMPRESION' THEN
        yardas_papel >= 0
        AND yardas_tela >= 0
        AND (consumo_asignado_en IS NULL OR (yardas_papel > 0 AND id_insumo_tela IS NOT NULL))
        AND (id_montaje_rollo IS NULL OR (id_impresora IS NOT NULL AND id_tipo_papel IS NOT NULL))
      ELSE false
    END
  ) NOT VALID;

-- ── 3. Qué plantas usan la hoja FR-RE-0002 ──
ALTER TABLE costeo.area_reposicion
  ADD COLUMN hoja_solicitudes BOOLEAN NOT NULL DEFAULT false;
UPDATE costeo.area_reposicion SET hoja_solicitudes = true WHERE codigo = 'DT1';

-- ── 4. Equivalencias de nombres con FR-RE-0002 ──
-- La hoja usa listas propias. Sin equivalencia se escribe el nombre del ERP.
-- clave: nombre del defecto o del departamento, "Deporte|ESTILO", o código de la tela.
CREATE TABLE costeo.equivalencia_hoja (
  id_equivalencia_hoja SERIAL PRIMARY KEY,
  tipo VARCHAR(20) NOT NULL,
  clave VARCHAR(120) NOT NULL,
  valor VARCHAR(60) NOT NULL,
  CONSTRAINT ck_equivalencia_hoja_tipo CHECK (tipo IN ('DEFECTO', 'DEPARTAMENTO', 'PRENDA', 'TELA'))
);
CREATE UNIQUE INDEX uq_equivalencia_hoja ON costeo.equivalencia_hoja (tipo, clave);

-- ── 5. La vista por defecto gana su tela e impresora (al final, no rompe tableros) ──
CREATE OR REPLACE VIEW analitica.v_reposicion_defectos AS
 SELECT rd.id_reposicion_defecto,
    r.id_reposicion,
    op.id_empresa,
    r.fecha,
    (r.fecha AT TIME ZONE 'America/Guatemala'::text)::date AS fecha_dia,
    to_char((r.fecha AT TIME ZONE 'America/Guatemala'::text), 'YYYY-MM'::text) AS anio_mes,
    r.codigo_repo,
    r.tipo,
    op.codigo AS codigo_op,
    cli.nombre AS cliente,
    rd.orden,
    dep.nombre AS departamento,
    emp.nombres AS responsable,
    d.nombre AS defecto,
    d.categoria AS defecto_categoria,
    d.imputable_a,
    rd.yardas_papel,
    rd.yardas_tela,
    ar.codigo AS area,
    ins.descripcion AS tela,
    imp.codigo AS impresora
   FROM costeo.reposicion_defecto rd
     JOIN costeo.reposicion r ON r.id_reposicion = rd.id_reposicion
     JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
     LEFT JOIN recetas.clientes cli ON cli.id_cliente = op.id_cliente
     LEFT JOIN costeo.departamento dep ON dep.id_departamento = rd.id_departamento
     LEFT JOIN costeo.empleado emp ON emp.id_empleado = rd.id_empleado
     LEFT JOIN costeo.defecto d ON d.id_defecto = rd.id_defecto
     LEFT JOIN costeo.area_reposicion ar ON ar.id_area = r.id_area
     LEFT JOIN recetas.insumos ins ON ins.id_insumo = rd.id_insumo_tela
     LEFT JOIN costeo.impresora imp ON imp.id_impresora = rd.id_impresora
  WHERE r.anulado_en IS NULL
    AND r.estado IN ('POR_IMPRIMIR', 'POR_DESPACHAR', 'POR_RECOGER', 'DESPACHADA', 'HISTORICA');
