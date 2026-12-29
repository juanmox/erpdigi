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
  it('ordena por estilo, luego deporte, luego producto y OP; lo sin clasificar al final', () => {
    const f = (n: number, extra: Partial<ItemEnPlanta>) =>
      item({
        idLineaProduccion: n,
        codigoLine: `L-${n}`,
        claveOrden: `1:${extra.codigoOrden ?? '26OP000001'}`,
        ...extra,
      });
    const r = prendasPorEstacion([
      f(1, {
        codigoOrden: '26OP000010',
        estilo: 'PANTS',
        deporte: 'Football',
        producto: 'B',
      }),
      f(2, {
        codigoOrden: '26OP000011',
        estilo: 'JERSEY',
        deporte: 'Baseball',
        producto: 'A',
      }),
      f(3, {
        codigoOrden: '26OP000005',
        estilo: null,
        deporte: null,
        producto: 'Z',
      }),
      f(4, {
        codigoOrden: '26OP000012',
        estilo: 'JERSEY',
        deporte: 'Football',
        producto: 'C',
      }),
      f(5, {
        codigoOrden: '26OP000002',
        estilo: 'JERSEY',
        deporte: 'Football',
        producto: 'C',
      }),
      f(6, {
        codigoOrden: '26OP000003',
        estilo: 'JERSEY',
        deporte: 'Football',
        producto: 'A',
      }),
    ]);
    const orden = r.estaciones[0].items.map((i) => i.codigoLine);
    // JERSEY/Baseball, JERSEY/Football (A, luego C por OP), PANTS, y al final sin estilo
    expect(orden).toEqual(['L-2', 'L-6', 'L-5', 'L-4', 'L-1', 'L-3']);
    expect(r.estaciones[0].porProducto.map((p) => p.producto)).toEqual([
      'A',
      'C',
      'B',
      'Z',
    ]);
  });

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
