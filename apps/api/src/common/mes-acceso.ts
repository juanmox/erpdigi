/**
 * Quién puede escanear en qué estación. Regla pura: la decide el servidor y la pantalla
 * solo ofrece lo permitido.
 *
 * - Con el interruptor apagado (la planta arranca así), todos escanean en todas.
 * - Con el permiso `produccion.estacion.todas`, también.
 * - Si no, solo en las estaciones asignadas. Asignar una estación madre incluye sus
 *   subestaciones; asignar una subestación sola no sube a la madre.
 */
export interface AccesoEstaciones {
  /** El interruptor de la planta (`escaneo_por_estacion`). */
  activo: boolean;
  /** Tiene el permiso `produccion.estacion.todas`. */
  todas: boolean;
  asignadas: ReadonlySet<number>;
}

export function estacionPermitida(
  acceso: AccesoEstaciones,
  idEstacion: number,
  idEstacionPadre: number | null,
): boolean {
  if (!acceso.activo || acceso.todas) return true;
  return (
    acceso.asignadas.has(idEstacion) ||
    (idEstacionPadre !== null && acceso.asignadas.has(idEstacionPadre))
  );
}

/** Las estaciones que la persona puede usar; null = todas (sin restricción). */
export function estacionesPermitidas(
  acceso: AccesoEstaciones,
  estaciones: { idEstacion: number; idEstacionPadre: number | null }[],
): number[] | null {
  if (!acceso.activo || acceso.todas) return null;
  return estaciones
    .filter((e) => estacionPermitida(acceso, e.idEstacion, e.idEstacionPadre))
    .map((e) => e.idEstacion);
}
