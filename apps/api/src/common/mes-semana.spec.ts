import { semanaDeEntrega, semanaIso } from './mes-semana';

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('semana de entrega', () => {
  it('es la semana ISO con la inicial del día', () => {
    expect(semanaDeEntrega(dia('2026-07-10'))).toMatchObject({
      etiqueta: '28-V',
      nombreColor: 'Naranja',
    });
  });

  it('distingue martes (M) de miércoles (MI)', () => {
    expect(semanaDeEntrega(dia('2026-11-10'))?.etiqueta).toBe('46-M');
    expect(semanaDeEntrega(dia('2026-11-11'))?.etiqueta).toBe('46-MI');
    expect(semanaDeEntrega(dia('2026-11-11'))?.nombreColor).toBe('Azul cielo');
  });

  it('usa una inicial para cada día', () => {
    const semana = [9, 10, 11, 12, 13, 14, 15].map(
      (d) =>
        semanaDeEntrega(dia(`2026-11-${String(d).padStart(2, '0')}`))?.etiqueta,
    );
    expect(semana).toEqual([
      '46-L',
      '46-M',
      '46-MI',
      '46-J',
      '46-V',
      '46-S',
      '46-D',
    ]);
  });

  it('sigue la regla ISO en el cambio de año', () => {
    expect(semanaIso(dia('2026-01-01'))).toBe(1);
    expect(semanaIso(dia('2025-12-29'))).toBe(1);
    expect(semanaIso(dia('2027-01-03'))).toBe(53);
    expect(semanaIso(dia('2027-01-04'))).toBe(1);
    expect(semanaDeEntrega(dia('2027-01-01'))?.nombreColor).toBe('Naranja');
  });

  it('repite los colores cada 5 semanas', () => {
    expect(semanaDeEntrega(dia('2026-12-22'))).toMatchObject({
      etiqueta: '52-M',
      nombreColor: 'Verde',
    });
    expect(semanaDeEntrega(dia('2026-01-26'))?.nombreColor).toBe('Rosa');
    expect(semanaDeEntrega(dia('2026-02-02'))?.nombreColor).toBe('Azul cielo');
  });

  it('sin fecha no hay marca', () => {
    expect(semanaDeEntrega(null)).toBeNull();
  });
});
