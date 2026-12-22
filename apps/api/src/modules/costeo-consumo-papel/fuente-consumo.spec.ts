import { resolverFuente } from './fuente-consumo';

const estandar = { idConsumoEstandar: 7, yardas: 1.2 };
const ESTANDAR = { fuente: 'ESTANDAR', ydPorPieza: 1.2, idConsumoEstandar: 7 };

describe('de dónde sale el papel', () => {
  it('con el interruptor apagado manda el estándar aunque la talla esté liberada', () => {
    expect(
      resolverFuente({
        interruptor: false,
        talla: 'L',
        estandar,
        ydLiberada: 2,
      }),
    ).toEqual(ESTANDAR);
  });

  it('prendido pero sin liberar, sigue el estándar', () => {
    expect(
      resolverFuente({
        interruptor: true,
        talla: 'L',
        estandar,
        ydLiberada: undefined,
      }),
    ).toEqual(ESTANDAR);
  });

  it('prendido y liberada, manda la receta, haya o no estándar', () => {
    const receta = { fuente: 'RECETA', ydPorPieza: 2, idConsumoEstandar: null };
    expect(
      resolverFuente({
        interruptor: true,
        talla: 'L',
        estandar,
        ydLiberada: 2,
      }),
    ).toEqual(receta);
    expect(
      resolverFuente({
        interruptor: true,
        talla: 'L',
        estandar: undefined,
        ydLiberada: 2,
      }),
    ).toEqual(receta);
  });

  it('los servicios por yardas nunca salen de la receta', () => {
    expect(
      resolverFuente({
        interruptor: true,
        talla: 'YARDAS',
        estandar,
        ydLiberada: 2,
      }),
    ).toEqual(ESTANDAR);
  });

  it('sin estándar y sin liberar no hay número: la línea queda bloqueada', () => {
    expect(
      resolverFuente({
        interruptor: true,
        talla: 'M',
        estandar: undefined,
        ydLiberada: undefined,
      }).ydPorPieza,
    ).toBeNull();
  });
});
