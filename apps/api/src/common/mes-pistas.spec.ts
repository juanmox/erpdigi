import {
  ajusteDeIngreso,
  corteSinTerminar,
  EstacionPista,
  madreDe,
  paralelasDe,
  pistaDeEstacion,
  rutaDePista,
  rutaPasaPorCorte,
} from './mes-pistas';

const est = (
  id: number,
  padre: number | null,
  paralela = false,
): [number, EstacionPista] => [
  id,
  { idEstacion: id, idEstacionPadre: padre, paralela },
];
// 1 Diseño (19 Montaje), 2 Impresión, 3 Corte (30 subestación), 4 Transferencia
const estaciones = new Map<number, EstacionPista>([
  est(1, null),
  est(19, 1),
  est(2, null),
  est(3, null, true),
  est(30, 3),
  est(4, null),
]);

describe('mes-pistas', () => {
  it('encuentra las paralelas y la madre', () => {
    expect(paralelasDe(estaciones)).toEqual([3]);
    expect(madreDe(30, estaciones)).toBe(3);
    expect(madreDe(2, estaciones)).toBe(2);
  });

  it('la pista depende de la estación y de que el ítem lleve Corte', () => {
    expect(pistaDeEstacion(3, estaciones, true)).toBe('CORTE');
    expect(pistaDeEstacion(30, estaciones, true)).toBe('CORTE');
    expect(pistaDeEstacion(2, estaciones, true)).toBe('PRINCIPAL');
    expect(pistaDeEstacion(19, estaciones, true)).toBe('PRINCIPAL');
    expect(pistaDeEstacion(3, estaciones, false)).toBe('PRINCIPAL');
  });

  it('la ruta principal pierde Corte y la de Corte es solo Corte', () => {
    const ruta = { numero: 1, pasos: [2, 3, 4] };
    expect(rutaDePista(ruta, 'PRINCIPAL', [3], true)).toEqual({
      numero: 1,
      pasos: [2, 4],
    });
    expect(rutaDePista(ruta, 'PRINCIPAL', [3], false)).toBe(ruta);
    expect(rutaDePista(ruta, 'CORTE', [3], true)).toEqual({
      numero: 1,
      pasos: [3],
    });
    expect(rutaDePista(null, 'PRINCIPAL', [3], true)).toBeNull();
    expect(rutaDePista(null, 'CORTE', [3], true)?.pasos).toEqual([3]);
  });

  it('sin ruta se asume que pasa por Corte; las láser no', () => {
    expect(rutaPasaPorCorte(null, [3])).toBe(true);
    expect(rutaPasaPorCorte({ numero: 1, pasos: [2, 3, 4] }, [3])).toBe(true);
    expect(rutaPasaPorCorte({ numero: 2, pasos: [2, 4] }, [3])).toBe(false);
  });

  it('avisa si entra a una estación posterior a Corte sin que Corte termine', () => {
    const pasos = [2, 3, 4];
    expect(corteSinTerminar(4, pasos, [3], false)).toBe(true);
    expect(corteSinTerminar(4, pasos, [3], true)).toBe(false);
    expect(corteSinTerminar(2, pasos, [3], false)).toBe(false);
    expect(corteSinTerminar(4, null, [3], false)).toBe(false);
    expect(corteSinTerminar(4, [2, 4], [3], false)).toBe(false);
  });

  it('ajusta el ingreso automático según la cantidad y la ruta', () => {
    expect(ajusteDeIngreso(10, 10, true, true)).toEqual({ tipo: 'NADA' });
    expect(ajusteDeIngreso(10, 8, true, false)).toEqual({
      tipo: 'CANTIDAD',
      cantidad: 8,
    });
    expect(ajusteDeIngreso(10, 10, false, true)).toEqual({ tipo: 'RETIRAR' });
    expect(ajusteDeIngreso(10, 10, false, false)).toEqual({ tipo: 'NADA' });
    expect(ajusteDeIngreso(10, 0, true, false)).toEqual({ tipo: 'RETIRAR' });
  });
});
