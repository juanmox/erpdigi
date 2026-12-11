import { codigoBulto, parsearCodigoMes } from './mes-codigos';
import {
  BultoMes,
  ContextoSecuencia,
  EstacionMes,
  evaluarIngreso,
  evaluarSalida,
  pideConfirmacion,
  preseleccionar,
  siguientePaso,
  RutaMes,
} from './mes-secuencia';

const est = (
  idEstacion: number,
  nombre: string,
  extra: Partial<EstacionMes> = {},
): EstacionMes => ({
  idEstacion,
  nombre,
  idEstacionPadre: null,
  fueraDeRuta: false,
  marcaExportacion: false,
  ...extra,
});

const IMP = est(1, 'Impresión');
const COR = est(2, 'Corte');
const TRA = est(3, 'Transferencia');
const CON = est(4, 'Confección');
const EXP = est(5, 'Despachado', { marcaExportacion: true });
const LAS = est(6, 'Láser');
const HOLD = est(7, 'Hold', { fueraDeRuta: true });
const DIS = est(8, 'Diseño');
const TRA2 = est(9, 'Transferencia 2', { idEstacionPadre: 3 });

const todas = [IMP, COR, TRA, CON, EXP, LAS, HOLD, DIS, TRA2];
const CTX: ContextoSecuencia = {
  estaciones: new Map(todas.map((e) => [e.idEstacion, e])),
  enRutas: new Set([1, 2, 3, 4, 5, 6]),
};
const RUTA: RutaMes = { numero: 1, pasos: [1, 2, 3, 4, 5] };

const bulto = (
  estado: BultoMes['estado'],
  idEstacion: number | null = null,
  idEstacionRuta: number | null = idEstacion,
): BultoMes => ({ estado, idEstacion, idEstacionRuta });
const nuevo = bulto('POR_INICIAR');

describe('parsearCodigoMes', () => {
  it('reconoce OP, bulto, estación y tote', () => {
    expect(parsearCodigoMes(' 26op036844 ')).toEqual({
      tipo: 'OP',
      codigo: '26OP036844',
    });
    expect(parsearCodigoMes('BU125')).toEqual({ tipo: 'BULTO', idBulto: 125 });
    expect(parsearCodigoMes('ESCON')).toEqual({
      tipo: 'ESTACION',
      codigo: 'CON',
    });
    expect(parsearCodigoMes('TT7')).toEqual({
      tipo: 'CONTENEDOR',
      contenedor: 'TOTE',
      numero: 7,
    });
    expect(codigoBulto(125)).toBe('BU125');
  });
  it('rechaza lo demás', () => {
    for (const t of ['', 'BU0', 'BUX', '36844', '26OF000001', 'HOLA'])
      expect(parsearCodigoMes(t)).toBeNull();
  });
});

describe('siguientePaso', () => {
  it('da la estación que sigue en la ruta, o nada si no se sabe', () => {
    expect(siguientePaso(1, RUTA)).toBe(2);
    expect(siguientePaso(5, RUTA)).toBeNull();
    expect(siguientePaso(null, RUTA)).toBe(1);
    expect(siguientePaso(1, null)).toBeNull();
  });
});

describe('pideConfirmacion', () => {
  const ingreso = (b: BultoMes, e: EstacionMes) =>
    pideConfirmacion(evaluarIngreso(b, e, RUTA, CTX));
  it('no pregunta por lo normal ni por saltarse estaciones', () => {
    expect(ingreso(nuevo, IMP)).toBe(false);
    expect(ingreso(bulto('TERMINADO', 1), CON)).toBe(false);
  });
  it('pregunta si retrocede, sale de la ruta o ya se despachó', () => {
    expect(ingreso(bulto('TERMINADO', 3), COR)).toBe(true);
    expect(ingreso(bulto('TERMINADO', 1), LAS)).toBe(true);
    expect(ingreso(bulto('EXPORTADO', 5), CON)).toBe(true);
  });
});

describe('evaluarIngreso', () => {
  it('acepta el primer paso y el siguiente', () => {
    expect(evaluarIngreso(nuevo, IMP, RUTA, CTX)).toMatchObject({
      nivel: 'OK',
      listo: true,
      idEstacionRuta: 1,
    });
    expect(evaluarIngreso(bulto('TERMINADO', 1), COR, RUTA, CTX)).toMatchObject(
      { nivel: 'OK', listo: true, idEstacionRuta: 2 },
    );
  });
  it('no exige secuencia a lo que nunca se leyó', () => {
    expect(evaluarIngreso(nuevo, CON, RUTA, CTX)).toMatchObject({
      nivel: 'OK',
      listo: false,
    });
  });
  it('avisa el salto nombrando lo que se salta', () => {
    const e = evaluarIngreso(bulto('EN_PROCESO', 1), CON, RUTA, CTX);
    expect(e.nivel).toBe('AVISO');
    expect(e.mensaje).toBe('Se salta Corte, Transferencia');
    expect(e.retroceso).toBe(false);
  });
  it('avisa el retroceso y el reingreso', () => {
    expect(
      evaluarIngreso(bulto('EN_PROCESO', 3), COR, RUTA, CTX),
    ).toMatchObject({ nivel: 'AVISO', retroceso: true });
    expect(evaluarIngreso(bulto('TERMINADO', 3), TRA, RUTA, CTX)).toMatchObject(
      { nivel: 'AVISO', retroceso: true },
    );
  });
  it('bloquea estar dos veces en la misma estación', () => {
    expect(evaluarIngreso(bulto('EN_PROCESO', 2), COR, RUTA, CTX).nivel).toBe(
      'BLOQUEADO',
    );
    expect(evaluarIngreso(bulto('UNIDO'), COR, RUTA, CTX).nivel).toBe(
      'BLOQUEADO',
    );
  });
  it('marca la estación que no está en la ruta', () => {
    expect(evaluarIngreso(nuevo, LAS, RUTA, CTX).nivel).toBe('FUERA_RUTA');
  });
  it('Hold no avisa, no mueve el paso y al volver tampoco avisa', () => {
    const enHold = evaluarIngreso(bulto('EN_PROCESO', 2), HOLD, RUTA, CTX);
    expect(enHold).toMatchObject({ nivel: 'OK', idEstacionRuta: 2 });
    expect(
      evaluarIngreso(bulto('EN_PROCESO', 7, 2), COR, RUTA, CTX),
    ).toMatchObject({ nivel: 'OK', listo: true });
  });
  it('una estación sin rutas (Diseño) o un ítem sin ruta no se validan', () => {
    expect(evaluarIngreso(bulto('TERMINADO', 4), DIS, RUTA, CTX).nivel).toBe(
      'OK',
    );
    expect(evaluarIngreso(bulto('TERMINADO', 4), COR, null, CTX).nivel).toBe(
      'OK',
    );
  });
  it('una subestación cuenta como el paso de su padre', () => {
    expect(
      evaluarIngreso(bulto('TERMINADO', 2), TRA2, RUTA, CTX),
    ).toMatchObject({ nivel: 'OK', idEstacionRuta: 3 });
    expect(evaluarIngreso(bulto('EN_PROCESO', 3), TRA2, RUTA, CTX).nivel).toBe(
      'OK',
    );
  });
  it('lo despachado no se re-despacha y volver avisa', () => {
    const exportado = bulto('EXPORTADO', 5);
    expect(evaluarIngreso(exportado, EXP, RUTA, CTX).nivel).toBe('BLOQUEADO');
    expect(evaluarIngreso(exportado, CON, RUTA, CTX)).toMatchObject({
      nivel: 'AVISO',
      retroceso: true,
    });
    expect(evaluarIngreso(exportado, HOLD, RUTA, CTX).nivel).toBe('AVISO');
  });
});

describe('evaluarSalida', () => {
  it('solo desde la estación donde está', () => {
    expect(evaluarSalida(bulto('EN_PROCESO', 2), COR).nivel).toBe('OK');
    expect(evaluarSalida(bulto('TERMINADO', 2), COR).nivel).toBe('BLOQUEADO');
    expect(evaluarSalida(bulto('EN_PROCESO', 1), COR).nivel).toBe('BLOQUEADO');
    expect(evaluarSalida(bulto('EXPORTADO', 5), EXP).nivel).toBe('BLOQUEADO');
  });
});

describe('preseleccionar', () => {
  const evaluar = (bultos: BultoMes[]) =>
    preseleccionar(bultos.map((b) => evaluarIngreso(b, TRA, RUTA, CTX)));
  it('propone los que vienen del paso anterior', () => {
    expect(evaluar([bulto('TERMINADO', 2), nuevo])).toEqual([true, false]);
  });
  it('si ninguno está listo, los que no avisan', () => {
    expect(evaluar([nuevo, bulto('EN_PROCESO', 1)])).toEqual([true, false]);
  });
  it('si todos saltan pasos, los propone', () => {
    expect(evaluar([bulto('EN_PROCESO', 1)])).toEqual([true]);
  });
  it('nunca propone retrocesos ni lo que ya está ahí', () => {
    expect(evaluar([bulto('EN_PROCESO', 4), bulto('EN_PROCESO', 3)])).toEqual([
      false,
      false,
    ]);
  });
});
