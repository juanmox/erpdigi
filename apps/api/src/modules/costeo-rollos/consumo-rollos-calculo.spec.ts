import {
  ALERTA_CIERRE_DISTINTO,
  alertasDeMontaje,
  calcularMontaje,
  totalesPorMontaje,
  type ConsumoLiviano,
  type MontajeBase,
} from './consumo-rollos-calculo';

const montaje = (
  p: Partial<MontajeBase> & { idMontajeRollo: number },
): MontajeBase => ({
  idRolloPapel: 1,
  montadoEn: new Date('2026-12-01T12:00:00Z'),
  desmontadoEn: null,
  yardasFinales: null,
  creadoPor: 1,
  desmontadoPor: null,
  ...p,
});

const consumo = (p: Partial<ConsumoLiviano>): ConsumoLiviano => ({
  idMontajeRollo: 1,
  origen: 'PRODUCCION',
  consumoYd: 0,
  enguiamientoYd: 0,
  enBlancoYd: 0,
  anulado: false,
  idOrdenProduccion: 10,
  fecha: new Date('2026-12-01T15:00:00Z'),
  ...p,
});

describe('totalesPorMontaje', () => {
  it('suma los tres conceptos y separa la reposición', () => {
    const t = totalesPorMontaje([
      consumo({ consumoYd: 10, enguiamientoYd: 1 }),
      consumo({ origen: 'EN_BLANCO', enBlancoYd: 4, idOrdenProduccion: 11 }),
      consumo({ origen: 'REPOSICION', consumoYd: 2.5, idOrdenProduccion: 12 }),
    ]).get(1)!;
    expect(t.impresion).toBe(10);
    expect(t.enguiamiento).toBe(1);
    expect(t.enBlanco).toBe(4);
    expect(t.reposicion).toBe(2.5);
    expect(t.total).toBe(17.5);
    expect(t.registros).toBe(3);
    expect(t.opsDistintas).toBe(3);
  });

  it('lo anulado no suma en nada, pero queda informado aparte', () => {
    const t = totalesPorMontaje([
      consumo({ consumoYd: 10 }),
      consumo({ consumoYd: 7, enguiamientoYd: 1, anulado: true }),
    ]).get(1)!;
    expect(t.total).toBe(10);
    expect(t.registros).toBe(1);
    expect(t.anuladoYd).toBe(8);
    expect(t.anuladoRegistros).toBe(1);
  });

  it('ignora el consumo sin montaje (histórico migrado)', () => {
    expect(
      totalesPorMontaje([consumo({ idMontajeRollo: null, consumoYd: 5 })]).size,
    ).toBe(0);
  });

  it('el rango: desde inclusivo, hasta exclusivo (el día siguiente)', () => {
    const t = totalesPorMontaje(
      [
        consumo({ consumoYd: 1, fecha: new Date('2026-12-01T05:59:59Z') }), // antes
        consumo({ consumoYd: 2, fecha: new Date('2026-12-01T06:00:00Z') }), // justo el inicio
        consumo({ consumoYd: 4, fecha: new Date('2026-12-02T05:59:59Z') }), // último instante
        consumo({ consumoYd: 8, fecha: new Date('2026-12-02T06:00:00Z') }), // ya es otro día
      ],
      {
        desde: new Date('2026-12-01T06:00:00Z'),
        hastaExclusivo: new Date('2026-12-02T06:00:00Z'),
      },
    ).get(1)!;
    expect(t.total).toBe(15);
    expect(t.enRango).toBe(6);
  });

  it('sin rango, todo el consumo cuenta como "en rango"', () => {
    const t = totalesPorMontaje([consumo({ consumoYd: 3 })]).get(1)!;
    expect(t.enRango).toBe(3);
  });
});

describe('calcularMontaje', () => {
  it('rollo montado una sola vez: al montar = yardas iniciales', () => {
    const m = montaje({ idMontajeRollo: 1 });
    const t = totalesPorMontaje([consumo({ consumoYd: 30 })]);
    const c = calcularMontaje(m, [m], t, 1000);
    expect(c.ydAlMontar).toBe(1000);
    expect(c.ydAlDesmontarCalculadas).toBe(970);
    expect(c.fraccionDelRollo).toBeCloseTo(0.03);
  });

  it('rollo montado dos veces: al montar el segundo = iniciales − lo consumido ANTES', () => {
    const a = montaje({
      idMontajeRollo: 1,
      montadoEn: new Date('2026-12-01T10:00:00Z'),
      desmontadoEn: new Date('2026-12-01T20:00:00Z'),
    });
    const b = montaje({
      idMontajeRollo: 2,
      montadoEn: new Date('2026-12-03T10:00:00Z'),
    });
    const t = totalesPorMontaje([
      consumo({ idMontajeRollo: 1, consumoYd: 100 }),
      consumo({ idMontajeRollo: 2, consumoYd: 50 }),
    ]);
    const ca = calcularMontaje(a, [a, b], t, 1000);
    const cb = calcularMontaje(b, [a, b], t, 1000);
    // El primero NO resta lo del segundo, que vino después.
    expect(ca.ydAlMontar).toBe(1000);
    expect(cb.ydAlMontar).toBe(900);
    expect(cb.ydAlDesmontarCalculadas).toBe(850);
  });

  it('cierre recién hecho: lo gastado según el cierre coincide con el consumo', () => {
    const m = montaje({
      idMontajeRollo: 1,
      desmontadoEn: new Date('2026-12-02T10:00:00Z'),
      yardasFinales: 970,
    });
    const t = totalesPorMontaje([consumo({ consumoYd: 30 })]);
    const c = calcularMontaje(m, [m], t, 1000);
    expect(c.gastadasSegunCierre).toBe(30);
    expect(c.diferenciaCierreVsConsumo).toBe(0);
    expect(alertasDeMontaje(m, c, new Date('2026-12-03T00:00:00Z'))).toEqual(
      [],
    );
  });

  it('si se anula consumo DESPUÉS del cierre, la diferencia sale positiva y se alerta (caso 26OP037334)', () => {
    // Rollo de 1093.6126 yd cerrado con 1.0649 guardadas; luego se anularon 15.4339.
    const m = montaje({
      idMontajeRollo: 1,
      desmontadoEn: new Date('2026-12-02T10:00:00Z'),
      yardasFinales: 1.0649,
    });
    const t = totalesPorMontaje([
      consumo({ consumoYd: 1077.1138 }),
      consumo({ consumoYd: 15.4339, anulado: true }),
    ]);
    const c = calcularMontaje(m, [m], t, 1093.6126);
    expect(c.gastadasSegunCierre).toBeCloseTo(1092.5477, 4);
    expect(c.ydAlDesmontarCalculadas).toBeCloseTo(16.4988, 4);
    expect(c.diferenciaCierreVsConsumo).toBeCloseTo(15.4339, 4);
    expect(alertasDeMontaje(m, c, new Date('2026-12-03T00:00:00Z'))).toContain(
      ALERTA_CIERRE_DISTINTO,
    );
  });

  it('sin yardas iniciales no se inventa nada: todo queda en null', () => {
    const m = montaje({ idMontajeRollo: 1, yardasFinales: null });
    const t = totalesPorMontaje([consumo({ consumoYd: 5 })]);
    const c = calcularMontaje(m, [m], t, null);
    expect(c.ydAlMontar).toBeNull();
    expect(c.ydAlDesmontarCalculadas).toBeNull();
    expect(c.gastadasSegunCierre).toBeNull();
    expect(c.fraccionDelRollo).toBeNull();
    expect(alertasDeMontaje(m, c, new Date())).toContain(
      'El rollo no declara yardas iniciales',
    );
  });

  it('restante negativo y montaje abierto hace más de 15 días se alertan', () => {
    const m = montaje({
      idMontajeRollo: 1,
      montadoEn: new Date('2026-11-01T12:00:00Z'),
    });
    const t = totalesPorMontaje([consumo({ consumoYd: 120 })]);
    const c = calcularMontaje(m, [m], t, 100);
    const a = alertasDeMontaje(m, c, new Date('2026-12-03T12:00:00Z'));
    expect(a.some((x) => x.startsWith('Montaje abierto hace 32'))).toBe(true);
    expect(a.some((x) => x.startsWith('Restante negativo'))).toBe(true);
  });
});
