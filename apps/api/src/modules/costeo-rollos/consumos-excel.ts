import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import {
  FMT_ENTERO,
  FMT_FECHA,
  FMT_FECHA_HORA,
  FMT_YD,
  dia,
  estiloEncabezado,
  instante,
  r4,
  type Celda,
  type Col,
} from '../../common/excel-hojas';

/**
 * Excel del reporte «Consumos»: solo yardas de papel, sin ningún dato de dinero.
 * Cuatro hojas: Por impresora, Por día, Detalle de consumo y Resumen.
 *
 * Todo sale de la MISMA lista de registros, así que las hojas cuadran entre sí.
 * El detalle va COMPLETO (sin recorte): por eso el libro se escribe en flujo, fila
 * por fila, en vez de armarlo entero en memoria como los demás informes.
 *
 * Los registros anulados no suman en ningún total; solo aparecen, marcados, en el
 * detalle y únicamente si se pidieron.
 */

export interface FilaConsumo {
  idConsumoPapel: number;
  fecha: Date;
  empresa: string;
  origen: string;
  idOrdenProduccion: number;
  /** null si la OP es de otra empresa: la planta es compartida, el detalle de la OP no. */
  op: string | null;
  cliente: string | null;
  item: string | null;
  producto: string | null;
  talla: string | null;
  cantidad: number | null;
  reposicion: string | null;
  impresora: string;
  /** Orden de planta de la impresora, para listarlas como en el resto del ERP. */
  ordenImpresora: number;
  rollo: string | null;
  tipoPapel: string;
  consumoYd: number;
  enguiamientoYd: number;
  enBlancoYd: number;
  enviadoPor: string;
  anulado: boolean;
  anuladoEn: Date | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
}

export interface DatosConsumos {
  generadoPor: string;
  generadoEn: Date;
  /** Texto del período, p. ej. "del 01/11/2026 al 30/11/2026". */
  periodo: string;
  /** Los demás filtros aplicados, ya redactados. */
  filtros: string[];
  incluirAnulados: boolean;
  /** Ordenadas por fecha. */
  filas: FilaConsumo[];
}

const ETIQUETA_ORIGEN: Record<string, string> = {
  PRODUCCION: 'Impresión',
  REPOSICION: 'Reposición',
  EN_BLANCO: 'Papel en blanco',
};

/** Las yardas de un registro repartidas en los cuatro conceptos. */
export function conceptos(f: FilaConsumo) {
  const esReposicion = f.origen === 'REPOSICION';
  return {
    impresion: esReposicion ? 0 : f.consumoYd,
    enguiamiento: f.enguiamientoYd,
    enBlanco: f.enBlancoYd,
    reposicion: esReposicion ? f.consumoYd : 0,
    total: f.consumoYd + f.enguiamientoYd + f.enBlancoYd,
  };
}

export interface Acumulado {
  impresion: number;
  enguiamiento: number;
  enBlanco: number;
  reposicion: number;
  total: number;
  registros: number;
  ops: Set<number>;
}

const vacio = (): Acumulado => ({
  impresion: 0,
  enguiamiento: 0,
  enBlanco: 0,
  reposicion: 0,
  total: 0,
  registros: 0,
  ops: new Set<number>(),
});

function sumar(a: Acumulado, f: FilaConsumo) {
  const c = conceptos(f);
  a.impresion += c.impresion;
  a.enguiamiento += c.enguiamiento;
  a.enBlanco += c.enBlanco;
  a.reposicion += c.reposicion;
  a.total += c.total;
  a.registros += 1;
  a.ops.add(f.idOrdenProduccion);
}

/** Día calendario de Guatemala (yyyy-mm-dd) de un instante. */
const diaGT = (d: Date) => instante(d)!.toISOString().slice(0, 10);

/** Total general, por impresora (en orden de planta) y por día. Sin anulados. */
export function resumirConsumos(filas: FilaConsumo[]) {
  const total = vacio();
  const impresoras = new Map<string, Acumulado & { orden: number }>();
  const dias = new Map<string, Acumulado>();
  for (const f of filas) {
    if (f.anulado) continue;
    sumar(total, f);
    let i = impresoras.get(f.impresora);
    if (!i)
      impresoras.set(
        f.impresora,
        (i = { ...vacio(), orden: f.ordenImpresora }),
      );
    sumar(i, f);
    const clave = diaGT(f.fecha);
    let d = dias.get(clave);
    if (!d) dias.set(clave, (d = vacio()));
    sumar(d, f);
  }
  let acumulado = 0;
  return {
    total,
    porImpresora: [...impresoras.entries()]
      .map(([impresora, a]) => ({ impresora, ...a }))
      .sort(
        (a, b) =>
          a.orden - b.orden || a.impresora.localeCompare(b.impresora, 'es'),
      ),
    porDia: [...dias.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([fecha, a]) => {
        acumulado += a.total;
        return { fecha, ...a, acumulado };
      }),
  };
}

interface Campo<T> {
  col: Col;
  v: (x: T) => Celda;
}

/** Cada cuántas filas se cede el turno, para no dejar la API sin responder. */
const FILAS_POR_TURNO = 1_000;

async function hojaEnFlujo<T>(
  wb: ExcelJS.stream.xlsx.WorkbookWriter,
  nombre: string,
  items: T[],
  campos: Campo<T>[],
) {
  const ws = wb.addWorksheet(nombre, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = campos.map((c) => ({
    width: c.col.w ?? 14,
    style: c.col.fmt ? { numFmt: c.col.fmt } : {},
  }));
  if (items.length > 0)
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: campos.length },
    };
  const encabezado = ws.addRow(campos.map((c) => c.col.h));
  encabezado.eachCell(estiloEncabezado);
  encabezado.commit();
  for (let i = 0; i < items.length; i++) {
    ws.addRow(campos.map((c) => c.v(items[i]))).commit();
    if (i % FILAS_POR_TURNO === FILAS_POR_TURNO - 1)
      await new Promise((r) => setImmediate(r));
  }
  ws.commit();
}

function camposDeConsumo<T extends Acumulado>(): Campo<T>[] {
  return [
    {
      col: { h: 'Impresión (yd)', w: 15, fmt: FMT_YD },
      v: (a) => r4(a.impresion),
    },
    {
      col: { h: 'Enguiamiento (yd)', w: 18, fmt: FMT_YD },
      v: (a) => r4(a.enguiamiento),
    },
    {
      col: { h: 'Papel en blanco (yd)', w: 20, fmt: FMT_YD },
      v: (a) => r4(a.enBlanco),
    },
    {
      col: { h: 'Reposiciones (yd)', w: 18, fmt: FMT_YD },
      v: (a) => r4(a.reposicion),
    },
    { col: { h: 'Total (yd)', w: 14, fmt: FMT_YD }, v: (a) => r4(a.total) },
    {
      col: { h: 'Registros', w: 11, fmt: FMT_ENTERO },
      v: (a) => a.registros,
    },
    {
      col: { h: 'OP distintas', w: 13, fmt: FMT_ENTERO },
      v: (a) => a.ops.size,
    },
  ];
}

function camposDetalle(conAnulados: boolean): Campo<FilaConsumo>[] {
  const campos: Campo<FilaConsumo>[] = [
    {
      col: { h: 'Fecha', w: 17, fmt: FMT_FECHA_HORA },
      v: (f) => instante(f.fecha),
    },
    { col: { h: 'Empresa', w: 12 }, v: (f) => f.empresa },
    {
      col: { h: 'Tipo', w: 16 },
      v: (f) => ETIQUETA_ORIGEN[f.origen] ?? f.origen,
    },
    { col: { h: 'OP', w: 13 }, v: (f) => f.op },
    { col: { h: 'Cliente', w: 22 }, v: (f) => f.cliente },
    { col: { h: 'Ítem', w: 17 }, v: (f) => f.item },
    { col: { h: 'Producto', w: 19 }, v: (f) => f.producto },
    { col: { h: 'Talla', w: 9 }, v: (f) => f.talla },
    { col: { h: 'Piezas', w: 9, fmt: FMT_ENTERO }, v: (f) => f.cantidad },
    { col: { h: 'Reposición', w: 13 }, v: (f) => f.reposicion },
    { col: { h: 'Impresora', w: 12 }, v: (f) => f.impresora },
    { col: { h: 'Rollo', w: 19 }, v: (f) => f.rollo },
    { col: { h: 'Tipo de papel', w: 30 }, v: (f) => f.tipoPapel },
    {
      col: { h: 'Impresión (yd)', w: 15, fmt: FMT_YD },
      v: (f) => r4(conceptos(f).impresion),
    },
    {
      col: { h: 'Enguiamiento (yd)', w: 18, fmt: FMT_YD },
      v: (f) => r4(conceptos(f).enguiamiento),
    },
    {
      col: { h: 'Papel en blanco (yd)', w: 20, fmt: FMT_YD },
      v: (f) => r4(conceptos(f).enBlanco),
    },
    {
      col: { h: 'Reposiciones (yd)', w: 18, fmt: FMT_YD },
      v: (f) => r4(conceptos(f).reposicion),
    },
    {
      col: { h: 'Total (yd)', w: 14, fmt: FMT_YD },
      v: (f) => r4(conceptos(f).total),
    },
    { col: { h: 'Enviado por', w: 20 }, v: (f) => f.enviadoPor },
  ];
  if (conAnulados)
    campos.push(
      {
        col: { h: 'Estado', w: 10 },
        v: (f) => (f.anulado ? 'Anulado' : 'Vigente'),
      },
      {
        col: { h: 'Anulado el', w: 17, fmt: FMT_FECHA_HORA },
        v: (f) => instante(f.anuladoEn),
      },
      { col: { h: 'Anulado por', w: 18 }, v: (f) => f.anuladoPor },
      {
        col: { h: 'Motivo de la anulación', w: 40 },
        v: (f) => f.motivoAnulacion,
      },
    );
  return campos;
}

export async function construirExcelConsumos(
  d: DatosConsumos,
): Promise<Buffer> {
  const salida = new PassThrough();
  const trozos: Buffer[] = [];
  salida.on('data', (t: Buffer) => trozos.push(t));
  const terminado = new Promise<void>((resolver, rechazar) => {
    salida.on('end', () => resolver());
    salida.on('error', rechazar);
  });
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: salida,
    useStyles: true,
    useSharedStrings: false,
  });
  wb.creator = 'Digitexsa ERP';
  wb.created = d.generadoEn;

  const r = resumirConsumos(d.filas);

  await hojaEnFlujo(wb, 'Por impresora', r.porImpresora, [
    { col: { h: 'Impresora', w: 13 }, v: (a) => a.impresora },
    ...camposDeConsumo<(typeof r.porImpresora)[number]>(),
  ]);
  await hojaEnFlujo(wb, 'Por día', r.porDia, [
    { col: { h: 'Fecha', w: 13, fmt: FMT_FECHA }, v: (a) => dia(a.fecha) },
    ...camposDeConsumo<(typeof r.porDia)[number]>(),
    {
      col: { h: 'Acumulado (yd)', w: 16, fmt: FMT_YD },
      v: (a) => r4(a.acumulado),
    },
  ]);
  await hojaEnFlujo(
    wb,
    'Detalle de consumo',
    d.filas,
    camposDetalle(d.incluirAnulados),
  );

  // ── Resumen: solo lo básico ──
  const rs = wb.addWorksheet('Resumen');
  rs.columns = [{ width: 28 }, { width: 18 }];
  const linea = (celdas: Celda[], fuente?: Partial<ExcelJS.Font>) => {
    const fila = rs.addRow(celdas);
    if (fuente) fila.font = fuente;
    fila.commit();
  };
  linea(['Consumo de papel'], { bold: true, size: 14 });
  linea([`Período: ${d.periodo}`]);
  if (d.filtros.length > 0) linea([`Filtros: ${d.filtros.join(' · ')}`]);
  linea([
    `Generado el ${instante(d.generadoEn)!.toLocaleString('es-GT', { timeZone: 'UTC' })} por ${d.generadoPor}`,
  ]);
  linea([]);
  const titulos = rs.addRow(['Concepto', 'Yardas']);
  titulos.eachCell(estiloEncabezado);
  titulos.commit();
  const valor = (etiqueta: string, n: number, fmt: string, negrita = false) => {
    const fila = rs.addRow([etiqueta, n]);
    fila.getCell(2).numFmt = fmt;
    if (negrita) fila.font = { bold: true };
    fila.commit();
  };
  valor('Impresión', r4(r.total.impresion)!, FMT_YD);
  valor('Enguiamiento', r4(r.total.enguiamiento)!, FMT_YD);
  valor('Papel en blanco', r4(r.total.enBlanco)!, FMT_YD);
  valor('Reposiciones', r4(r.total.reposicion)!, FMT_YD);
  valor('Total consumido', r4(r.total.total)!, FMT_YD, true);
  linea([]);
  valor('Registros de consumo', r.total.registros, FMT_ENTERO);
  valor('OP distintas', r.total.ops.size, FMT_ENTERO);
  rs.commit();

  await wb.commit();
  await terminado;
  return Buffer.concat(trozos);
}
