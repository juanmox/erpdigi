import {
  estacionesPermitidas,
  estacionPermitida,
  type AccesoEstaciones,
} from './mes-acceso';

const acc = (extra: Partial<AccesoEstaciones> = {}): AccesoEstaciones => ({
  activo: true,
  todas: false,
  asignadas: new Set<number>(),
  ...extra,
});

// 1 Diseño (madre) · 19 Montaje (sub de Diseño) · 3 Corte
const ESTACIONES = [
  { idEstacion: 1, idEstacionPadre: null },
  { idEstacion: 19, idEstacionPadre: 1 },
  { idEstacion: 3, idEstacionPadre: null },
];

describe('acceso por estación', () => {
  it('con el interruptor apagado todos escanean en todas', () => {
    const a = acc({ activo: false });
    expect(estacionPermitida(a, 3, null)).toBe(true);
    expect(estacionesPermitidas(a, ESTACIONES)).toBeNull();
  });

  it('con el permiso de todas, aunque esté prendido', () => {
    const a = acc({ todas: true });
    expect(estacionPermitida(a, 3, null)).toBe(true);
    expect(estacionesPermitidas(a, ESTACIONES)).toBeNull();
  });

  it('sin asignaciones no puede en ninguna', () => {
    expect(estacionPermitida(acc(), 3, null)).toBe(false);
    expect(estacionesPermitidas(acc(), ESTACIONES)).toEqual([]);
  });

  it('solo en las asignadas', () => {
    const a = acc({ asignadas: new Set([3]) });
    expect(estacionPermitida(a, 3, null)).toBe(true);
    expect(estacionPermitida(a, 1, null)).toBe(false);
  });

  it('asignar la madre incluye sus subestaciones, y al revés no', () => {
    const madre = acc({ asignadas: new Set([1]) });
    expect(estacionPermitida(madre, 19, 1)).toBe(true);
    expect(estacionesPermitidas(madre, ESTACIONES)).toEqual([1, 19]);
    const sub = acc({ asignadas: new Set([19]) });
    expect(estacionPermitida(sub, 19, 1)).toBe(true);
    expect(estacionPermitida(sub, 1, null)).toBe(false);
  });
});
