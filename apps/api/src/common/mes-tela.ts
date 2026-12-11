/**
 * Tela que lleva un ítem según la receta de su producto: consumo por prenda ×
 * prendas del ítem. Es una ESTIMACIÓN: la receta es de la talla base y no escala
 * por talla.
 */

export interface LineaRecetaTela {
  codigo: string;
  descripcion: string;
  unidad: string;
  /** Consumo por prenda. */
  consumo: number;
}

export interface TelaCantidad {
  codigo: string;
  descripcion: string;
  unidad: string;
  cantidad: number;
}

const redondear = (n: number) => Math.round(n * 10_000) / 10_000;

/** Junta lo del mismo insumo (aparece una vez por área de uso) o de varios ítems. */
export function sumarTelas(telas: TelaCantidad[]): TelaCantidad[] {
  const porCodigo = new Map<string, TelaCantidad>();
  for (const t of telas) {
    const acumulada = porCodigo.get(t.codigo);
    if (acumulada) acumulada.cantidad += t.cantidad;
    else porCodigo.set(t.codigo, { ...t });
  }
  return [...porCodigo.values()]
    .map((t) => ({ ...t, cantidad: redondear(t.cantidad) }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
}

export function telasDeItem(
  receta: LineaRecetaTela[],
  prendas: number,
): TelaCantidad[] {
  return sumarTelas(
    receta
      .filter((r) => r.consumo > 0)
      .map((r) => ({
        codigo: r.codigo,
        descripcion: r.descripcion,
        unidad: r.unidad,
        cantidad: r.consumo * prendas,
      })),
  );
}
