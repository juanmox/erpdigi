import {
  codigoContenedor,
  codigoLinea,
  codigoNivel,
  nombreContenedor,
  parsearCodigoMes,
} from './mes-codigos';
import {
  asignarLinea,
  bajaDelContenedor,
  banderasDe,
  etiquetasDeReglas,
  momentoDeAsignar,
} from './mes-planta';

const est = (
  idEstacion: number,
  extra: Partial<ReturnType<typeof base>> = {},
) => ({ ...base(), idEstacion, ...extra });
const base = () => ({
  idEstacion: 0,
  idEstacionPadre: null as number | null,
  usaLinea: false,
  asignaLinea: false,
  usaTote: false,
  usaUnipack: false,
  usaRollo: false,
});
const SUP = 1;
const PRE = 2;
const CON = 3;
const AUD = 4;
const EMP = 5;
const SUB_CON = 6;
const DIS = 7;
const MON = 8;
const TRA = 9;
const estaciones = new Map(
  [
    est(SUP, { asignaLinea: true, usaTote: true }),
    est(PRE, { usaTote: true }),
    est(CON, { usaLinea: true }),
    est(AUD, { usaUnipack: true }),
    est(EMP, { usaLinea: true }),
    est(SUB_CON, { idEstacionPadre: CON }),
    est(DIS, { usaRollo: true }),
    est(MON, { idEstacionPadre: DIS }),
    est(TRA, { usaRollo: true }),
  ].map((e) => [e.idEstacion, e]),
);

// Estilos: 1 jersey, 2 pants, 3 short, 4 sin línea.
const linea = (
  idLineaPlanta: number,
  idEstilo: number,
  deporte: string | null = null,
  activa = true,
) => ({ idLineaPlanta, activa, reglas: [{ idEstilo, deporte }] });
const lineas = [
  linea(1, 2),
  linea(5, 1),
  linea(7, 3),
  linea(8, 3),
  linea(9, 1, null, false),
];
const de = (idEstilo: number | null, deporte: string | null = 'Football') => ({
  idEstilo,
  deporte,
});

describe('líneas de producción', () => {
  it('con una sola línea del estilo, se asigna sola', () => {
    expect(asignarLinea(null, de(2), lineas)).toEqual({
      tipo: 'AUTOMATICA',
      idLineaPlanta: 1,
    });
    // La línea retirada no cuenta como segunda opción.
    expect(asignarLinea(null, de(1), lineas)).toEqual({
      tipo: 'AUTOMATICA',
      idLineaPlanta: 5,
    });
  });

  it('con varias, se elige entre ellas', () => {
    expect(asignarLinea(null, de(3), lineas)).toEqual({
      tipo: 'PREGUNTAR',
      opciones: [7, 8],
    });
  });

  it('sin ninguna del estilo, o sin estilo, se elige entre todas las activas', () => {
    const todas = { tipo: 'PREGUNTAR', opciones: [1, 5, 7, 8] };
    expect(asignarLinea(null, de(4), lineas)).toEqual(todas);
    expect(asignarLinea(null, de(null), lineas)).toEqual(todas);
  });

  it('la que ya tiene se mantiene, salvo que se haya retirado', () => {
    expect(asignarLinea(8, de(2), lineas)).toEqual({ tipo: 'MANTENER' });
    expect(asignarLinea(9, de(2), lineas)).toEqual({
      tipo: 'AUTOMATICA',
      idLineaPlanta: 1,
    });
  });

  it('manda lo más específico: estilo y deporte sobre solo estilo', () => {
    const conDeporte = [
      linea(2, 1),
      linea(3, 1, 'Soccer'),
      linea(4, 1, 'Soccer'),
      linea(6, 1, 'Football'),
    ];
    expect(asignarLinea(null, de(1, 'football '), conDeporte)).toEqual({
      tipo: 'AUTOMATICA',
      idLineaPlanta: 6,
    });
    expect(asignarLinea(null, de(1, 'Soccer'), conDeporte)).toEqual({
      tipo: 'PREGUNTAR',
      opciones: [3, 4],
    });
    // Un deporte que nadie declara va a la que hace el estilo de cualquiera.
    for (const deporte of ['Baseball', null])
      expect(asignarLinea(null, de(1, deporte), conDeporte)).toEqual({
        tipo: 'AUTOMATICA',
        idLineaPlanta: 2,
      });
  });

  it('sin línea del deporte ni general, se elige entre todas', () => {
    const solo = [linea(3, 1, 'Soccer'), linea(5, 2)];
    expect(asignarLinea(null, de(1, 'Baseball'), solo)).toEqual({
      tipo: 'PREGUNTAR',
      opciones: [3, 5],
    });
  });

  it('las etiquetas agrupan los deportes de cada estilo', () => {
    expect(
      etiquetasDeReglas([
        { estilo: 'SHORT', deporte: null },
        { estilo: 'JERSEY', deporte: 'Soccer' },
        { estilo: 'JERSEY', deporte: 'Football' },
      ]),
    ).toEqual(['JERSEY: Football, Soccer', 'SHORT']);
  });

  it('sin estilos configurados no pregunta nada', () => {
    const vacias = lineas.map((l) => ({ ...l, reglas: [] }));
    expect(asignarLinea(null, de(2), vacias)).toEqual({ tipo: 'MANTENER' });
  });

  it('se asigna al salir de Supermercado o al entrar a una estación de líneas', () => {
    const banderas = (id: number) => banderasDe(id, estaciones);
    expect(momentoDeAsignar('SALIDA', banderas(SUP))).toBe(true);
    expect(momentoDeAsignar('INGRESO', banderas(SUP))).toBe(false);
    expect(momentoDeAsignar('INGRESO', banderas(CON))).toBe(true);
    expect(momentoDeAsignar('INGRESO', banderas(SUB_CON))).toBe(true);
    expect(momentoDeAsignar('SALIDA', banderas(CON))).toBe(false);
  });
});

describe('totes y unipacks', () => {
  it('el tote sigue entre Supermercado y Pre-confección y se vacía en Confección', () => {
    expect(bajaDelContenedor('TOTE', PRE, SUP, estaciones)).toBe(false);
    expect(bajaDelContenedor('TOTE', CON, SUP, estaciones)).toBe(true);
  });

  it('el unipack se vacía al entrar a otra estación', () => {
    expect(bajaDelContenedor('UNIPACK', AUD, AUD, estaciones)).toBe(false);
    expect(bajaDelContenedor('UNIPACK', EMP, AUD, estaciones)).toBe(true);
    expect(bajaDelContenedor('UNIPACK', SUB_CON, CON, estaciones)).toBe(false);
  });
});

describe('rollos', () => {
  it('un rollo sigue entre Diseño, Montaje y Transferencia y se vacía en Corte', () => {
    expect(bajaDelContenedor('ROLLO', MON, DIS, estaciones)).toBe(false);
    expect(bajaDelContenedor('ROLLO', TRA, DIS, estaciones)).toBe(false);
    expect(bajaDelContenedor('ROLLO', CON, TRA, estaciones)).toBe(true);
    expect(banderasDe(MON, estaciones).usaRollo).toBe(true);
    expect(banderasDe(CON, estaciones).usaRollo).toBe(false);
  });

  it('el QR del rollo es RL y su nombre dice Rollo', () => {
    expect(parsearCodigoMes('rl7')).toEqual({
      tipo: 'CONTENEDOR',
      contenedor: 'ROLLO',
      numero: 7,
    });
    expect(parsearCodigoMes('RL0')).toBeNull();
    expect(codigoContenedor('ROLLO', 7)).toBe('RL7');
    expect(nombreContenedor('ROLLO', 7)).toBe('Rollo 7');
    expect(codigoContenedor('TOTE', 7)).toBe('TT7');
    expect(nombreContenedor('UNIPACK', 2)).toBe('Unipack 2');
  });
});

describe('códigos QR', () => {
  it('reconoce totes, unipacks y niveles', () => {
    expect(parsearCodigoMes('tt12')).toEqual({
      tipo: 'CONTENEDOR',
      contenedor: 'TOTE',
      numero: 12,
    });
    expect(parsearCodigoMes('UP3')).toEqual({
      tipo: 'CONTENEDOR',
      contenedor: 'UNIPACK',
      numero: 3,
    });
    expect(parsearCodigoMes(codigoNivel('A', 3))).toEqual({
      tipo: 'NIVEL',
      rack: 'A',
      numero: 3,
    });
    expect(parsearCodigoMes('NVAB12')).toEqual({
      tipo: 'NIVEL',
      rack: 'AB',
      numero: 12,
    });
    expect(parsearCodigoMes('TT0')).toBeNull();
    expect(parsearCodigoMes('NVA0')).toBeNull();
  });

  it('reconoce las líneas de producción de la planta', () => {
    expect(parsearCodigoMes('LN5')).toEqual({ tipo: 'LINEA', numero: 5 });
    expect(parsearCodigoMes(' ln12 ')).toEqual({ tipo: 'LINEA', numero: 12 });
    expect(parsearCodigoMes(codigoLinea(20))).toEqual({
      tipo: 'LINEA',
      numero: 20,
    });
    expect(parsearCodigoMes('LN0')).toBeNull();
    expect(parsearCodigoMes('LN')).toBeNull();
    expect(parsearCodigoMes('LN1234')).toBeNull();
    // No se confunde con una estación.
    expect(parsearCodigoMes('ESLN')).toEqual({
      tipo: 'ESTACION',
      codigo: 'LN',
    });
  });
});
