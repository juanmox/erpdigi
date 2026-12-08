import { Injectable, Logger } from '@nestjs/common';
import { google, sheets_v4 } from 'googleapis';

// Mismo formato de texto que ya usaba Utilities.formatDate(fecha, tz,
// "dd/MM/yyyy HH:mm") en el Código.gs legacy — hay que igualarlo exacto para
// no romper el parseo de fecha que ya tienen los Dashboards de Data Studio.
const formatterFechaSheets = new Intl.DateTimeFormat('es-GT', {
  timeZone: 'America/Guatemala',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatearFechaSheets(fecha: Date): string {
  const partes = Object.fromEntries(
    formatterFechaSheets.formatToParts(fecha).map((p) => [p.type, p.value]),
  );
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
}

/**
 * Un valor para `insertarFilas`: texto, número, o un número de serie de fecha/hora de la
 * hoja (`serieDeDia`, `serieDeHora`). Vacío = no escribir nada en la celda.
 */
export type CeldaHoja = string | number | null;

/** Días desde 1899-12-30, que es como las hojas guardan una fecha. */
export function serieDeDia(anio: number, mes: number, dia: number): number {
  return (Date.UTC(anio, mes - 1, dia) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

/** La hora como fracción del día. */
export function serieDeHora(horas: number, minutos: number): number {
  return (horas * 60 + minutos) / 1440;
}

function letraColumna(indice: number): string {
  return indice < 26
    ? String.fromCharCode(65 + indice)
    : letraColumna(Math.floor(indice / 26) - 1) + letraColumna(indice % 26);
}

function celda(v: CeldaHoja): sheets_v4.Schema$CellData {
  if (v == null || v === '') return {};
  return typeof v === 'number'
    ? { userEnteredValue: { numberValue: v } }
    : { userEnteredValue: { stringValue: v } };
}

// Espejo hacia los dos Google Sheets legacy (Forma 1, "Código.gs") que
// todavía alimentan los Dashboards de Google Data Studio mientras se migra
// del todo — ver CLAUDE.md. Postgres es la fuente de verdad: si esto falla
// (credenciales faltantes, cuota de Google, red), nunca debe bloquear ni
// revertir el guardado real, solo se registra el error (confirmado con el
// usuario).
@Injectable()
export class GoogleSheetsService {
  private readonly logger = new Logger(GoogleSheetsService.name);
  private client: sheets_v4.Sheets | null | undefined;

  // GoogleAuth/google.sheets() no hacen I/O al construirse (el token recién
  // se pide en la primera llamada real) — no hace falta que esto sea async.
  private getClient(): sheets_v4.Sheets | null {
    if (this.client !== undefined) return this.client;
    const keyFile = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH;
    if (!keyFile) {
      this.logger.warn(
        'GOOGLE_SHEETS_CREDENTIALS_PATH no configurado — se omite el espejo a Google Sheets',
      );
      this.client = null;
      return this.client;
    }
    const auth = new google.auth.GoogleAuth({
      keyFile,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    this.client = google.sheets({ version: 'v4', auth });
    return this.client;
  }

  /**
   * Inserta filas justo después de la última que tenga dato en `columnaClave`, para hojas
   * que NO admiten `append`: las que traen fórmulas pre-rellenadas hacia abajo (el append
   * las toma como datos y escribiría miles de filas más allá).
   *
   * INSERTA en vez de escribir sobre una fila vacía: si alguien está tecleando ahí, su
   * fila se corre hacia abajo y no se pisa nada. El formato, las listas desplegables y las
   * fórmulas de `columnasFormula` se copian de la primera fila vacía de abajo (la plantilla
   * de la hoja) y no de la anterior: las filas tecleadas traen colores puestos a mano y a
   * veces perdieron alguna lista, y eso se arrastraría a todas las siguientes. El resto se
   * escribe con valores tipados, que nunca se interpretan como fórmula.
   *
   * Devuelve false si no se pudo escribir (queda en el log). Nunca lanza.
   */
  async insertarFilas(
    spreadsheetId: string,
    hoja: string,
    opciones: {
      /** Índice (0 = A) de la columna que marca hasta dónde hay datos. */
      columnaClave: number;
      /** Primera columna que se escribe: las anteriores son de la hoja. */
      desdeColumna: number;
      columnasFormula: number[];
      /** Título de la última columna, si todavía no lo tiene. */
      tituloUltimaColumna?: string;
    },
    filas: CeldaHoja[][],
  ): Promise<boolean> {
    if (filas.length === 0) return true;
    try {
      const client = this.getClient();
      if (!client) return false;
      const meta = await client.spreadsheets.get({
        spreadsheetId,
        fields:
          'sheets.properties(sheetId,title,gridProperties(columnCount,rowCount))',
      });
      const props = meta.data.sheets?.find(
        (s) => s.properties?.title === hoja,
      )?.properties;
      if (props?.sheetId == null)
        throw new Error(`no existe la pestaña "${hoja}"`);
      const sheetId = props.sheetId;
      const columnas = opciones.desdeColumna + filas[0].length;
      const actuales = props.gridProperties?.columnCount ?? 0;

      const clave = letraColumna(opciones.columnaClave);
      const datos = await client.spreadsheets.values.get({
        spreadsheetId,
        range: `'${hoja}'!${clave}:${clave}`,
      });
      // La API recorta las vacías del final: el largo es la última fila con dato.
      const ultima = datos.data.values?.length ?? 0;
      if (ultima < 2) throw new Error('la hoja no tiene filas de referencia');

      const pedidos: sheets_v4.Schema$Request[] = [];
      if (actuales < columnas)
        pedidos.push({
          appendDimension: {
            sheetId,
            dimension: 'COLUMNS',
            length: columnas - actuales,
          },
        });
      let titulada = false;
      if (opciones.tituloUltimaColumna && actuales >= columnas) {
        const t = await client.spreadsheets.values.get({
          spreadsheetId,
          range: `'${hoja}'!${letraColumna(columnas - 1)}1`,
        });
        titulada = !!t.data.values?.[0]?.[0];
      }
      if (opciones.tituloUltimaColumna && !titulada)
        pedidos.push({
          updateCells: {
            start: { sheetId, rowIndex: 0, columnIndex: columnas - 1 },
            rows: [{ values: [celda(opciones.tituloUltimaColumna)] }],
            fields: 'userEnteredValue',
          },
        });

      // Tras insertar, la primera fila vacía queda debajo de las nuevas. Si la hoja no
      // tiene ninguna, queda la fila anterior.
      const filaModelo =
        ultima < (props.gridProperties?.rowCount ?? 0)
          ? ultima + filas.length
          : ultima - 1;
      const modelo = {
        sheetId,
        startRowIndex: filaModelo,
        endRowIndex: filaModelo + 1,
      };
      const nuevas = {
        sheetId,
        startRowIndex: ultima,
        endRowIndex: ultima + filas.length,
      };
      pedidos.push({
        insertDimension: {
          range: {
            sheetId,
            dimension: 'ROWS',
            startIndex: ultima,
            endIndex: ultima + filas.length,
          },
          inheritFromBefore: true,
        },
      });
      for (const pasteType of ['PASTE_FORMAT', 'PASTE_DATA_VALIDATION'])
        pedidos.push({
          copyPaste: {
            source: {
              ...modelo,
              startColumnIndex: 0,
              endColumnIndex: columnas,
            },
            destination: {
              ...nuevas,
              startColumnIndex: 0,
              endColumnIndex: columnas,
            },
            pasteType,
          },
        });
      for (const c of opciones.columnasFormula)
        pedidos.push({
          copyPaste: {
            source: {
              ...modelo,
              startColumnIndex: c,
              endColumnIndex: c + 1,
            },
            destination: {
              ...nuevas,
              startColumnIndex: c,
              endColumnIndex: c + 1,
            },
            pasteType: 'PASTE_FORMULA',
          },
        });
      pedidos.push({
        updateCells: {
          start: {
            sheetId,
            rowIndex: ultima,
            columnIndex: opciones.desdeColumna,
          },
          rows: filas.map((f) => ({ values: f.map(celda) })),
          fields: 'userEnteredValue',
        },
      });

      // Un solo batchUpdate: se aplica todo o nada.
      await client.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: pedidos },
      });
      this.logger.log(
        `Espejo a Google Sheets: ${filas.length} fila(s) en "${hoja}"`,
      );
      return true;
    } catch (err) {
      this.logger.error(
        `Error al escribir en Google Sheets (${spreadsheetId}, hoja "${hoja}"): ${err instanceof Error ? err.message : err}`,
      );
      return false;
    }
  }

  /** Agrega UNA fila. Atajo sobre agregarFilas() para el caso de a una. */
  async agregarFila(
    spreadsheetId: string | undefined,
    hoja: string,
    valores: (string | number)[],
  ): Promise<void> {
    return this.agregarFilas(spreadsheetId, hoja, [valores]);
  }

  /**
   * Agrega varias filas al final de la hoja en UNA sola llamada a la API.
   * Importa: un envío masivo de consumo genera una fila por talla (50 líneas
   * de 6 tallas son 300 filas), y mandarlas de a una gastaría 300 llamadas
   * contra la cuota de Google por algo que la API acepta de un saque.
   *
   * Nunca lanza — cualquier error queda solo en el log del servidor.
   */
  async agregarFilas(
    spreadsheetId: string | undefined,
    hoja: string,
    filas: (string | number)[][],
  ): Promise<void> {
    if (filas.length === 0) return;
    if (!spreadsheetId) {
      this.logger.warn(
        `agregarFilas("${hoja}") sin spreadsheetId — revisar GOOGLE_SHEETS_ID_* en .env y en env.validation.ts`,
      );
      return;
    }
    try {
      const client = this.getClient();
      if (!client) return;
      await client.spreadsheets.values.append({
        spreadsheetId,
        range: `${hoja}!A:A`,
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: filas },
      });
      this.logger.log(
        `Espejo a Google Sheets: ${filas.length} fila(s) en "${hoja}"`,
      );
    } catch (err) {
      this.logger.error(
        `Error al escribir en Google Sheets (${spreadsheetId}, hoja "${hoja}"): ${err instanceof Error ? err.message : err}`,
      );
    }
  }
}
