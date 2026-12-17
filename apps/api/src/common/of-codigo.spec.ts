import { parsearCodigoOf } from './of-codigo';

describe('parsearCodigoOf', () => {
  it('reconoce una orden de facturación', () => {
    expect(parsearCodigoOf('26OF000159')).toEqual({
      tipo: 'OF',
      anio: 26,
      correlativo: 159,
    });
  });

  it('reconoce un pedido', () => {
    expect(parsearCodigoOf(' 26pe000086 ')).toEqual({
      tipo: 'PE',
      anio: 26,
      correlativo: 86,
    });
  });

  it('rechaza otros prefijos y formatos', () => {
    expect(parsearCodigoOf('26OP000159')).toBeNull();
    expect(parsearCodigoOf('26XX000001')).toBeNull();
    expect(parsearCodigoOf('159')).toBeNull();
    expect(parsearCodigoOf('')).toBeNull();
  });
});
