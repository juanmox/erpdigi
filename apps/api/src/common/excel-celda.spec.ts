import { fechaCelda, fechaDeSerialExcel } from './excel-celda';

describe('fechaCelda', () => {
  it('lee un número de serie de Excel como fecha, no como año', () => {
    expect(fechaCelda(46393)?.toISOString().slice(0, 10)).toBe('2027-01-06');
    expect(fechaCelda(46023)?.toISOString().slice(0, 10)).toBe('2026-01-01');
  });

  it('lee el serial escrito como texto', () => {
    expect(fechaCelda('46393')?.toISOString().slice(0, 10)).toBe('2027-01-06');
  });

  it('lee el resultado numérico de una fórmula', () => {
    expect(fechaCelda({ formula: 'A1', result: 46393 })?.toISOString().slice(0, 10)).toBe('2027-01-06');
  });

  it('respeta fechas reales y textos de fecha', () => {
    expect(fechaCelda(new Date('2026-12-17T00:00:00Z'))?.toISOString().slice(0, 10)).toBe('2026-12-17');
    expect(fechaCelda('2026-12-17')?.toISOString().slice(0, 10)).toBe('2026-12-17');
  });

  it('devuelve null para vacío, basura y años absurdos', () => {
    expect(fechaCelda(null)).toBeNull();
    expect(fechaCelda('')).toBeNull();
    expect(fechaCelda('mañana')).toBeNull();
    expect(fechaCelda(150)).toBeNull();
    expect(fechaCelda(new Date('46393-01-01T00:00:00Z'))).toBeNull();
    expect(fechaCelda(new Date('1901-12-12T00:00:00Z'))).toBeNull();
  });

  it('el serial fuera de rango no es fecha', () => {
    expect(fechaDeSerialExcel(19999)).toBeNull();
    expect(fechaDeSerialExcel(80001)).toBeNull();
  });
});
