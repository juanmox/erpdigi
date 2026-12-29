import ExcelJS from 'exceljs';
import { estiloEncabezado, FMT_ENTERO, hoja } from '../../common/excel-hojas';
import type { PrendasPorEstacion } from '../../common/mes-prendas-estaciones';
import type { Grupo, ResumenPrendas } from '../../common/mes-resumen-prendas';

export type ResumenConEstacion = ResumenPrendas & {
  generadoEn: Date;
  estacion: { codigo: string; nombre: string };
};

const SIN_DESGLOSE = 'Sin desglose';
const enGuatemala = (d: Date) =>
  d.toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false });

/** El resumen de prendas en Excel: la matriz como se lee y dos tablas planas. */
export async function excelResumenPrendas(
  r: ResumenConEstacion,
  alcance: string,
): Promise<{ buffer: ExcelJS.Buffer; nombre: string }> {
  const wb = new ExcelJS.Workbook();
  matriz(wb, r, alcance);

  const porTalla = r.estilos.flatMap((e) =>
    e.deportes.flatMap((d) => [
      ...d.porTalla.map((t) => [e.estilo, d.deporte, t.talla, t.cantidad]),
      ...(d.sinDesglose > 0
        ? [[e.estilo, d.deporte, SIN_DESGLOSE, d.sinDesglose]]
        : []),
    ]),
  );
  hoja(
    wb,
    'Por talla',
    [
      { h: 'Estilo', w: 18 },
      { h: 'Deporte', w: 18 },
      { h: 'Talla', w: 14 },
      { h: 'Prendas', w: 12, fmt: FMT_ENTERO },
    ],
    porTalla,
  );
  hoja(
    wb,
    'Por OP',
    [
      { h: 'Estilo', w: 18 },
      { h: 'Deporte', w: 18 },
      { h: 'OP', w: 16 },
      { h: 'Prendas', w: 12, fmt: FMT_ENTERO },
    ],
    r.estilos.flatMap((e) =>
      e.deportes.flatMap((d) =>
        d.ordenes.map((o) => [e.estilo, d.deporte, o.codigo, o.piezas]),
      ),
    ),
  );

  const dia = r.generadoEn.toLocaleDateString('en-CA', {
    timeZone: 'America/Guatemala',
  });
  return {
    buffer: await wb.xlsx.writeBuffer(),
    nombre: `resumen_prendas_${r.estacion.codigo}_${dia}.xlsx`,
  };
}

/** Estilo y deporte hacia abajo, tallas hacia los lados, con totales. */
function matriz(wb: ExcelJS.Workbook, r: ResumenConEstacion, alcance: string) {
  const ws = wb.addWorksheet('Resumen');
  const conSinDesglose = r.estilos.some((e) => e.sinDesglose > 0);
  const columnas = [
    'Estilo',
    'Deporte',
    ...r.tallas,
    ...(conSinDesglose ? [SIN_DESGLOSE] : []),
    'Total',
  ];
  const fila = (estilo: string, deporte: string, g: Grupo) => {
    const de = new Map(g.porTalla.map((t) => [t.talla, t.cantidad]));
    return ws.addRow([
      estilo,
      deporte,
      ...r.tallas.map((t) => de.get(t) ?? null),
      ...(conSinDesglose ? [g.sinDesglose || null] : []),
      g.total,
    ]);
  };

  ws.addRow([
    `${r.estacion.nombre}: ${r.ordenes} OP · ${r.piezas} prendas${r.yardas > 0 ? ` · ${r.yardas} yd de servicio` : ''}`,
  ]).font = { bold: true, size: 14 };
  ws.addRow([
    [`Al ${enGuatemala(r.generadoEn)}`, alcance].filter(Boolean).join(' · '),
  ]);
  ws.addRow([]);
  ws.addRow(columnas).eachCell(estiloEncabezado);

  for (const e of r.estilos) {
    for (const d of e.deportes) fila(e.estilo, d.deporte, d);
    const total = fila(`Total de ${e.estilo}`, '', e);
    total.font = { bold: true };
    total.eachCell({ includeEmpty: true }, (c) => {
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEEEEEE' },
      };
    });
  }
  if (r.estilos.length > 1) {
    const suma = new Map<string, number>();
    for (const e of r.estilos)
      for (const t of e.porTalla)
        suma.set(t.talla, (suma.get(t.talla) ?? 0) + t.cantidad);
    fila('Total general', '', {
      total: r.piezas,
      sinDesglose: r.estilos.reduce((s, e) => s + e.sinDesglose, 0),
      porTalla: [...suma].map(([talla, cantidad]) => ({ talla, cantidad })),
    }).font = { bold: true };
  }

  columnas.forEach((_, i) => {
    const col = ws.getColumn(i + 1);
    col.width = i < 2 ? 20 : 10;
    if (i >= 2) col.numFmt = FMT_ENTERO;
  });
  ws.views = [{ state: 'frozen', ySplit: 4, xSplit: 2 }];
  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
}

export type PrendasPorEstacionConFecha = PrendasPorEstacion & {
  generadoEn: Date;
};

/** Prendas de todas las estaciones: resumen por estación, detalle por ítem y por producto. */
export async function excelPrendasPorEstacion(
  r: PrendasPorEstacionConFecha,
  alcance: string,
): Promise<{ buffer: ExcelJS.Buffer; nombre: string }> {
  const wb = new ExcelJS.Workbook();
  const colTallas = r.tallas.map((t) => ({ h: t, w: 7, fmt: FMT_ENTERO }));
  const celdasTallas = (tallas: { talla: string; cantidad: number }[]) => {
    const de = new Map(tallas.map((t) => [t.talla, t.cantidad]));
    return r.tallas.map((t) => de.get(t) ?? null);
  };

  const ws = wb.addWorksheet('Resumen');
  ws.addRow([
    `Prendas en todas las estaciones: ${r.ordenes} OP · ${r.piezas} prendas${r.yardas > 0 ? ` · ${r.yardas} yd de servicio` : ''}`,
  ]).font = { bold: true, size: 14 };
  ws.addRow([
    [`Al ${enGuatemala(r.generadoEn)}`, alcance].filter(Boolean).join(' · '),
  ]);
  ws.addRow([]);
  ws.addRow([
    'Estación',
    'OP',
    'Ítems',
    'Prendas',
    'Yardas de servicio',
  ]).eachCell(estiloEncabezado);
  for (const e of r.estaciones)
    ws.addRow([
      e.nombre,
      e.ordenes,
      e.items.length,
      e.piezas,
      e.yardas || null,
    ]);
  const total = ws.addRow([
    'Total (una OP puede estar en varias estaciones)',
    r.ordenes,
    r.estaciones.reduce((s, e) => s + e.items.length, 0),
    r.piezas,
    r.yardas || null,
  ]);
  total.font = { bold: true };
  [30, 10, 10, 12, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (let c = 2; c <= 5; c++) ws.getColumn(c).numFmt = FMT_ENTERO;
  ws.views = [{ state: 'frozen', ySplit: 4 }];

  hoja(
    wb,
    'Detalle',
    [
      { h: 'Estación', w: 16 },
      { h: 'Subestación', w: 14 },
      { h: 'Estilo', w: 14 },
      { h: 'Deporte', w: 14 },
      { h: 'Código de producto', w: 20 },
      { h: 'Descripción', w: 44 },
      { h: 'OP', w: 14 },
      { h: 'Item', w: 16 },
      ...colTallas,
      { h: SIN_DESGLOSE, w: 12, fmt: FMT_ENTERO },
      { h: 'Total', w: 10, fmt: FMT_ENTERO },
      { h: 'Unidad', w: 8 },
    ],
    r.estaciones.flatMap((e) =>
      e.items.map((i) => [
        e.nombre,
        i.subestaciones.join(', '),
        i.estilo,
        i.deporte,
        i.producto,
        i.descripcion,
        i.codigoOrden,
        i.codigoLine,
        ...celdasTallas(i.tallas),
        i.sinDesglose || null,
        i.cantidad,
        i.unidad === 'yd' ? 'yd' : 'pz',
      ]),
    ),
  );
  hoja(
    wb,
    'Por producto',
    [
      { h: 'Estación', w: 16 },
      { h: 'Estilo', w: 14 },
      { h: 'Deporte', w: 14 },
      { h: 'Código de producto', w: 20 },
      { h: 'Descripción', w: 44 },
      { h: 'OP', w: 8, fmt: FMT_ENTERO },
      ...colTallas,
      { h: SIN_DESGLOSE, w: 12, fmt: FMT_ENTERO },
      { h: 'Total', w: 10, fmt: FMT_ENTERO },
    ],
    r.estaciones.flatMap((e) =>
      e.porProducto.map((p) => [
        e.nombre,
        p.estilo,
        p.deporte,
        p.producto,
        p.descripcion,
        p.ordenes,
        ...celdasTallas(p.tallas),
        p.sinDesglose || null,
        p.piezas,
      ]),
    ),
  );

  const dia = r.generadoEn.toLocaleDateString('en-CA', {
    timeZone: 'America/Guatemala',
  });
  return {
    buffer: await wb.xlsx.writeBuffer(),
    nombre: `prendas_por_estacion_${dia}.xlsx`,
  };
}
