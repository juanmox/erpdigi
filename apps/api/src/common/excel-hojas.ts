import type ExcelJS from 'exceljs';

/**
 * Piezas comunes para armar libros de Excel con el estilo del ERP: encabezado
 * azul, primera fila congelada y autofiltro. Las usan los informes nuevos; los
 * anteriores (materiales, reposiciones) traen su propia copia y no se tocaron.
 */

export const AZUL = 'FF203080';
export const FMT_FECHA = 'dd/mm/yyyy';
export const FMT_FECHA_HORA = 'dd/mm/yyyy hh:mm';
export const FMT_YD = '#,##0.00';
export const FMT_Q = '#,##0.00';
export const FMT_ENTERO = '#,##0';
export const FMT_PCT = '0.0%';

export type Celda = string | number | boolean | Date | null;

export interface Col {
  h: string;
  w?: number;
  fmt?: string;
}

/** yyyy-mm-dd -> Date a medianoche UTC: Excel lo muestra como ese mismo día. */
export const dia = (d: string | null): Date | null =>
  d ? new Date(`${d}T00:00:00.000Z`) : null;

/**
 * Un instante como hora de Guatemala. ExcelJS escribe los campos UTC de la
 * fecha, así que se corre -6 h para que la celda muestre la hora local.
 * (Guatemala es UTC-6 fijo, sin horario de verano: ver `dia-guatemala.ts`.)
 */
export const instante = (d: Date | null): Date | null =>
  d ? new Date(d.getTime() - 6 * 3600_000) : null;

/** Redondea para que la suma de muchos decimales de coma flotante no ensucie el archivo. */
export const r4 = (n: number | null): number | null =>
  n == null ? null : Math.round(n * 1e4) / 1e4;

export function estiloEncabezado(c: ExcelJS.Cell) {
  c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
  c.alignment = { vertical: 'middle', wrapText: true };
}

/** Hoja de tabla: encabezado, anchos, formatos, fila congelada y autofiltro. */
export function hoja(
  wb: ExcelJS.Workbook,
  nombre: string,
  cols: Col[],
  filas: Celda[][],
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(nombre);
  ws.addRow(cols.map((c) => c.h)).eachCell(estiloEncabezado);
  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.w ?? 14;
    if (c.fmt) col.numFmt = c.fmt;
  });
  for (const f of filas) ws.addRow(f);
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  if (filas.length > 0)
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: cols.length },
    };
  return ws;
}
