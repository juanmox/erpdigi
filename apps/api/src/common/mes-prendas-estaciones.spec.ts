import {
  prendasPorEstacion,
  type ItemEnPlanta,
} from './mes-prendas-estaciones';

const T = (talla: string, orden: number, cantidad: number) => ({
  talla,
  orden,
  cantidad,
});

const item = (extra: Partial<ItemEnPlanta>): ItemEnPlanta => ({
  idEstacion: 3,
  codigoEstacion: 'COR',
  estacion: 'Corte',
  ordenEstacion: 30,
  subestacion: null,
  claveOrden: '1:26OP000001',
  codigoOrden: '26OP000001',
  idLineaProduccion: 1,
  codigoLine: 'L-1',
  producto: 'BSN-FB01N',
  descripcion: 'Jersey',
  estilo: 'JERSEY',
  deporte: 'Football',
  tallas: [T('M', 2, 3), T('L', 3, 2)],
  enEstacion: 5,
  ...extra,
});

describe('prendas de todas las estaciones', () => {
  it('lleva el código de producto y las tallas de cada ítem', () => {
    const r = prendasPorEstacion([item({})]);
    expect(r.estaciones).toHaveLength(1);
    const f = r.estaciones[0].items[0];
    expect(f.producto).toBe('BSN-FB01N');
    expect(f.tallas).toEqual([
      { talla: 'M', cantidad: 3 },
      { talla: 'L', cantidad: 2 },
    ]);
    expect(f.sinDesglose).toBe(0);
    expect(r.piezas).toBe(5);
  });

  it('una parte de un ítem va como sin desglose y el total cuadra', () => {
    const r = prendasPorEstacion([item({ enEstacion: 2 })]);
    const f = r.estaciones[0].items[0];
    expect(f.tallas).toEqual([]);
    expect(f.sinDesglose).toBe(2);
    expect(r.estaciones[0].piezas).toBe(2);
  });

  it('las estaciones salen en el orden de la ruta y cada OP se cuenta una vez', () => {
    const r = prendasPorEstacion([
      item({
        idEstacion: 9,
        codigoEstacion: 'EMP',
        estacion: 'Empaque',
        ordenEstacion: 140,
      }),
      item({ idLineaProduccion: 2, codigoLine: 'L-2' }),
      item({ idLineaProduccion: 3, codigoLine: 'L-3', producto: 'OTRO' }),
    ]);
    expect(r.estaciones.map((e) => e.codigo)).toEqual(['COR', 'EMP']);
    expect(r.estaciones[0].ordenes).toBe(1);
    expect(r.estaciones[0].piezas).toBe(10);
    expect(r.ordenes).toBe(1);
    expect(r.piezas).toBe(15);
  });

  it('una subestación se junta con su madre y deja constancia', () => {
    const r = prendasPorEstacion([
      item({ subestacion: 'Montaje', enEstacion: 3, tallas: [T('M', 2, 3)] }),
      item({ subestacion: null, enEstacion: 3, tallas: [T('M', 2, 3)] }),
    ]);
    const f = r.estaciones[0].items[0];
    expect(f.cantidad).toBe(6);
    expect(f.subestaciones).toEqual(['Montaje']);
  });

  it('el servicio por yardas no cuenta como prendas', () => {
    const r = prendasPorEstacion([
      item({ tallas: [T('YARDAS', 1200, 100)], enEstacion: 100 }),
    ]);
    expect(r.piezas).toBe(0);
    expect(r.yardas).toBe(100);
    expect(r.estaciones[0].items[0].unidad).toBe('yd');
  });

  it('por producto suma tallas y cuenta las OP distintas', () => {
    const r = prendasPorEstacion([
      item({}),
      item({
        idLineaProduccion: 2,
        claveOrden: '1:26OP000002',
        codigoOrden: '26OP000002',
        tallas: [T('M', 2, 1), T('XL', 4, 4)],
        enEstacion: 5,
      }),
    ]);
    const p = r.estaciones[0].porProducto[0];
    expect(p.piezas).toBe(10);
    expect(p.ordenes).toBe(2);
    expect(p.tallas).toEqual([
      { talla: 'M', cantidad: 4 },
      { talla: 'L', cantidad: 2 },
      { talla: 'XL', cantidad: 4 },
    ]);
    expect(r.tallas).toEqual(['M', 'L', 'XL']);
  });

  it('sin estilo ni deporte lo dice', () => {
    const r = prendasPorEstacion([item({ estilo: null, deporte: ' ' })]);
    expect(r.estaciones[0].items[0].estilo).toBe('Sin estilo');
    expect(r.estaciones[0].items[0].deporte).toBe('Sin deporte');
  });
});
