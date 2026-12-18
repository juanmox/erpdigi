/**
 * Reglas puras del "Dashboard Prod.": semanas ISO, tramos de vencimiento y las
 * frases con que abre cada pestaña. Los días van como texto `aaaa-mm-dd` (días
 * calendario de Guatemala, ver `dia-guatemala.ts`) y se operan en UTC para que
 * ningún huso los corra.
 */

const MS_DIA = 86_400_000;

const aUtc = (dia: string): number => {
  const [a, m, d] = dia.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
};

const aTexto = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const esDiaValido = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  aTexto(aUtc(v)) === v;

export const sumarDias = (dia: string, n: number): string =>
  aTexto(aUtc(dia) + n * MS_DIA);

/** `hasta - desde` en días (negativo si `hasta` es anterior). */
export const diasEntre = (desde: string, hasta: string): number =>
  Math.round((aUtc(hasta) - aUtc(desde)) / MS_DIA);

/** Todos los días del rango, extremos incluidos. */
export function diasDelRango(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

/** Semana ISO 8601 y el año al que pertenece (el del jueves de esa semana). */
export function semanaIsoDe(dia: string): { anio: number; semana: number } {
  const ms = aUtc(dia);
  const diaSemana = new Date(ms).getUTCDay() || 7; // lunes = 1 … domingo = 7
  const jueves = ms + (4 - diaSemana) * MS_DIA;
  const anio = new Date(jueves).getUTCFullYear();
  const enero = Date.UTC(anio, 0, 1);
  return { anio, semana: Math.floor((jueves - enero) / MS_DIA / 7) + 1 };
}

export interface RangoSemana {
  desde: string;
  hasta: string;
  semana: number;
  anio: number;
}

/** Lunes a domingo de la semana ISO que contiene `hoy`, corrida `desplazamiento` semanas. */
export function rangoSemana(hoy: string, desplazamiento = 0): RangoSemana {
  const diaSemana = new Date(aUtc(hoy)).getUTCDay() || 7;
  const lunes = sumarDias(hoy, 1 - diaSemana + desplazamiento * 7);
  return {
    desde: lunes,
    hasta: sumarDias(lunes, 6),
    ...semanaIsoDe(lunes),
  };
}

export type Tramo =
  | 'VENCIDA'
  | 'HOY'
  | 'UNO_A_TRES'
  | 'CUATRO_A_SIETE'
  | 'MAS_DE_SIETE';

export const TRAMOS: readonly Tramo[] = [
  'VENCIDA',
  'HOY',
  'UNO_A_TRES',
  'CUATRO_A_SIETE',
  'MAS_DE_SIETE',
];

/** Dónde cae una fecha del cliente respecto de hoy (solo para lo que aún no se exporta). */
export function tramoDe(fechaCliente: string, hoy: string): Tramo {
  const dias = diasEntre(hoy, fechaCliente);
  if (dias < 0) return 'VENCIDA';
  if (dias === 0) return 'HOY';
  if (dias <= 3) return 'UNO_A_TRES';
  if (dias <= 7) return 'CUATRO_A_SIETE';
  return 'MAS_DE_SIETE';
}

export interface ValidacionRango {
  desde: string;
  hasta: string;
}

/** `null` si el rango sirve; si no, el motivo. */
export function motivoRangoInvalido(
  desde: string,
  hasta: string,
  maxDias: number,
): string | null {
  if (!esDiaValido(desde) || !esDiaValido(hasta))
    return 'Las fechas deben venir como aaaa-mm-dd.';
  if (desde > hasta) return 'La fecha inicial es posterior a la final.';
  if (diasEntre(desde, hasta) + 1 > maxDias)
    return `El rango puede abarcar hasta ${maxDias} días.`;
  return null;
}

const plural = (n: number, uno: string, varios: string) =>
  `${n.toLocaleString('es-GT')} ${n === 1 ? uno : varios}`;

/** Frase con la que abre la pestaña Entregas. */
export function fraseEntregas(d: {
  ordenes: number;
  vencidas: number;
  hoy: number;
  exportadas: number;
}): string {
  if (d.ordenes === 0) return 'No hay órdenes con fecha de entrega en este rango.';
  const partes = [
    d.vencidas > 0 ? `${d.vencidas.toLocaleString('es-GT')} vencidas` : null,
    d.hoy > 0
      ? `${d.hoy.toLocaleString('es-GT')} ${d.hoy === 1 ? 'vence' : 'vencen'} hoy`
      : null,
    `${d.exportadas.toLocaleString('es-GT')} ya ${d.exportadas === 1 ? 'se exportó' : 'se exportaron'}`,
  ].filter(Boolean);
  return `En este rango se entregan ${plural(d.ordenes, 'orden', 'órdenes')}: ${partes.join(', ')}.`;
}

/** Frase con la que abre la pestaña Planta. */
export function frasePlanta(d: {
  hayLecturas: boolean;
  enPlanta: number;
  ingresaron: number;
  exportadas: number;
}): string {
  if (!d.hayLecturas)
    return 'Todavía no hay lecturas del MES en este rango: la planta no ha escaneado órdenes.';
  return (
    `Hay ${plural(d.enPlanta, 'orden', 'órdenes')} en planta; en este rango ` +
    `${d.ingresaron === 1 ? 'entró' : 'entraron'} ${d.ingresaron.toLocaleString('es-GT')} ` +
    `y se ${d.exportadas === 1 ? 'exportó' : 'exportaron'} ${d.exportadas.toLocaleString('es-GT')}.`
  );
}

/** Frase con la que abre la pestaña Tipos y exportación. */
export function fraseTipos(d: {
  ordenes: number;
  aExportar: number;
  exportadas: number;
  aTiempoPct: number | null;
}): string {
  if (d.ordenes === 0 && d.exportadas === 0)
    return 'No hay órdenes con fecha de entrega en este rango.';
  const cumple =
    d.aTiempoPct === null
      ? ''
      : ` El ${Math.round(d.aTiempoPct)} % de lo exportado salió a tiempo.`;
  return (
    `Quedan ${plural(d.aExportar, 'orden', 'órdenes')} por exportar y ` +
    `${d.exportadas.toLocaleString('es-GT')} ya ${d.exportadas === 1 ? 'salió' : 'salieron'} en el rango.${cumple}`
  );
}
