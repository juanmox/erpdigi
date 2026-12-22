import {
  DatosLiberacion,
  escalaPorTalla,
  evaluarLiberacion,
  factorDeTalla,
  redondearConsumo,
  tallaDeEtiqueta,
} from './receta-talla';

const LISTA: DatosLiberacion = {
  talla: 'M',
  enCorrido: true,
  esBase: false,
  sugeridos: 0,
  sinValor: 0,
  lineasPapel: 1,
  papelSinYardas: 0,
  papelSinVariar: 0,
  ydPapel: 1.2,
  ydEstandar: 1.2,
};

describe('receta por talla', () => {
  it('solo escala telas y papel medidos en yardas', () => {
    expect(escalaPorTalla('Telas', 'YARDAS')).toBe(true);
    expect(escalaPorTalla('Papel', 'YARDAS')).toBe(true);
    expect(escalaPorTalla('Telas', 'UNIDAD')).toBe(false);
    expect(escalaPorTalla('Materiales', 'YARDAS')).toBe(false);
  });

  it('redondea yardas a 2 decimales y unidades a entero, sin volver 0 lo chico', () => {
    expect(redondearConsumo(1.23456, 'YARDAS')).toBe(1.23);
    expect(redondearConsumo(1.6, 'UNIDAD')).toBe(2);
    expect(redondearConsumo(0.004, 'YARDAS')).toBe(0.004);
  });

  it('prefiere la proporción del propio producto y si no, la general', () => {
    const estandar = new Map([
      [1, 1.0],
      [2, 1.5],
    ]);
    const general = new Map([
      [1, 1.0],
      [2, 1.141],
      [3, 0.959],
    ]);
    expect(factorDeTalla(2, 1, estandar, general)).toEqual({
      factor: 1.5,
      origen: 'PRODUCTO',
    });
    expect(factorDeTalla(3, 1, estandar, general)).toEqual({
      factor: 0.959,
      origen: 'GENERAL',
    });
    // Talla sin referencia (combinada): no se inventa.
    expect(factorDeTalla(9, 1, estandar, general)).toBeNull();
  });

  it('reconoce etiquetas de talla solo si la talla existe', () => {
    const tallas = new Set(['M', 'L', '2XL', 'YM']);
    expect(
      tallaDeEtiqueta('ETIQUETAS CARE LABEL CLIFF KEEN TALLA "M"', tallas),
    ).toEqual({ familia: 'ETIQUETAS CARE LABEL CLIFF KEEN', talla: 'M' });
    expect(tallaDeEtiqueta('ETIQUETAS BORDADA BSN TALLA 2XL', tallas)).toEqual({
      familia: 'ETIQUETAS BORDADA BSN',
      talla: '2XL',
    });
    expect(
      tallaDeEtiqueta('ETIQUETAS CARE LABEL TALLAS 9XL', tallas),
    ).toBeNull();
    expect(tallaDeEtiqueta('HILO TEX 27', tallas)).toBeNull();
  });

  it('libera sin motivo cuando todo cuadra', () => {
    expect(evaluarLiberacion(LISTA)).toEqual({
      bloqueos: [],
      advertencias: [],
    });
  });

  it('bloquea con sugeridos, valores faltantes, sin papel o en YARDAS', () => {
    expect(evaluarLiberacion({ ...LISTA, sugeridos: 2 }).bloqueos).toHaveLength(
      1,
    );
    expect(evaluarLiberacion({ ...LISTA, sinValor: 1 }).bloqueos).toHaveLength(
      1,
    );
    expect(
      evaluarLiberacion({ ...LISTA, lineasPapel: 0, ydPapel: 0 }).bloqueos,
    ).toHaveLength(1);
    expect(
      evaluarLiberacion({ ...LISTA, enCorrido: false }).bloqueos,
    ).toHaveLength(1);
    expect(
      evaluarLiberacion({ ...LISTA, talla: 'YARDAS' }).bloqueos,
    ).toHaveLength(1);
  });

  it('sin papel de rollo no agrega avisos de comparación', () => {
    expect(
      evaluarLiberacion({
        ...LISTA,
        lineasPapel: 0,
        ydPapel: 0,
        ydEstandar: null,
      }).advertencias,
    ).toHaveLength(0);
  });

  it('pide motivo si se aleja más de 15 % del estándar o no hay estándar', () => {
    expect(
      evaluarLiberacion({ ...LISTA, ydPapel: 1.37 }).advertencias,
    ).toHaveLength(0);
    expect(
      evaluarLiberacion({ ...LISTA, ydPapel: 1.4 }).advertencias,
    ).toHaveLength(1);
    expect(
      evaluarLiberacion({ ...LISTA, ydPapel: 1.0 }).advertencias,
    ).toHaveLength(1);
    expect(
      evaluarLiberacion({ ...LISTA, ydEstandar: null }).advertencias,
    ).toHaveLength(1);
  });

  it('pide motivo si una talla no base usa el papel de la base', () => {
    expect(
      evaluarLiberacion({ ...LISTA, papelSinVariar: 1 }).advertencias,
    ).toHaveLength(1);
    expect(
      evaluarLiberacion({ ...LISTA, esBase: true, papelSinVariar: 1 })
        .advertencias,
    ).toHaveLength(0);
  });
});
