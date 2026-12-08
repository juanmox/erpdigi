/**
 * Reglas del consumo de una reposición. Cada DEFECTO lleva su impresora, su tela y sus
 * yardas; la cabecera guarda el resumen (suma de yardas y los datos del defecto
 * principal) para que el rollo, los reportes y las vistas sigan leyendo de ahí.
 */

export interface ConsumoDeDefecto {
  idInsumoTela: number | null;
  idImpresora: number | null;
  yardasPapel: number;
  yardasTela: number;
}

export const redondear4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** El defecto "principal" para la cabecera: el primero que gastó papel, o el primero. */
export function defectoPrincipal<T extends { yardasPapel: unknown }>(
  defectos: T[],
): T | undefined {
  return defectos.find((d) => Number(d.yardasPapel) > 0) ?? defectos[0];
}

/** Lo que la cabecera de la reposición guarda a partir de sus defectos. */
export function cabeceraDeConsumo(defectos: ConsumoDeDefecto[]) {
  const principal = defectoPrincipal(defectos);
  return {
    yardasPapel: redondear4(defectos.reduce((a, d) => a + d.yardasPapel, 0)),
    yardasTela: redondear4(defectos.reduce((a, d) => a + d.yardasTela, 0)),
    idInsumoTela: principal?.idInsumoTela ?? null,
    idImpresora: principal?.idImpresora ?? null,
  };
}

/**
 * Una reimpresión tiene su consumo cuando el equipo de impresión lo asignó. Las anteriores
 * a esa captura no llevan la marca, pero su impresora se asignaba con las yardas ya puestas.
 */
export function consumoAsignado(r: {
  consumoAsignadoEn: Date | null;
  idImpresora: number | null;
}) {
  return r.consumoAsignadoEn != null || r.idImpresora != null;
}
