import {
  agruparReporte,
  combinarDespachos,
  correlativoPlanificacion,
  type DespachoOp,
  formatearFecha,
  type ItemReporte,
  lineaEncabezado,
  nombreArchivo,
  nombreHojaSeguro,
  SIN_DEPORTE,
  SIN_ESTILO,
  tallasPresentes,
  textoDespacho,
  textoFechas,
  tituloEntregas,
  tituloSeccion,
} from './ordenes-actualizadas';

const T = (talla: string, orden: number, cantidad: number) => ({
  talla,
  orden,
  cantidad,
});

function item(p: Partial<ItemReporte> & Pick<ItemReporte, 'op'>): ItemReporte {
  return {
    cliente: 'BSN SPORTS',
    item: 'X-1',
    descripcion: 'desc',
    deporte: 'Basketball',
    estilo: 'JERSEY',
    seccion: null,
    tallas: [],
    ...p,
  };
}

const despacho = (p: Partial<DespachoOp>): DespachoOp => ({
  fechas: [],
  pendientes: 0,
  items: 1,
  salidas: [],
  ...p,
});

describe('tituloSeccion', () => {
  it('usa la sección de reparto si la tiene', () => {
    expect(
      tituloSeccion({ seccion: 'Basketball  Baseline Short', estilo: 'SHORT' }),
    ).toBe('BASKETBALL BASELINE SHORT');
  });
  it('cae al estilo y después a SIN ESTILO', () => {
    expect(tituloSeccion({ seccion: null, estilo: 'Jersey' })).toBe('JERSEY');
    expect(tituloSeccion({ seccion: ' ', estilo: null })).toBe(SIN_ESTILO);
  });
});

describe('agruparReporte', () => {
  const items = [
    item({
      op: '26OP2',
      item: 'B',
      seccion: 'BASKETBALL GAMETIME JERSEY',
      tallas: [T('M', 6, 2), T('L', 7, 1)],
    }),
    item({
      op: '26OP1',
      item: 'A',
      seccion: 'BASKETBALL BASELINE SHORT',
      tallas: [T('YM', 2, 3)],
    }),
    item({
      op: '26OP1',
      item: 'C',
      seccion: 'BASKETBALL BASELINE SHORT',
      tallas: [T('YM', 2, 1), T('S', 5, 4), T('XL', 8, 0)],
    }),
    item({
      op: '26OP3',
      item: 'D',
      deporte: null,
      seccion: null,
      estilo: null,
    }),
  ];
  const hojas = agruparReporte(items);

  it('una hoja por deporte y una sección por título, en orden alfabético', () => {
    expect(hojas.map((h) => h.deporte)).toEqual(['BASKETBALL', SIN_DEPORTE]);
    expect(hojas[0].secciones.map((s) => s.titulo)).toEqual([
      'BASKETBALL BASELINE SHORT',
      'BASKETBALL GAMETIME JERSEY',
    ]);
    expect(hojas[1].secciones[0].titulo).toBe(SIN_ESTILO);
  });

  it('solo trae las tallas con cantidad, en el orden del catálogo', () => {
    const baseline = hojas[0].secciones[0];
    expect(baseline.tallas.map((t) => t.nombre)).toEqual(['YM', 'S']);
    expect(baseline.porTalla).toEqual({ YM: 4, S: 4 });
    expect(baseline.piezas).toBe(8);
  });

  it('agrupa las OP de la sección sumando sus piezas', () => {
    expect(hojas[0].secciones[0].ops).toEqual([
      { op: '26OP1', piezas: 8, yardas: 0 },
    ]);
  });

  it('las yardas de un servicio no cuentan como piezas', () => {
    const [h] = agruparReporte([
      item({
        op: '26OP9',
        deporte: 'Servicio',
        estilo: 'Servicio',
        tallas: [T('YARDAS', 1200, 197)],
      }),
    ]);
    expect(h.secciones[0].piezas).toBe(0);
    expect(h.secciones[0].yardas).toBe(197);
    expect(h.secciones[0].tallas.map((t) => t.nombre)).toEqual(['YARDAS']);
  });
});

describe('tallasPresentes', () => {
  it('une las tallas de todos los ítems', () => {
    expect(
      tallasPresentes([
        item({ op: 'a', tallas: [T('L', 7, 1)] }),
        item({ op: 'b', tallas: [T('S', 5, 1), T('L', 7, 2)] }),
      ]).map((t) => t.nombre),
    ).toEqual(['S', 'L']);
  });
});

describe('tituloEntregas', () => {
  it('antepone el deporte solo si el título no lo dice', () => {
    expect(tituloEntregas('BASKETBALL', 'BASKETBALL BASELINE SHORT')).toBe(
      'BASKETBALL BASELINE SHORT',
    );
    expect(tituloEntregas('FOOTBALL', 'JERSEY')).toBe('FOOTBALL · JERSEY');
    expect(tituloEntregas(SIN_DEPORTE, 'JERSEY')).toBe('JERSEY');
  });
});

describe('fechas y despacho', () => {
  it('da formato dd/mm/yyyy', () => {
    expect(formatearFecha('2026-12-05')).toBe('05/12/2026');
    expect(formatearFecha('raro')).toBe('raro');
  });

  it('une fechas', () => {
    expect(textoFechas([])).toBe('');
    expect(textoFechas(['2026-12-05', '2026-12-05'])).toBe('05/12/2026');
    expect(textoFechas(['2026-12-16', '2026-12-01'])).toBe(
      '01/12/2026 y 16/12/2026',
    );
    expect(textoFechas(['2026-12-03', '2026-12-01', '2026-12-02'])).toBe(
      '01/12/2026, 02/12/2026 y 03/12/2026',
    );
    expect(
      textoFechas(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']),
    ).toBe('del 01/12/2026 al 04/12/2026 (4 fechas)');
  });

  it('textoDespacho: pendiente, una fecha, varias y mezcla', () => {
    expect(textoDespacho(undefined)).toBe('—');
    expect(textoDespacho(despacho({ items: 0 }))).toBe('—');
    expect(textoDespacho(despacho({ pendientes: 2, items: 2 }))).toBe(
      'Pendiente',
    );
    expect(textoDespacho(despacho({ fechas: ['2026-12-05'] }))).toBe(
      '05/12/2026',
    );
    expect(
      textoDespacho(
        despacho({ fechas: ['2026-12-16', '2026-12-01'], items: 3 }),
      ),
    ).toBe('01/12/2026 y 16/12/2026');
    expect(
      textoDespacho(
        despacho({ fechas: ['2026-12-05'], pendientes: 1, items: 3 }),
      ),
    ).toBe('05/12/2026 · 1 pendiente');
    expect(
      textoDespacho(
        despacho({ fechas: ['2026-12-05'], pendientes: 2, items: 3 }),
      ),
    ).toBe('05/12/2026 · 2 pendientes');
  });

  it('combinarDespachos suma pendientes y une fechas y salidas', () => {
    const c = combinarDespachos([
      despacho({
        fechas: ['2026-12-05'],
        pendientes: 1,
        items: 2,
        salidas: ['S1'],
      }),
      undefined,
      despacho({ fechas: ['2026-12-01'], items: 1, salidas: ['S2', 'S1'] }),
    ]);
    expect(c).toEqual({
      fechas: ['2026-12-01', '2026-12-05'],
      pendientes: 1,
      items: 3,
      salidas: ['S1', 'S2'],
    });
  });

  it('lineaEncabezado cuenta lo pendiente', () => {
    expect(
      lineaEncabezado(
        '26P0000298',
        ['2026-12-05'],
        despacho({ fechas: ['2026-12-05'], pendientes: 3, items: 9 }),
      ),
    ).toBe(
      'Planificación 26P0000298 · Fecha del planificador 05/12/2026 · Despacho 05/12/2026 (3 ítems de material pendientes)',
    );
    expect(
      lineaEncabezado(
        '26P0000303',
        ['2026-12-15'],
        despacho({ pendientes: 4, items: 4 }),
      ),
    ).toBe(
      'Planificación 26P0000303 · Fecha del planificador 15/12/2026 · Despacho pendiente',
    );
  });
});

describe('nombres', () => {
  it('nombreHojaSeguro quita inválidos, recorta a 31 y no repite', () => {
    const usados = new Set<string>();
    expect(nombreHojaSeguro('AF, LACROSSE/RETRO [x]', usados)).toBe(
      'AF, LACROSSE RETRO x',
    );
    expect(nombreHojaSeguro('x'.repeat(40), usados)).toHaveLength(31);
    expect(nombreHojaSeguro('FOOTBALL', usados)).toBe('FOOTBALL');
    expect(nombreHojaSeguro('football', usados)).toBe('football (2)');
    expect(nombreHojaSeguro('???', usados)).toBe('HOJA');
  });

  it('el nombre repetido y largo sigue cabiendo en 31', () => {
    const usados = new Set<string>();
    const a = nombreHojaSeguro('y'.repeat(31), usados);
    const b = nombreHojaSeguro('y'.repeat(31), usados);
    expect(a).toHaveLength(31);
    expect(b.length).toBeLessThanOrEqual(31);
    expect(b).not.toBe(a);
  });

  it('el archivo lleva el correlativo sin ceros', () => {
    expect(correlativoPlanificacion('26P0000298')).toBe('298');
    expect(nombreArchivo('26P0000295')).toBe(
      'ORDENES ACTUALIZADAS PLANI # 295.xlsx',
    );
    expect(correlativoPlanificacion('rara')).toBe('rara');
  });
});
