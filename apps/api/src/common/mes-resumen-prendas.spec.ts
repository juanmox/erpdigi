import { ItemEnEstacion, resumirPrendas } from './mes-resumen-prendas';

const talla = (nombre: string, orden: number, cantidad: number) => ({
  talla: nombre,
  orden,
  cantidad,
});

const item = (extra: Partial<ItemEnEstacion>): ItemEnEstacion => ({
  claveOrden: '1:26OP000001',
  codigoOrden: '26OP000001',
  estilo: 'JERSEY',
  deporte: 'Football',
  tallas: [talla('L', 3, 10), talla('S', 1, 10), talla('M', 2, 5)],
  enEstacion: 25,
  ...extra,
});

describe('resumirPrendas', () => {
  it('suma por estilo, deporte y talla, en el orden del catálogo', () => {
    const r = resumirPrendas([
      item({}),
      item({
        claveOrden: '1:26OP000002',
        codigoOrden: '26OP000002',
        deporte: 'Soccer',
        tallas: [talla('S', 1, 5)],
        enEstacion: 5,
      }),
    ]);
    expect(r).toMatchObject({ ordenes: 2, piezas: 30, yardas: 0 });
    expect(r.estilos[0]).toMatchObject({ estilo: 'JERSEY', total: 30 });
    expect(r.estilos[0].porTalla).toEqual([
      { talla: 'S', cantidad: 15 },
      { talla: 'M', cantidad: 5 },
      { talla: 'L', cantidad: 10 },
    ]);
    expect(r.tallas).toEqual(['S', 'M', 'L']);
    expect(r.estilos[0].deportes.map((d) => [d.deporte, d.total])).toEqual([
      ['Football', 25],
      ['Soccer', 5],
    ]);
  });

  it('una parte de un ítem cuenta en el total pero sin inventar tallas', () => {
    const r = resumirPrendas([item({ enEstacion: 4 })]);
    expect(r.piezas).toBe(4);
    expect(r.estilos[0]).toMatchObject({
      total: 4,
      sinDesglose: 4,
      porTalla: [],
    });
  });

  it('deja las yardas aparte y no descarta lo que no tiene estilo o deporte', () => {
    const r = resumirPrendas([
      item({ tallas: [talla('YARDAS', 1200, 197)], enEstacion: 197 }),
      item({ estilo: null, deporte: ' ' }),
      item({ estilo: 'SHORT' }),
    ]);
    expect(r).toMatchObject({ piezas: 50, yardas: 197 });
    expect(r.estilos.map((e) => e.estilo)).toEqual(['SHORT', 'Sin estilo']);
    expect(r.estilos[1].deportes[0].deporte).toBe('Sin deporte');
  });
});
