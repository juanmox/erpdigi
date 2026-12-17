const REGEX_OF = /^(\d{2})(OF|PE)(\d{1,6})$/i;

export type TipoOf = 'OF' | 'PE';

/**
 * Parsea un código de OF ("26OF000159") o de pedido ("26PE000086") a
 * {tipo, anio, correlativo}, o null si el formato no coincide.
 */
export function parsearCodigoOf(
  texto: string,
): { tipo: TipoOf; anio: number; correlativo: number } | null {
  const m = REGEX_OF.exec(texto.trim());
  if (!m) return null;
  return {
    tipo: m[2].toUpperCase() as TipoOf,
    anio: Number(m[1]),
    correlativo: Number(m[3]),
  };
}
