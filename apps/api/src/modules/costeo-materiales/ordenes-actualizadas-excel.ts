import ExcelJS from 'exceljs';
import { AZUL, estiloEncabezado } from '../../common/excel-hojas';
import {
  agruparReporte,
  cantidadesDeItem,
  combinarDespachos,
  type DespachoOp,
  type HojaReporte,
  type ItemReporte,
  lineaEncabezado,
  nombreHojaSeguro,
  tallasPresentes,
  textoDespacho,
  tituloEntregas,
} from '../../common/ordenes-actualizadas';

/**
 * Libro «ORDENES ACTUALIZADAS PLANI # N»: el que Luis armaba a mano con el
 * reporte WIP del SAC, ahora desde lo cargado en Ingresos x Planificador.
 *
 * Hojas, en este orden:
 *  1. Detalle      — todas las líneas (el equivalente al «reporte wip»).
 *  2. Una por deporte — secciones con título, encabezado, filas y TOTAL.
 *  3. ENTREGAS     — por sección: OP · TOTAL · Despacho · Salida SAC · firma.
 *  4. Avisos       — solo si hay algo que revisar.
 *
 * Es una función PURA sobre datos ya resueltos: el servicio consulta y esto
 * solo pinta. Todos los totales salen de `common/ordenes-actualizadas.ts`.
 */

export interface AvisosReporte {
  /** OP de la planificación que no están cargadas en Órdenes. */
  opsSinCargar: string[];
  /** OP cargadas pero sin ítems. */
  opsSinItems: string[];
  /** Productos que se repartieron por estilo por no tener sección. */
  productosSinSeccion: {
    codigo: string;
    estilo: string | null;
    items: number;
  }[];
}

export interface DatosLibro {
  planificacion: string;
  /** yyyy-mm-dd, distintas. */
  fechasPlanificador: string[];
  /** Ya en el orden en que deben salir (OP y luego Item). */
  items: ItemReporte[];
  despachoPorOp: Map<string, DespachoOp>;
  avisos: AvisosReporte;
}

const GRIS = 'FF6B7280';
const CELESTE = 'FFDCE3F5';
const FMT_NUM = '0';
const COLS_FIJAS = 4; // OP · Cliente · Item · Descripción

const BORDE_FINO: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF9CA3AF' } },
  bottom: { style: 'thin', color: { argb: 'FF9CA3AF' } },
};

function configurarImpresion(ws: ExcelJS.Worksheet) {
  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.5,
      bottom: 0.5,
      header: 0.2,
      footer: 0.2,
    },
  };
}

export function armarLibro(d: DatosLibro): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Digitexsa ERP';
  wb.created = new Date();

  const hojas = agruparReporte(d.items);
  const usados = new Set<string>(['detalle', 'entregas', 'avisos']);
  const encabezadoDe = (opsDeHoja: string[]) =>
    lineaEncabezado(
      d.planificacion,
      d.fechasPlanificador,
      combinarDespachos(opsDeHoja.map((o) => d.despachoPorOp.get(o))),
    );

  hojaDetalle(wb, d);
  for (const h of hojas) {
    const ops = [
      ...new Set(h.secciones.flatMap((s) => s.filas.map((f) => f.op))),
    ];
    hojaDeporte(
      wb,
      h,
      nombreHojaSeguro(h.deporte, usados),
      d,
      encabezadoDe(ops),
    );
  }
  hojaEntregas(wb, hojas, d);
  hojaAvisos(wb, d.avisos);
  return wb;
}

/** Detalle: una fila por línea, con todas las tallas presentes. */
function hojaDetalle(wb: ExcelJS.Workbook, d: DatosLibro) {
  const ws = wb.addWorksheet('Detalle');
  const tallas = tallasPresentes(d.items);
  const cab = [
    'OP',
    'Cliente',
    'Item',
    'Descripción',
    'Deporte',
    'Sección',
    ...tallas.map((t) => t.nombre),
    'TOTAL',
    'Prioridad',
    'Despacho',
    'Salida SAC',
  ];
  ws.addRow(cab).eachCell(estiloEncabezado);
  [14, 24, 20, 60, 14, 30, ...tallas.map(() => 7), 9, 14, 26, 18].forEach(
    (w, i) => (ws.getColumn(i + 1).width = w),
  );
  for (const it of d.items) {
    const porTalla = new Map(it.tallas.map((t) => [t.talla, t.cantidad]));
    const c = cantidadesDeItem(it);
    const desp = d.despachoPorOp.get(it.op);
    const fila = ws.addRow([
      it.op,
      it.cliente,
      it.item,
      it.descripcion,
      it.deporte ?? '',
      it.seccion ?? '',
      ...tallas.map((t) => porTalla.get(t.nombre) || null),
      c.piezas || c.yardas || null,
      d.planificacion,
      textoDespacho(desp),
      desp?.salidas.join(', ') ?? '',
    ]);
    for (let i = 0; i < tallas.length + 1; i++)
      fila.getCell(7 + i).numFmt = FMT_NUM;
  }
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 3 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: cab.length },
  };
  configurarImpresion(ws);
}

/** Una hoja por deporte, con sus secciones apiladas. */
function hojaDeporte(
  wb: ExcelJS.Workbook,
  h: HojaReporte,
  nombre: string,
  d: DatosLibro,
  encabezado: string,
) {
  const ws = wb.addWorksheet(nombre);
  const maxTallas = Math.max(...h.secciones.map((s) => s.tallas.length), 1);
  const ultima = COLS_FIJAS + maxTallas + 3; // + TOTAL, Prioridad, Despacho

  [14, 24, 20, 60].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (let c = COLS_FIJAS + 1; c <= ultima; c++) ws.getColumn(c).width = 11;

  ws.mergeCells(1, 1, 1, ultima);
  const t = ws.getCell(1, 1);
  t.value = encabezado;
  t.font = { size: 9, italic: true, color: { argb: GRIS } };
  let r = 3;

  for (const s of h.secciones) {
    const colTotal = COLS_FIJAS + s.tallas.length + 1;
    const colPrio = colTotal + 1;
    const colDesp = colTotal + 2;
    const finSeccion = colDesp + 1;

    // Título combinado, como los de Luis.
    ws.mergeCells(r, 1, r, finSeccion);
    const tit = ws.getCell(r, 1);
    tit.value = s.titulo;
    tit.font = { bold: true, size: 14, color: { argb: AZUL } };
    tit.alignment = { horizontal: 'center', vertical: 'middle' };
    tit.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: CELESTE },
    };
    ws.getRow(r).height = 24;
    r++;

    const cab = ws.getRow(r);
    cab.getCell(1).value = 'OP';
    cab.getCell(2).value = 'Cliente';
    cab.getCell(3).value = 'Item';
    cab.getCell(4).value = 'Descripción';
    s.tallas.forEach(
      (x, i) => (cab.getCell(COLS_FIJAS + 1 + i).value = x.nombre),
    );
    cab.getCell(colTotal).value = 'TOTAL';
    cab.getCell(colPrio).value = 'Prioridad';
    cab.getCell(colDesp).value = 'Despacho';
    for (let c = 1; c <= colDesp; c++) estiloEncabezado(cab.getCell(c));
    r++;

    for (const f of s.filas) {
      const row = ws.getRow(r++);
      const porTalla = new Map(f.tallas.map((x) => [x.talla, x.cantidad]));
      const c = cantidadesDeItem(f);
      row.getCell(1).value = f.op;
      row.getCell(2).value = f.cliente;
      row.getCell(3).value = f.item;
      row.getCell(4).value = f.descripcion;
      s.tallas.forEach((x, i) => {
        const cel = row.getCell(COLS_FIJAS + 1 + i);
        cel.value = porTalla.get(x.nombre) || null; // sin cantidad: celda vacía, no 0
        cel.numFmt = FMT_NUM;
      });
      row.getCell(colTotal).value = c.piezas || c.yardas || null;
      row.getCell(colTotal).numFmt = FMT_NUM;
      row.getCell(colTotal).font = { bold: true };
      row.getCell(colPrio).value = d.planificacion;
      row.getCell(colDesp).value = textoDespacho(d.despachoPorOp.get(f.op));
    }

    // Fila TOTAL de la sección (calculada en el servidor).
    const tot = ws.getRow(r++);
    tot.getCell(4).value = 'TOTAL';
    tot.getCell(4).alignment = { horizontal: 'right' };
    s.tallas.forEach((x, i) => {
      tot.getCell(COLS_FIJAS + 1 + i).value = s.porTalla[x.nombre] || null;
      tot.getCell(COLS_FIJAS + 1 + i).numFmt = FMT_NUM;
    });
    tot.getCell(colTotal).value = s.piezas || s.yardas || null;
    tot.getCell(colTotal).numFmt = FMT_NUM;
    for (let c = 1; c <= colTotal; c++) {
      tot.getCell(c).font = { bold: true };
      tot.getCell(c).border = BORDE_FINO;
    }
    r += 2; // dos filas en blanco entre secciones
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  configurarImpresion(ws);
}

/** ENTREGAS: por sección, lo que se entrega por OP y la firma de quien recibe. */
function hojaEntregas(
  wb: ExcelJS.Workbook,
  hojas: HojaReporte[],
  d: DatosLibro,
) {
  const ws = wb.addWorksheet('ENTREGAS');
  [16, 12, 26, 18, 44].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  let r = 1;
  for (const h of hojas) {
    for (const s of h.secciones) {
      ws.mergeCells(r, 1, r, 5);
      const tit = ws.getCell(r, 1);
      tit.value = tituloEntregas(h.deporte, s.titulo);
      tit.font = { bold: true, size: 13, color: { argb: AZUL } };
      tit.alignment = { horizontal: 'center', vertical: 'middle' };
      tit.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: CELESTE },
      };
      ws.getRow(r).height = 22;
      r++;
      const cab = ws.getRow(r++);
      cab.values = [
        'OP',
        'TOTAL',
        'Despacho',
        'Salida SAC',
        'NOMBRE Y FIRMA QUIEN RECIBE',
      ];
      cab.eachCell(estiloEncabezado);
      for (const o of s.ops) {
        const desp = d.despachoPorOp.get(o.op);
        const row = ws.getRow(r++);
        row.getCell(1).value = o.op;
        // Un servicio de sublimación entrega yardas, no prendas.
        row.getCell(2).value =
          o.piezas > 0 || o.yardas === 0 ? o.piezas : `${o.yardas} yd`;
        row.getCell(2).numFmt = FMT_NUM;
        row.getCell(3).value = textoDespacho(desp);
        row.getCell(4).value = desp?.salidas.join(', ') ?? '';
        row.height = 26; // renglón alto para firmar
        for (let c = 1; c <= 5; c++) {
          row.getCell(c).border = BORDE_FINO;
          row.getCell(c).alignment = { vertical: 'middle' };
        }
      }
      r += 1;
    }
  }
  configurarImpresion(ws);
}

function hojaAvisos(wb: ExcelJS.Workbook, a: AvisosReporte) {
  const hay =
    a.opsSinCargar.length + a.opsSinItems.length + a.productosSinSeccion.length;
  if (hay === 0) return;
  const ws = wb.addWorksheet('Avisos');
  ws.addRow(['Aviso', 'Detalle', 'Qué hacer']).eachCell(estiloEncabezado);
  [34, 60, 70].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (const op of a.opsSinCargar)
    ws.addRow([
      'OP sin cargar en Órdenes',
      op,
      'El ERP no tiene los ítems de esta OP: cargarla en Órdenes y volver a generar el reporte.',
    ]);
  for (const op of a.opsSinItems)
    ws.addRow([
      'OP sin ítems',
      op,
      'La OP está cargada pero no tiene líneas de producción.',
    ]);
  for (const p of a.productosSinSeccion)
    ws.addRow([
      'Producto sin sección del reporte',
      `${p.codigo} (${p.items} ítem${p.items === 1 ? '' : 's'})`,
      `Se repartió por su estilo (${p.estilo ?? 'sin estilo'}). Asignarle una sección en Gestión de datos → Productos.`,
    ]);
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}
