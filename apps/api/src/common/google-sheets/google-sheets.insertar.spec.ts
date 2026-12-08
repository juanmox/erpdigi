import { GoogleSheetsService } from './google-sheets.service';

/** Un cliente de Sheets de mentira que anota lo que se le pide escribir. */
function conCliente(opciones: {
  columnas: number;
  filas: number;
  /** Filas que tiene la hoja, con o sin dato. */
  total?: number;
}) {
  const pedidos: Record<string, unknown>[] = [];
  const servicio = new GoogleSheetsService();
  Object.assign(servicio, {
    client: {
      spreadsheets: {
        get: () =>
          Promise.resolve({
            data: {
              sheets: [
                {
                  properties: {
                    sheetId: 7,
                    title: 'Hoja',
                    gridProperties: {
                      columnCount: opciones.columnas,
                      rowCount: opciones.total ?? 100,
                    },
                  },
                },
              ],
            },
          }),
        values: {
          get: ({ range }: { range: string }) =>
            Promise.resolve({
              data: {
                values: range.endsWith('1')
                  ? undefined
                  : Array.from({ length: opciones.filas }, () => ['x']),
              },
            }),
        },
        batchUpdate: (p: {
          requestBody: { requests: Record<string, unknown>[] };
        }) => {
          pedidos.push(...p.requestBody.requests);
          return Promise.resolve({});
        },
      },
    },
  });
  const insertar = (hoja = 'Hoja') =>
    servicio.insertarFilas(
      'id',
      hoja,
      {
        columnaClave: 1,
        desdeColumna: 1,
        columnasFormula: [0],
        tituloUltimaColumna: 'COMENTARIOS',
      },
      [
        ['a', 2, null],
        ['b', 3, 'c'],
      ],
    );
  return { pedidos, insertar };
}

const de = (pedidos: Record<string, unknown>[], tipo: string) =>
  pedidos.filter((p) => tipo in p).map((p) => p[tipo]);

const filasModelo = (pedidos: Record<string, unknown>[]) =>
  de(pedidos, 'copyPaste').map(
    (p) => (p as { source: { startRowIndex: number } }).source.startRowIndex,
  );

describe('insertarFilas', () => {
  it('inserta después de la última fila con dato, sin tocar la columna de fórmula', async () => {
    const t = conCliente({ columnas: 3, filas: 10 });
    await expect(t.insertar()).resolves.toBe(true);

    // La columna que faltaba para el título, y el título.
    expect(de(t.pedidos, 'appendDimension')).toEqual([
      { sheetId: 7, dimension: 'COLUMNS', length: 1 },
    ]);
    expect(de(t.pedidos, 'insertDimension')).toEqual([
      {
        range: { sheetId: 7, dimension: 'ROWS', startIndex: 10, endIndex: 12 },
        inheritFromBefore: true,
      },
    ]);
    // Formato, listas desplegables y la fórmula de la A, copiados de la primera fila
    // vacía, que tras insertar dos filas queda en la 13 (índice 12).
    expect(
      de(t.pedidos, 'copyPaste').map(
        (p) => (p as { pasteType: string }).pasteType,
      ),
    ).toEqual(['PASTE_FORMAT', 'PASTE_DATA_VALIDATION', 'PASTE_FORMULA']);
    expect(filasModelo(t.pedidos)).toEqual([12, 12, 12]);
    const escrituras = de(t.pedidos, 'updateCells') as {
      start: { rowIndex: number; columnIndex: number };
      rows: { values: unknown[] }[];
    }[];
    expect(escrituras.map((e) => e.start)).toEqual([
      { sheetId: 7, rowIndex: 0, columnIndex: 3 },
      { sheetId: 7, rowIndex: 10, columnIndex: 1 },
    ]);
    // Valores tipados: el texto nunca se interpreta como fórmula; el vacío no escribe.
    expect(escrituras[1].rows[0].values).toEqual([
      { userEnteredValue: { stringValue: 'a' } },
      { userEnteredValue: { numberValue: 2 } },
      {},
    ]);
  });

  it('sin filas vacías debajo, copia de la anterior', async () => {
    const t = conCliente({ columnas: 4, filas: 10, total: 10 });
    await expect(t.insertar()).resolves.toBe(true);
    expect(filasModelo(t.pedidos)).toEqual([9, 9, 9]);
  });

  it('si no está la pestaña no escribe nada y no lanza', async () => {
    const t = conCliente({ columnas: 4, filas: 10 });
    await expect(t.insertar('Otra')).resolves.toBe(false);
    expect(t.pedidos).toEqual([]);
  });
});
