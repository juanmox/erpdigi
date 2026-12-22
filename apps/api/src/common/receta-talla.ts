import { TALLA_YARDAS } from './enguiamiento';

/**
 * Reglas puras de la receta por talla (docs/06): qué insumo se escala, cómo se
 * sugiere un valor, cómo se reconoce una etiqueta de talla y qué hace falta
 * para liberar una talla. Sin base de datos, para poder probarlas solas.
 */

/** Diferencia contra Consumo Estándar a partir de la cual liberar pide motivo. */
export const DESVIO_MAXIMO_PAPEL = 0.15;

const esYardas = (unidad: string) => unidad.trim().toUpperCase() === 'YARDAS';

/**
 * Solo lo que de verdad crece con la prenda: telas y papel medidos en yardas.
 * Hilos, bolsas o elásticos quedan "igual en todas" salvo que alguien diga lo
 * contrario.
 */
export function escalaPorTalla(categoria: string, unidad: string): boolean {
  const c = categoria.trim().toLowerCase();
  return (c === 'telas' || c.startsWith('papel')) && esYardas(unidad);
}

export function redondearConsumo(valor: number, unidad: string): number {
  if (!esYardas(unidad)) return Math.round(valor);
  const dos = Math.round(valor * 100) / 100;
  // Un consumo muy chico no puede convertirse en 0 por redondear.
  return dos === 0 && valor > 0 ? Math.round(valor * 10000) / 10000 : dos;
}

export type OrigenSugerencia = 'PRODUCTO' | 'GENERAL';

/**
 * Cuánto consume la talla respecto de la base: primero la proporción del propio
 * producto en Consumo Estándar; si no la tiene, la mediana general. Sin ninguna
 * de las dos (S-M, numéricas…) no se sugiere nada: no se inventa.
 */
export function factorDeTalla(
  idTalla: number,
  idTallaBase: number,
  estandar: Map<number, number>,
  general: Map<number, number>,
): { factor: number; origen: OrigenSugerencia } | null {
  const propia = estandar.get(idTalla);
  const propiaBase = estandar.get(idTallaBase);
  if (propia && propiaBase)
    return { factor: propia / propiaBase, origen: 'PRODUCTO' };
  const g = general.get(idTalla);
  const gBase = general.get(idTallaBase);
  if (g && gBase) return { factor: g / gBase, origen: 'GENERAL' };
  return null;
}

/**
 * Reconoce `ETIQUETAS … TALLA "M"` o `… TALLA L`. Devuelve la familia (el texto
 * sin la talla) y la talla, solo si esa talla existe en el catálogo.
 */
export function tallaDeEtiqueta(
  descripcion: string,
  tallas: ReadonlySet<string>,
): { familia: string; talla: string } | null {
  const m = /^(.*?)\s*\bTALLAS?\s+["“]?\s*([0-9A-Z+\-/]+)\s*["”]?\s*$/i.exec(
    descripcion,
  );
  if (!m) return null;
  const talla = m[2].toUpperCase();
  if (!tallas.has(talla)) return null;
  return { familia: m[1].trim().toUpperCase(), talla };
}

export interface DatosLiberacion {
  talla: string;
  enCorrido: boolean;
  esBase: boolean;
  /** Valores todavía en "sugerido" en esta talla. */
  sugeridos: number;
  /** Líneas que varían por talla y no tienen valor en esta. */
  sinValor: number;
  /** Líneas de papel de rollo en la receta. */
  lineasPapel: number;
  /** De esas, cuántas no están en yardas. */
  papelSinYardas: number;
  /** De esas, cuántas usan el mismo valor que la talla base. */
  papelSinVariar: number;
  /** Yardas de papel de rollo por pieza en esta talla. */
  ydPapel: number;
  /** Consumo Estándar vigente de esta talla, si existe. */
  ydEstandar: number | null;
}

export function desvioPapel(
  receta: number,
  estandar: number | null,
): number | null {
  return estandar ? (receta - estandar) / estandar : null;
}

/**
 * `bloqueos` impiden liberar. `advertencias` se pueden liberar, pero solo
 * escribiendo un motivo que queda guardado.
 */
export function evaluarLiberacion(d: DatosLiberacion): {
  bloqueos: string[];
  advertencias: string[];
} {
  const bloqueos: string[] = [];
  const advertencias: string[] = [];

  if (d.talla === TALLA_YARDAS)
    bloqueos.push(
      'Los servicios por yardas siempre salen de Consumo Estándar; esta talla no se libera.',
    );
  if (!d.enCorrido)
    bloqueos.push('La talla no está en el corrido de la receta.');
  if (d.sugeridos > 0)
    bloqueos.push(
      `Quedan ${d.sugeridos} valor(es) sugeridos (en amarillo) sin revisar en esta talla. Revisalos y dalos por revisados.`,
    );
  if (d.sinValor > 0)
    bloqueos.push(
      `Hay ${d.sinValor} insumo(s) que varían por talla y no tienen valor en esta.`,
    );
  if (d.lineasPapel === 0)
    bloqueos.push(
      'La receta no tiene papel de rollo (un insumo ligado a un tipo de papel). Agregalo en la pestaña Receta.',
    );
  if (d.papelSinYardas > 0)
    bloqueos.push('El papel de rollo tiene que estar medido en YARDAS.');
  if (d.lineasPapel > 0 && !(d.ydPapel > 0))
    bloqueos.push('El papel de rollo de esta talla suma 0 yardas.');

  // Sin papel no hay nada que comparar: basta con el bloqueo de arriba.
  if (!(d.ydPapel > 0)) return { bloqueos, advertencias };

  const desvio = desvioPapel(d.ydPapel, d.ydEstandar);
  if (d.ydEstandar === null)
    advertencias.push(
      'No hay Consumo Estándar de esta talla contra qué comparar el papel.',
    );
  else if (desvio !== null && Math.abs(desvio) > DESVIO_MAXIMO_PAPEL)
    advertencias.push(
      `El papel de la receta (${d.ydPapel.toFixed(4)} yd) difiere ${Math.round(
        desvio * 100,
      )} % del Consumo Estándar (${d.ydEstandar.toFixed(4)} yd).`,
    );
  if (!d.esBase && d.papelSinVariar > 0)
    advertencias.push(
      'El papel de esta talla es el mismo que el de la talla base.',
    );

  return { bloqueos, advertencias };
}
