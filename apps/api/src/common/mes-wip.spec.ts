import {
  HORAS_ATRASO_GENERAL,
  limitesPorEstacion,
  semaforoWip,
} from './mes-wip';

describe('mes-wip', () => {
  it('el límite sale de la estación, luego de su madre y luego del general', () => {
    const l = limitesPorEstacion([
      { idEstacion: 1, idEstacionPadre: null, horasAtraso: 8 },
      { idEstacion: 2, idEstacionPadre: 1, horasAtraso: null },
      { idEstacion: 3, idEstacionPadre: 1, horasAtraso: 2 },
      { idEstacion: 4, idEstacionPadre: null, horasAtraso: null },
    ]);
    expect(l.get(1)).toBe(8);
    expect(l.get(2)).toBe(8);
    expect(l.get(3)).toBe(2);
    expect(l.get(4)).toBe(HORAS_ATRASO_GENERAL);
  });

  it('atrasado solo cuando pasa el límite; por vencer desde el 75 %', () => {
    expect(semaforoWip(5.9, 8)).toBe('AL_DIA');
    expect(semaforoWip(6, 8)).toBe('POR_VENCER');
    expect(semaforoWip(8, 8)).toBe('POR_VENCER');
    expect(semaforoWip(8.01, 8)).toBe('ATRASADO');
  });
});
