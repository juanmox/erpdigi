/**
 * Qué se acaba de leer en el MES. El contenido de los QR es solo letras y
 * números (docs/05 §5): un lector en modo teclado con otra distribución puede
 * cambiar los símbolos, así que acá no hay ninguno que interpretar.
 */
export type CodigoMes =
  | { tipo: 'OP'; codigo: string }
  | { tipo: 'BULTO'; idBulto: number }
  | { tipo: 'ESTACION'; codigo: string }
  | { tipo: 'TOTE'; numero: number };

export function parsearCodigoMes(texto: string): CodigoMes | null {
  const t = texto.replace(/\s+/g, '').toUpperCase();
  if (/^\d{2}OP\d{1,6}$/.test(t)) return { tipo: 'OP', codigo: t };
  const bulto = /^BU(\d{1,9})$/.exec(t);
  if (bulto && Number(bulto[1]) > 0)
    return { tipo: 'BULTO', idBulto: Number(bulto[1]) };
  const tote = /^TT(\d{1,9})$/.exec(t);
  if (tote && Number(tote[1]) > 0)
    return { tipo: 'TOTE', numero: Number(tote[1]) };
  const estacion = /^ES([A-Z0-9]{1,10})$/.exec(t);
  if (estacion) return { tipo: 'ESTACION', codigo: estacion[1] };
  return null;
}

/** El contenido del QR de un bulto. */
export function codigoBulto(idBulto: number): string {
  return `BU${idBulto}`;
}
