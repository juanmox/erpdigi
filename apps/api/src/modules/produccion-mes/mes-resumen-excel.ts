import ExcelJS from 'exceljs';
import { estiloEncabezado, FMT_ENTERO, hoja } from '../../common/excel-hojas';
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
