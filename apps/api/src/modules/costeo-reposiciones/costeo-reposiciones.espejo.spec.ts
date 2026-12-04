import { espejarReposicionEnSheets } from './reposiciones-espejo';

/**
 * Lo que el espejo manda a los Google Sheets legacy. En "Registro" va UNA fila por
 * defecto (cada una con su departamento, defecto y yardas) y la columna P lleva el
 * comentario del ERP —solo en la primera fila— y las piezas de ESE defecto. "Datos"
 * lleva una sola fila con el total.
 */
function armar(opciones: {
  comentario: string | null;
  conPrendas: boolean;
  dosDefectos?: boolean;
  /** Código de la planta; `null` = reposición sin área; sin indicar = DT1. */
  area?: string | null;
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
    yardasPapel: opciones.dosDefectos ? '3.5' : '2',
    yardasTela: '0.5',
    tipoPapel: { nombre: 'TEXTPRINT' },
    insumoTela: null,
    impresora: { codigo: 'MS 1' },
    calandra: null,
    area:
      opciones.area === undefined
        ? { codigo: 'DT1' }
        : opciones.area
          ? { codigo: opciones.area }
          : null,
    comentario: opciones.comentario,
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
      espejarReposicionEnSheets(
        prisma as never,
        sheets as never,
        detalle,
        '777-10-3',
      ),
  };
}

describe('espejo de reposiciones a Google Sheets', () => {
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

  it('"Datos" es UNA fila de 15 columnas con el total, sin comentario ni piezas', async () => {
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
