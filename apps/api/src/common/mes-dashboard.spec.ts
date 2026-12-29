import {
  diasDelRango,
  diasEntre,
  esDiaValido,
  fraseEntregas,
  frasePlanta,
  fraseTipos,
  motivoRangoInvalido,
  rangoSemana,
  semanaIsoDe,
  sumarDias,
  tramoDe,
} from './mes-dashboard';

describe('mes-dashboard', () => {
  it('suma días cruzando mes y año', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('cuenta días entre fechas', () => {
    expect(diasEntre('2026-12-17', '2026-12-20')).toBe(3);
    expect(diasEntre('2026-12-17', '2026-12-10')).toBe(-7);
  });

  it('valida días calendario reales', () => {
    expect(esDiaValido('2026-02-30')).toBe(false);
    expect(esDiaValido('2026-12-17')).toBe(true);
    expect(esDiaValido('17/12/2026')).toBe(false);
  });

  it('calcula la semana ISO, incluso en el cruce de año', () => {
    expect(semanaIsoDe('2026-12-17')).toEqual({ anio: 2026, semana: 51 });
    // El 1 de enero de 2027 es viernes: pertenece a la semana 53 de 2026.
    expect(semanaIsoDe('2027-01-01')).toEqual({ anio: 2026, semana: 53 });
    expect(semanaIsoDe('2024-12-30')).toEqual({ anio: 2025, semana: 1 });
  });

  it('arma el rango de lunes a domingo', () => {
    // 17/12/2026 es jueves.
    expect(rangoSemana('2026-12-17')).toEqual({
      desde: '2026-12-14',
      hasta: '2026-12-20',
      semana: 51,
      anio: 2026,
    });
    expect(rangoSemana('2026-12-20').desde).toBe('2026-12-14'); // domingo
    expect(rangoSemana('2026-12-14').desde).toBe('2026-12-14'); // lunes
    expect(rangoSemana('2026-12-17', -1).desde).toBe('2026-12-07');
    expect(rangoSemana('2026-12-17', 1).hasta).toBe('2026-12-27');
  });

  it('lista los días del rango', () => {
    expect(diasDelRango('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('clasifica los tramos de vencimiento alrededor de hoy', () => {
    const hoy = '2026-12-17';
    expect(tramoDe('2026-12-16', hoy)).toBe('VENCIDA');
    expect(tramoDe('2026-12-17', hoy)).toBe('HOY');
    expect(tramoDe('2026-12-18', hoy)).toBe('UNO_A_TRES');
    expect(tramoDe('2026-12-20', hoy)).toBe('UNO_A_TRES');
    expect(tramoDe('2026-12-21', hoy)).toBe('CUATRO_A_SIETE');
    expect(tramoDe('2026-12-24', hoy)).toBe('CUATRO_A_SIETE');
    expect(tramoDe('2026-12-25', hoy)).toBe('MAS_DE_SIETE');
  });

  it('rechaza rangos mal formados, invertidos o demasiado largos', () => {
    expect(motivoRangoInvalido('2026-12-01', '2026-12-31', 62)).toBeNull();
    expect(motivoRangoInvalido('2026-12-31', '2026-12-01', 62)).toMatch(
      /posterior/,
    );
    expect(motivoRangoInvalido('2026-01-01', '2026-12-31', 62)).toMatch(/62/);
    expect(motivoRangoInvalido('ayer', '2026-12-31', 62)).toMatch(/aaaa-mm-dd/);
  });

  it('arma las frases de cada pestaña', () => {
    expect(
      fraseEntregas({ ordenes: 312, vencidas: 41, hoy: 18, exportadas: 96 }),
    ).toBe(
      'En este rango se entregan 312 órdenes: 41 vencidas, 18 vencen hoy, 96 ya se exportaron.',
    );
    expect(
      fraseEntregas({ ordenes: 0, vencidas: 0, hoy: 0, exportadas: 0 }),
    ).toMatch(/No hay órdenes/);
    expect(
      frasePlanta({
        hayLecturas: false,
        enPlanta: 0,
        ingresaron: 0,
        exportadas: 0,
      }),
    ).toMatch(/Todavía no hay lecturas/);
    expect(
      fraseTipos({
        ordenes: 10,
        aExportar: 4,
        exportadas: 1,
        aTiempoPct: 87.6,
      }),
    ).toContain('88 %');
  });
});
