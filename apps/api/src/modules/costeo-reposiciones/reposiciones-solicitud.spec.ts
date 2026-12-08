import { cabeceraDeConsumo, consumoAsignado } from './consumo';
import {
  claveEquivalencia,
  filasSolicitud,
  numeroDeItem,
  textoLado,
  textoOp,
} from './reposiciones-solicitud';

const reposicion = {
  fecha: new Date('2026-12-07T20:30:00Z'), // 14:30 en Guatemala
  fechaExportacion: new Date('2026-12-09T00:00:00Z'),
  prioridadDespacho: 'COSTURA - PRIORIDAD 2',
  solicitante: 'CALIDAD FINAL',
  comentario: '# 23, color rojo',
  ordenProduccion: { correlativo: 36138 },
  defectos: [
    {
      idReposicionDefecto: 1,
      yardasTela: '0.81',
      defecto: { nombre: 'Mota' },
      departamento: { nombre: 'Confección' },
      empleado: null,
      insumoTela: { descripcion: 'JERSEY 220' },
      impresora: { codigo: 'MS 6' },
    },
  ],
  prendas: [
    {
      idReposicionDefecto: 1,
      lineaProduccion: { codigoLine: '7013425919-2' },
      producto: { deporte: 'Soccer', estilo: { nombre: 'JERSEY' } },
      talla: { nombre: 'M' },
      pieza: { nombre: 'MANGA IZQ' },
      cantidad: 2,
    },
    {
      idReposicionDefecto: 1,
      lineaProduccion: { codigoLine: '7013425919-1' },
      producto: { deporte: 'Soccer', estilo: { nombre: 'JERSEY' } },
      talla: { nombre: 'L' },
      pieza: { nombre: 'FRONTAL' },
      cantidad: 1,
    },
  ],
};

describe('filas de la hoja FR-RE-0002', () => {
  const equivalencias = new Map([
    [claveEquivalencia('DEFECTO', 'Mota'), '31. MOTA'],
    [claveEquivalencia('DEPARTAMENTO', 'Confección'), '11. CONFECCION'],
    [claveEquivalencia('PRENDA', 'Soccer|JERSEY'), 'SOCCER JERSEY'],
  ]);

  it('una fila de B a Y por defecto, con las equivalencias de la hoja', () => {
    const [f] = filasSolicitud(reposicion, equivalencias);
    expect(f).toHaveLength(24);
    expect(f.slice(0, 16)).toEqual([
      46365, // B: 09/12/2026
      (14 * 60 + 30) / 1440, // C
      'CALIDAD FINAL',
      'Montado',
      46363, // F: 07/12/2026
      'COSTURA - PRIORIDAD 2',
      '36138-1, 2',
      'SOCCER JERSEY',
      '11. CONFECCION',
      '2 MANGA IZQ TALLA M / 1 FRONTAL TALLA L',
      'IZQ',
      '31. MOTA',
      3,
      '--',
      '--',
      null, // Q responsable
    ]);
    expect(f.slice(19)).toEqual([
      0.81, // U: consumo
      'JERSEY 220', // V: la tela, con su nombre registrado
      'MS6', // W: impresora
      null,
      '# 23, color rojo', // Y
    ]);
  });

  it('sin equivalencia escribe el nombre del ERP, para que la hoja lo marque', () => {
    const [f] = filasSolicitud(reposicion, new Map());
    expect([f[7], f[8], f[11]]).toEqual([
      'SOCCER JERSEY',
      'CONFECCIÓN',
      'MOTA',
    ]);
  });

  it('sin fecha de exportación, la columna B queda vacía', () => {
    const [f] = filasSolicitud(
      { ...reposicion, fechaExportacion: null },
      new Map(),
    );
    expect(f[0]).toBeNull();
  });

  it('ítem, OP y lado', () => {
    expect(numeroDeItem('7013425919')).toBe(1);
    expect(numeroDeItem('7013425919-12')).toBe(12);
    expect(textoOp(36262, [])).toBe('36262');
    expect(textoOp(36262, ['x-3', 'x-3'])).toBe('36262-3');
    expect(textoLado(['MANGA DER', 'MANGA IZQ'])).toBe('IZQ / DER');
    expect(textoLado(['CUELLO V'])).toBe('---');
  });
});

describe('consumo de una reposición', () => {
  it('la cabecera suma las yardas y toma el primer defecto que gastó papel', () => {
    expect(
      cabeceraDeConsumo([
        { idInsumoTela: 1, idImpresora: null, yardasPapel: 0, yardasTela: 0.1 },
        { idInsumoTela: 2, idImpresora: 6, yardasPapel: 0.2, yardasTela: 0.2 },
      ]),
    ).toEqual({
      yardasPapel: 0.2,
      yardasTela: 0.3,
      idInsumoTela: 2,
      idImpresora: 6,
    });
  });

  it('las anteriores sin marca cuentan como asignadas si ya tenían impresora', () => {
    expect(
      consumoAsignado({ consumoAsignadoEn: null, idImpresora: null }),
    ).toBe(false);
    expect(consumoAsignado({ consumoAsignadoEn: null, idImpresora: 3 })).toBe(
      true,
    );
  });
});
