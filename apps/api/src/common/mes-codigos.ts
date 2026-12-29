/**
 * Qué se acaba de leer en el MES. El contenido de los QR es solo letras y
 * números (docs/05 §5): un lector en modo teclado con otra distribución puede
 * cambiar los símbolos, así que acá no hay ninguno que interpretar.
 */
export type TipoContenedor = 'TOTE' | 'UNIPACK' | 'ROLLO';

export type CodigoMes =
  | { tipo: 'OP'; codigo: string }
  | { tipo: 'BULTO'; idBulto: number }
  | { tipo: 'ESTACION'; codigo: string }
  | { tipo: 'CONTENEDOR'; contenedor: TipoContenedor; numero: number }
  | { tipo: 'NIVEL'; rack: string; numero: number }
  | { tipo: 'LINEA'; numero: number };

/** TT = tote, UP = unipack, RL = rollo. */
const PREFIJO_A_TIPO: Record<string, TipoContenedor> = {
  TT: 'TOTE',
  UP: 'UNIPACK',
  RL: 'ROLLO',
};
const TIPO_A_PREFIJO: Record<string, string> = {
  TOTE: 'TT',
  UNIPACK: 'UP',
  ROLLO: 'RL',
};
const TIPO_A_NOMBRE: Record<string, string> = {
  TOTE: 'Tote',
  UNIPACK: 'Unipack',
  ROLLO: 'Rollo',
};

export function parsearCodigoMes(texto: string): CodigoMes | null {
  const t = texto.replace(/\s+/g, '').toUpperCase();
  if (/^\d{2}OP\d{1,6}$/.test(t)) return { tipo: 'OP', codigo: t };
  const linea = /^LN(\d{1,3})$/.exec(t);
  if (linea && Number(linea[1]) > 0)
    return { tipo: 'LINEA', numero: Number(linea[1]) };
  const bulto = /^BU(\d{1,9})$/.exec(t);
  if (bulto && Number(bulto[1]) > 0)
    return { tipo: 'BULTO', idBulto: Number(bulto[1]) };
  const contenedor = /^(TT|UP|RL)(\d{1,9})$/.exec(t);
  if (contenedor && Number(contenedor[2]) > 0)
    return {
      tipo: 'CONTENEDOR',
      contenedor: PREFIJO_A_TIPO[contenedor[1]],
      numero: Number(contenedor[2]),
    };
  const nivel = /^NV([A-Z]{1,3})(\d{1,2})$/.exec(t);
  if (nivel && Number(nivel[2]) > 0)
    return { tipo: 'NIVEL', rack: nivel[1], numero: Number(nivel[2]) };
  const estacion = /^ES([A-Z0-9]{1,10})$/.exec(t);
  if (estacion) return { tipo: 'ESTACION', codigo: estacion[1] };
  return null;
}

/** El contenido del QR de un bulto. */
export function codigoBulto(idBulto: number): string {
  return `BU${idBulto}`;
}

export function codigoContenedor(tipo: string, numero: number): string {
  return `${TIPO_A_PREFIJO[tipo] ?? 'TT'}${numero}`;
}

/** "Tote 12", "Unipack 3", "Rollo 5". */
export function nombreContenedor(tipo: string, numero: number): string {
  return `${TIPO_A_NOMBRE[tipo] ?? 'Tote'} ${numero}`;
}

/** El QR de una línea de producción de la planta: LN5. */
export function codigoLinea(numero: number): string {
  return `LN${numero}`;
}

/** El QR de un nivel de rack: NVA03. */
export function codigoNivel(rack: string, numero: number): string {
  return `NV${rack}${String(numero).padStart(2, '0')}`;
}
