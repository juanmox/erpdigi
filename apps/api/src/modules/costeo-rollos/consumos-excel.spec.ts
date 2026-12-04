import ExcelJS from 'exceljs';
import {
  construirExcelConsumos,
  resumirConsumos,
  type FilaConsumo,
} from './consumos-excel';

const fila = (x: Partial<FilaConsumo>): FilaConsumo => ({
  idConsumoPapel: 1,
  fecha: new Date('2026-11-10T18:00:00Z'),
  empresa: 'DIGITEXSA',
  origen: 'PRODUCCION',
  idOrdenProduccion: 1,
  op: '26OP000001',
  cliente: 'BSN SPORTS',
  item: '700-1',
  producto: 'P1',
  talla: 'L',
  cantidad: 2,
  reposicion: null,
  impresora: 'MS 1',
  ordenImpresora: 1,
  rollo: 'F-10-1',
  tipoPapel: 'PAPEL',
  consumoYd: 10,
  enguiamientoYd: 1,
  enBlancoYd: 0,
  enviadoPor: 'Operario',
  anulado: false,
  anuladoEn: null,
  anuladoPor: null,
  motivoAnulacion: null,
  ...x,
});

const FILAS = [
  fila({}),
  // 02:00 UTC del 11 sigue siendo el día 10 en Guatemala.
  fila({
    idConsumoPapel: 2,
    fecha: new Date('2026-11-11T02:00:00Z'),
    origen: 'REPOSICION',
    consumoYd: 4,
    enguiamientoYd: 0,
    reposicion: 'R01',
  }),
  fila({
    idConsumoPapel: 3,
    fecha: new Date('2026-11-11T15:00:00Z'),
    origen: 'EN_BLANCO',
    idOrdenProduccion: 2,
    impresora: 'MP 7',
    ordenImpresora: 7,
    consumoYd: 0,
    enguiamientoYd: 0,
    enBlancoYd: 5,
  }),
  fila({ idConsumoPapel: 4, consumoYd: 100, anulado: true }),
];

describe('reporte «Consumos»', () => {
  it('reparte las yardas por concepto, sin sumar lo anulado', () => {
    const r = resumirConsumos(FILAS);
    expect(r.total).toMatchObject({
      impresion: 10,
      enguiamiento: 1,
      enBlanco: 5,
      reposicion: 4,
      total: 20,
      registros: 3,
    });
    expect(r.total.ops.size).toBe(2);
    expect(r.porImpresora.map((x) => [x.impresora, x.total])).toEqual([
      ['MS 1', 15],
      ['MP 7', 5],
    ]);
    expect(r.porDia.map((x) => [x.fecha, x.total, x.acumulado])).toEqual([
      ['2026-11-10', 15, 15],
      ['2026-11-11', 5, 20],
    ]);
  });

  const libro = async (incluirAnulados: boolean) => {
    const buffer = await construirExcelConsumos({
      generadoPor: 'Alguien',
      generadoEn: new Date('2026-12-04T18:00:00Z'),
      periodo: 'todo lo registrado',
      filtros: [],
      incluirAnulados,
      filas: incluirAnulados ? FILAS : FILAS.filter((f) => !f.anulado),
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    return wb;
  };
  const textos = (wb: ExcelJS.Workbook) =>
    wb.worksheets.flatMap((ws) => {
      const t: string[] = [];
      ws.eachRow((r) => r.eachCell((c) => t.push(c.text)));
      return t;
    });

  it('trae las cuatro hojas, sin ninguna palabra de dinero', async () => {
    const wb = await libro(false);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Por impresora',
      'Por día',
      'Detalle de consumo',
      'Resumen',
    ]);
    expect(
      textos(wb).filter((t) => /costo|valor|\(Q\)|quetzal/i.test(t)),
    ).toEqual([]);
    const det = wb.getWorksheet('Detalle de consumo')!;
    expect(det.rowCount).toBe(4);
    expect(det.getRow(1).values).not.toContain('Estado');
    expect(det.getCell('A2').numFmt).toBe('dd/mm/yyyy hh:mm');
    // Fecha en hora de Guatemala.
    expect((det.getCell('A2').value as Date).toISOString()).toBe(
      '2026-11-10T12:00:00.000Z',
    );
  });

  it('las columnas de anulación salen solo si se piden', async () => {
    const det = (await libro(true)).getWorksheet('Detalle de consumo')!;
    expect(det.rowCount).toBe(5);
    expect(det.getRow(1).values).toContain('Estado');
  });
});
