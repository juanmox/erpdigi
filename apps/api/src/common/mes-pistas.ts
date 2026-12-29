/**
 * Un ítem importado entra a la vez a Diseño y a Corte (el arte y la tela). Cada
 * estación le da salida por su lado, así que sus bultos van en dos "pistas":
 *  - PRINCIPAL: la ruta del ítem de siempre (arranca en Diseño, sin las estaciones
 *    paralelas).
 *  - CORTE: la tela. Solo conoce a su estación y suma por separado la cantidad del ítem.
 * Lo anterior a este cambio (y las rutas que no pasan por Corte) sigue siendo una
 * sola pista, la principal.
 */

import type { RutaMes } from './mes-secuencia';

export type Pista = 'PRINCIPAL' | 'CORTE';

export const PISTAS: Pista[] = ['PRINCIPAL', 'CORTE'];

/** Lo que la lectura de una OP dice cuando alguien carga un ítem de la pista de Corte. */
export const MOTIVO_INGRESO_AUTOMATICO =
  'Ingreso automático al importar la orden';

/** Lo que dice la lectura automática que ajusta bultos intactos al cambiar el ítem. */
export const MOTIVO_AJUSTE_AUTOMATICO =
  'La cantidad o la ruta del ítem cambió antes de producir';

export interface EstacionPista {
  idEstacion: number;
  idEstacionPadre: number | null;
  paralela: boolean;
}

/** La estación madre: la propia si no es subestación. */
export function madreDe(
  idEstacion: number,
  estaciones: ReadonlyMap<number, Pick<EstacionPista, 'idEstacionPadre'>>,
): number {
  return estaciones.get(idEstacion)?.idEstacionPadre ?? idEstacion;
}

/** Las estaciones que trabajan en paralelo a la ruta principal (ids). */
export function paralelasDe(
  estaciones: ReadonlyMap<number, Pick<EstacionPista, 'paralela'>>,
): number[] {
  return [...estaciones.entries()]
    .filter(([, e]) => e.paralela)
    .map(([id]) => id);
}

/**
 * En qué pista cae una lectura en esa estación: la de Corte solo si la estación
 * (o su madre) es paralela y el ítem ya lleva bultos de esa pista. Un ítem sin ella
 * (los de antes, o rutas láser) se comporta como siempre.
 */
export function pistaDeEstacion(
  idEstacion: number,
  estaciones: ReadonlyMap<number, EstacionPista>,
  tieneCorte: boolean,
): Pista {
  if (!tieneCorte) return 'PRINCIPAL';
  const madre = estaciones.get(madreDe(idEstacion, estaciones));
  return madre?.paralela ? 'CORTE' : 'PRINCIPAL';
}

/**
 * La ruta que recorre cada pista. La principal pierde las estaciones paralelas
 * (Corte ya corre por su lado, así que saltarla no es saltarse un paso); la de
 * Corte es solo su estación.
 */
export function rutaDePista(
  ruta: RutaMes | null,
  pista: Pista,
  paralelas: number[],
  tieneCorte: boolean,
): RutaMes | null {
  if (pista === 'CORTE')
    return { numero: ruta?.numero ?? 0, pasos: paralelas.slice(0, 1) };
  if (!ruta || !tieneCorte) return ruta;
  return {
    numero: ruta.numero,
    pasos: ruta.pasos.filter((id) => !paralelas.includes(id)),
  };
}

/** ¿El ítem tiene que pasar por Corte? Sin ruta todavía, se asume que sí. */
export function rutaPasaPorCorte(
  ruta: RutaMes | null,
  paralelas: number[],
): boolean {
  if (!ruta) return true;
  return ruta.pasos.some((id) => paralelas.includes(id));
}

/**
 * Aviso (no bloqueo) al entrar la pista principal a una estación posterior a Corte
 * mientras la tela sigue sin salir de Corte. `pasos` es la ruta COMPLETA del ítem.
 */
export function corteSinTerminar(
  idMadreDestino: number,
  pasos: number[] | null,
  paralelas: number[],
  corteTerminado: boolean,
): boolean {
  if (corteTerminado || !pasos) return false;
  const iCorte = pasos.findIndex((id) => paralelas.includes(id));
  const iDestino = pasos.indexOf(idMadreDestino);
  return iCorte !== -1 && iDestino !== -1 && iDestino > iCorte;
}

/**
 * Cómo queda la pista de Corte de un ítem al cambiarle la ruta o la cantidad
 * mientras sus bultos siguen intactos (solo el ingreso automático los tocó).
 */
export type AjusteIngreso =
  | { tipo: 'NADA' }
  | { tipo: 'CANTIDAD'; cantidad: number }
  | { tipo: 'RETIRAR' };

export function ajusteDeIngreso(
  cantidadActual: number,
  cantidadItem: number,
  pasaPorCorte: boolean,
  esCorte: boolean,
): AjusteIngreso {
  if (esCorte && !pasaPorCorte) return { tipo: 'RETIRAR' };
  if (cantidadItem <= 0) return { tipo: 'RETIRAR' };
  if (cantidadActual === cantidadItem) return { tipo: 'NADA' };
  return { tipo: 'CANTIDAD', cantidad: cantidadItem };
}
