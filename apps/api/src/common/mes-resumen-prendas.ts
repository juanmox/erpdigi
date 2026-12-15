/**
 * Prendas que hay en una estación, por estilo, deporte y talla: sirve para decidir
 * en qué línea de producción se confecciona cada cosa.
 *
 * Las cantidades parciales del MES son del ÍTEM y no por talla: si de un ítem hay
 * en la estación solo una parte, no se sabe qué tallas son y van como "sin
 * desglose". Así el total siempre es lo que de verdad hay.
 */
import { TALLA_YARDAS } from './enguiamiento';

export const SIN_ESTILO = 'Sin estilo';
export const SIN_DEPORTE = 'Sin deporte';

export interface ItemEnEstacion {
  /** Identifica la OP (incluye la empresa en la vista consolidada). */
  claveOrden: string;
  codigoOrden: string;
  estilo: string | null;
  deporte: string | null;
  tallas: { talla: string; orden: number; cantidad: number }[];
  /** Cuánto del ítem está en la estación (suma de sus bultos ahí). */
  enEstacion: number;
}

export interface TallaCantidad {
  talla: string;
  cantidad: number;
}

export interface Grupo {
  total: number;
  porTalla: TallaCantidad[];
  sinDesglose: number;
}

export interface ResumenPrendas {
  ordenes: number;
  piezas: number;
  /** Servicios de sublimación: no son prendas. */
  yardas: number;
  /** Las tallas que aparecen, en el orden del catálogo. */
  tallas: string[];
  estilos: (Grupo & {
    estilo: string;
    deportes: (Grupo & {
      deporte: string;
      ordenes: { codigo: string; piezas: number }[];
    })[];
  })[];
}

interface Acumulado {
  total: number;
  sinDesglose: number;
  tallas: Map<string, { orden: number; cantidad: number }>;
}

const acumulado = (): Acumulado => ({
  total: 0,
  sinDesglose: 0,
  tallas: new Map(),
});

function cerrar(a: Acumulado): Grupo {
  return {
    total: a.total,
    sinDesglose: a.sinDesglose,
    porTalla: [...a.tallas.entries()]
      .sort(([x, i], [y, j]) => i.orden - j.orden || x.localeCompare(y))
      .map(([talla, v]) => ({ talla, cantidad: v.cantidad })),
  };
}

/** Por nombre, con lo que no tiene dato al final. */
const porNombre = (sinDato: string) => (a: string, b: string) =>
  a === sinDato ? 1 : b === sinDato ? -1 : a.localeCompare(b, 'es');

export function resumirPrendas(items: ItemEnEstacion[]): ResumenPrendas {
  type Deporte = Acumulado & {
    ordenes: Map<string, { codigo: string; piezas: number }>;
  };
  const estilos = new Map<
    string,
    Acumulado & { deportes: Map<string, Deporte> }
  >();
  const ordenes = new Set<string>();
  const todo = acumulado();
  let piezas = 0;
  let yardas = 0;

  for (const item of items) {
    if (item.enEstacion <= 0) continue;
    ordenes.add(item.claveOrden);
    const prendas = item.tallas.filter((t) => t.talla !== TALLA_YARDAS);
    if (prendas.length === 0 && item.tallas.length > 0) {
      yardas += item.enEstacion;
      continue;
    }
    const completo =
      prendas.reduce((s, t) => s + t.cantidad, 0) === item.enEstacion;

    const nombreEstilo = item.estilo?.trim() || SIN_ESTILO;
    let estilo = estilos.get(nombreEstilo);
    if (!estilo) {
      estilo = { ...acumulado(), deportes: new Map() };
      estilos.set(nombreEstilo, estilo);
    }
    const nombreDeporte = item.deporte?.trim() || SIN_DEPORTE;
    let deporte = estilo.deportes.get(nombreDeporte);
    if (!deporte) {
      deporte = { ...acumulado(), ordenes: new Map() };
      estilo.deportes.set(nombreDeporte, deporte);
    }

    piezas += item.enEstacion;
    for (const a of [estilo, deporte]) {
      a.total += item.enEstacion;
      if (!completo) {
        a.sinDesglose += item.enEstacion;
        continue;
      }
      for (const t of prendas) {
        if (t.cantidad === 0) continue;
        const v = a.tallas.get(t.talla) ?? { orden: t.orden, cantidad: 0 };
        v.cantidad += t.cantidad;
        a.tallas.set(t.talla, v);
        todo.tallas.set(t.talla, v);
      }
    }
    const op = deporte.ordenes.get(item.claveOrden) ?? {
      codigo: item.codigoOrden,
      piezas: 0,
    };
    op.piezas += item.enEstacion;
    deporte.ordenes.set(item.claveOrden, op);
  }

  return {
    ordenes: ordenes.size,
    piezas,
    yardas,
    tallas: cerrar(todo).porTalla.map((t) => t.talla),
    estilos: [...estilos.keys()].sort(porNombre(SIN_ESTILO)).map((nombre) => {
      const e = estilos.get(nombre)!;
      return {
        estilo: nombre,
        ...cerrar(e),
        deportes: [...e.deportes.keys()]
          .sort(porNombre(SIN_DEPORTE))
          .map((d) => {
            const x = e.deportes.get(d)!;
            return {
              deporte: d,
              ...cerrar(x),
              ordenes: [...x.ordenes.values()].sort((a, b) =>
                a.codigo.localeCompare(b.codigo),
              ),
            };
          }),
      };
    }),
  };
}
