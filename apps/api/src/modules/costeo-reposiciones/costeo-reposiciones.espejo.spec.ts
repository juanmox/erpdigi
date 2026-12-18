import { espejarReposicionEnSheets } from './reposiciones-espejo';

/**
 * Lo que el espejo manda a los Google Sheets legacy. En "Registro" va UNA fila por
 * defecto (cada una con su departamento, defecto y yardas) y la columna P lleva el
 * comentario del ERP —solo en la primera fila— y las piezas de ESE defecto. "Datos"
 * lleva una fila por rollo usado.
 */
/** Lo que el equipo de impresión asigna a un defecto, con el rollo ya resuelto. */
function consumoDe(
  impresora: string,
  factura: string,
  secuencia: number,
  tela: string,
) {
  return {
    impresora: { codigo: impresora },
    insumoTela: { descripcion: tela },
    tipoPapel: { nombre: 'TEXTPRINT' },
    montajeRollo: {
      rolloPapel: {
        secuencia,
        facturaPapel: { numeroFactura: factura, totalRollos: 10 },
      },
    },
  };
}

function armar(opciones: {
  comentario: string | null;
  conPrendas: boolean;
  dosDefectos?: boolean;
  /** El segundo defecto salió de otra impresora (y por lo tanto de otro rollo). */
  otraImpresora?: boolean;
  /** Código de la planta; `null` = reposición sin área; sin indicar = DT1. */
  area?: string | null;
  /** Con lo que DT1 captura solo para la hoja de solicitudes. */
  conDatosDeSolicitud?: boolean;
  /** Materiales que la reposición lleva además de la tela (requisición mixta). */
  conMateriales?: boolean;
}) {
  const filas: Record<string, unknown[][]> = {};
  const sheets = {
    agregarFilas: (_id: string, hoja: string, f: unknown[][]) => {
      filas[hoja] = f;
      return Promise.resolve();
    },
    agregarFila: (_id: string, hoja: string, f: unknown[]) => {
      filas[hoja] = [f];
      return Promise.resolve();
    },
  };
  const prisma = {
    ordenProduccion: {
      findUnique: () =>
        Promise.resolve({
          cliente: { nombre: 'BSN SPORTS' },
          lineasProduccion: [],
        }),
    },
  };
  const defectos = [
    {
      idReposicionDefecto: 10,
      defecto: { nombre: 'MANCHA' },
      departamento: { nombre: 'CORTE' },
      empleado: null,
      yardasPapel: '2',
      yardasTela: '0.5',
      ...consumoDe('MS 1', '777', 3, 'JERSEY 220'),
    },
    ...(opciones.dosDefectos
      ? [
          {
            idReposicionDefecto: 11,
            defecto: { nombre: 'ARRUGA DE PAPEL' },
            departamento: { nombre: 'TRANSFERENCIA' },
            empleado: { nombres: 'Ana' },
            yardasPapel: '1.5',
            yardasTela: '0',
            ...(opciones.otraImpresora
              ? consumoDe('MP 7', '888', 5, 'WOVEN')
              : consumoDe('MS 1', '777', 3, 'WOVEN')),
          },
        ]
      : []),
  ];
  const detalle = {
    fecha: new Date('2026-10-27T15:00:00Z'),
    idOrdenProduccion: 1,
    ordenProduccion: { codigo: '26OP000001' },
    codigoRepo: '26OP000001R01',
    bodegaSac: null,
    calandra: null,
    area:
      opciones.area === undefined
        ? { codigo: 'DT1' }
        : opciones.area
          ? { codigo: opciones.area }
          : null,
    comentario: opciones.comentario,
    ...(opciones.conDatosDeSolicitud
      ? {
          fechaExportacion: new Date('2026-10-30T00:00:00Z'),
          prioridadDespacho: 'COSTURA - PRIORIDAD 2',
          solicitante: 'CALIDAD FINAL',
        }
      : {}),
    reposicionInsumos: opciones.conMateriales
      ? [
          {
            cantidad: '2',
            insumo: {
              codigo: '173002',
              descripcion: 'PAPEL ADHESIVO',
              unidad: { nombre: 'YARDAS' },
            },
          },
          {
            cantidad: '12',
            insumo: {
              codigo: '61601403',
              descripcion: 'ETIQUETA',
              unidad: { nombre: 'UNIDAD' },
            },
          },
        ]
      : [],
    defectos,
    prendas: opciones.conPrendas
      ? [
          {
            idReposicionDefecto: 10,
            producto: { codigo: 'BSN-FB01N' },
            lineaProduccion: { codigoLine: '7013425919-2' },
            talla: { nombre: 'L' },
            pieza: { nombre: 'MANGA DER' },
            cantidad: 3,
          },
          {
            idReposicionDefecto: 10,
            producto: { codigo: 'BSN-FB01N' },
            lineaProduccion: { codigoLine: '7013425919-2' },
            talla: { nombre: 'XL' },
            pieza: { nombre: 'CUELLO V' },
            cantidad: 1,
          },
          ...(opciones.dosDefectos
            ? [
                {
                  idReposicionDefecto: 11,
                  producto: { codigo: 'BSN-FB01N' },
                  lineaProduccion: { codigoLine: '7013425919-4' },
                  talla: { nombre: 'S' },
                  pieza: { nombre: 'PRENDA COMPLETA' },
                  cantidad: 6,
                },
              ]
            : []),
        ]
      : [],
  };
  return {
    filas,
    correr: () =>
      espejarReposicionEnSheets(prisma as never, sheets as never, detalle),
  };
}

describe('espejo de reposiciones a Google Sheets', () => {
  it('con tela y materiales: la tela va normal y los materiales en el comentario, una sola vez', async () => {
    const t = armar({
      comentario: 'Mancha',
      conPrendas: false,
      dosDefectos: true,
      conMateriales: true,
    });
    await t.correr();
    const [fila1, fila2] = t.filas['Registro'];
    // La tela se registra como siempre.
    expect(fila1[9]).toBe('JERSEY 220');
    expect(fila1[10]).toBe(0.5);
    // Los materiales van en el comentario de la primera fila, y solo ahí.
    expect(fila1[15]).toBe(
      'Mancha | Materiales: 173002 PAPEL ADHESIVO × 2 YARDAS · 61601403 ETIQUETA × 12 UNIDAD',
    );
    expect(fila2[15]).toBe('');
  });

  it('comentario del ERP + piezas por ítem, en "Registro" (col. P)', async () => {
    const t = armar({
      comentario: 'Se rompió en el calandrado',
      conPrendas: true,
    });
    await t.correr();
    expect(t.filas['Registro']).toHaveLength(1);
    // 15 del legacy + P "Comentario" + Q "AREA".
    expect(t.filas['Registro'][0]).toHaveLength(17);
    expect(t.filas['Registro'][0][15]).toBe(
      'Se rompió en el calandrado | Piezas: BSN-FB01N (7013425919-2) L×3 MANGA DER, XL×1 CUELLO V',
    );
  });

  it('la planta de origen va en la columna Q "AREA" y no corre las anteriores', async () => {
    const t = armar({ comentario: 'x', conPrendas: false, area: 'DT2' });
    await t.correr();
    const fila = t.filas['Registro'][0];
    expect(fila[16]).toBe('DT2');
    // lo que ya leen los Dashboards sigue en su lugar: P es el comentario, no el área
    expect(fila[15]).toBe('x');
    expect(fila[14]).toBe('777-10-3'); // NRollo, la O
  });

  it('con dos defectos el área se repite en cada fila (es de la reposición, no del defecto)', async () => {
    const t = armar({
      comentario: null,
      conPrendas: false,
      dosDefectos: true,
      area: 'DT2',
    });
    await t.correr();
    expect(t.filas['Registro'].map((f) => f[16])).toEqual(['DT2', 'DT2']);
  });

  it('sin área (anterior al campo, o empresa sin áreas) va vacía, no "undefined" ni "null"', async () => {
    const t = armar({ comentario: null, conPrendas: false, area: null });
    await t.correr();
    expect(t.filas['Registro'][0]).toHaveLength(17);
    expect(t.filas['Registro'][0][16]).toBe('');
  });

  it('lo que DT1 captura para la hoja de solicitudes no llega a "Registro" ni a "Datos"', async () => {
    const t = armar({
      comentario: 'x',
      conPrendas: false,
      conDatosDeSolicitud: true,
    });
    await t.correr();
    // Las 17 columnas de "Registro", de FECHA a AREA, y ninguna más.
    expect(t.filas['Registro'][0]).toEqual([
      '27/10/2026 09:00',
      '26OP000001',
      '26OP000001R01',
      'CORTE',
      'Sin responsable',
      'MANCHA',
      '',
      2,
      'TEXTPRINT',
      'JERSEY 220',
      0.5,
      'BSN SPORTS',
      'MS 1',
      '',
      '777-10-3',
      'x',
      'DT1',
    ]);
    expect(t.filas['Datos'][0]).toHaveLength(15);
    expect(JSON.stringify(t.filas)).not.toMatch(
      /PRIORIDAD|CALIDAD FINAL|30\/10/,
    );
  });

  it('sin comentario manda solo las piezas', async () => {
    const t = armar({ comentario: null, conPrendas: true });
    await t.correr();
    expect(t.filas['Registro'][0][15]).toBe(
      'Piezas: BSN-FB01N (7013425919-2) L×3 MANGA DER, XL×1 CUELLO V',
    );
  });

  it('sin prendas (OP migrada) manda solo el comentario, como antes', async () => {
    const t = armar({ comentario: 'Solo comentario', conPrendas: false });
    await t.correr();
    expect(t.filas['Registro'][0][15]).toBe('Solo comentario');
  });

  it('dos defectos: una fila por defecto, mismo No. REPO, cada una con lo suyo', async () => {
    const t = armar({
      comentario: 'Nota general',
      conPrendas: true,
      dosDefectos: true,
    });
    await t.correr();
    const [f1, f2] = t.filas['Registro'];
    expect(t.filas['Registro']).toHaveLength(2);
    // mismo No. REPO y misma OP en las dos
    expect(f1[1]).toBe(f2[1]);
    expect(f1[2]).toBe(f2[2]);
    // departamento, responsable, defecto y yardas propios de cada defecto
    expect([f1[3], f1[4], f1[5], f1[7], f1[10]]).toEqual([
      'CORTE',
      'Sin responsable',
      'MANCHA',
      2,
      0.5,
    ]);
    expect([f2[3], f2[4], f2[5], f2[7], f2[10]]).toEqual([
      'TRANSFERENCIA',
      'Ana',
      'ARRUGA DE PAPEL',
      1.5,
      0,
    ]);
    // el comentario general solo en la primera fila; las piezas, las de cada defecto
    expect(f1[15]).toContain('Nota general');
    expect(f2[15]).toBe('Piezas: BSN-FB01N (7013425919-4) S×6 PRENDA COMPLETA');
    // las yardas de las filas suman el total de la reposición
    expect(Number(f1[7]) + Number(f2[7])).toBe(3.5);
  });

  it('cada fila lleva la tela, la impresora y el rollo de SU defecto', async () => {
    const t = armar({
      comentario: null,
      conPrendas: false,
      dosDefectos: true,
      otraImpresora: true,
    });
    await t.correr();
    // J tela, M impresora, O NRollo
    expect(t.filas['Registro'].map((f) => [f[9], f[12], f[14]])).toEqual([
      ['JERSEY 220', 'MS 1', '777-10-3'],
      ['WOVEN', 'MP 7', '888-10-5'],
    ]);
    // "Datos": una fila por rollo usado
    expect(t.filas['Datos'].map((f) => [f[5], f[12], f[14]])).toEqual([
      ['MS 1', 2, '777-10-3'],
      ['MP 7', 1.5, '888-10-5'],
    ]);
  });

  it('"Datos" con un solo rollo es UNA fila de 15 columnas con el total, sin comentario ni piezas', async () => {
    const t = armar({
      comentario: 'algo',
      conPrendas: true,
      dosDefectos: true,
    });
    await t.correr();
    expect(t.filas['Datos']).toHaveLength(1);
    expect(t.filas['Datos'][0]).toHaveLength(15);
    expect(t.filas['Datos'][0][12]).toBe(3.5);
    expect(t.filas['Datos'][0].join('|')).not.toContain('Piezas');
  });
});
