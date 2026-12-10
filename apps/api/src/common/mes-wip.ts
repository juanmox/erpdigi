/**
 * WIP del MES: cuánto lleva un bulto detenido en su estación y si ya es "atraso".
 * El límite es por estación (`horas_atraso`); la pantalla solo pinta lo que decide el servidor.
 * El tiempo es corrido (no descuenta turnos ni fines de semana), igual que el semáforo de Reposiciones.
 */

/** Límite de una estación que no tiene uno propio ni su madre. */
export const HORAS_ATRASO_GENERAL = 24;

/** Desde qué parte del límite se avisa que está por vencer. */
export const FRACCION_POR_VENCER = 0.75;

export type SemaforoWip = 'AL_DIA' | 'POR_VENCER' | 'ATRASADO';

export interface EstacionLimite {
  idEstacion: number;
  idEstacionPadre: number | null;
  horasAtraso: number | null;
}

/** El de la estación, si no el de su madre, si no el general. */
export function limiteEfectivo(
  e: EstacionLimite,
  porId: Map<number, EstacionLimite>,
): number {
  if (e.horasAtraso != null) return e.horasAtraso;
  const madre = e.idEstacionPadre != null ? porId.get(e.idEstacionPadre) : null;
  return madre?.horasAtraso ?? HORAS_ATRASO_GENERAL;
}

export function limitesPorEstacion(
  estaciones: EstacionLimite[],
): Map<number, number> {
  const porId = new Map(estaciones.map((e) => [e.idEstacion, e]));
  return new Map(
    estaciones.map((e) => [e.idEstacion, limiteEfectivo(e, porId)]),
  );
}

export const horasEntre = (desde: Date, ahora: Date): number =>
  Math.max(0, (ahora.getTime() - desde.getTime()) / 3_600_000);

/** Atrasado cuando lleva MÁS horas que el límite. */
export function semaforoWip(horas: number, limite: number): SemaforoWip {
  if (horas > limite) return 'ATRASADO';
  if (horas >= limite * FRACCION_POR_VENCER) return 'POR_VENCER';
  return 'AL_DIA';
}
