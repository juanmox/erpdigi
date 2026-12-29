/**
 * Reporte de prendas de TODAS las estaciones: por estación, cada ítem con su código de
 * producto, estilo, deporte y tallas. Es el detalle del «Resumen de prendas» de una
 * estación, para todas a la vez.
 *
 * Igual que ese resumen: las cantidades parciales del MES son del ítem y no por talla,
 * así que si en la estación hay solo una parte de un ítem no se sabe qué tallas son y
 * va como «sin desglose». El total siempre es lo que de verdad hay.
 */
import { TALLA_YARDAS } from './enguiamiento';

export interface ItemEnPlanta {
  /** La estación (la madre, si el bulto está en una subestación). */
  idEstacion: number;
  codigoEstacion: string;
  estacion: string;
  ordenEstacion: number;
  /** Donde está de verdad, si es una subestación (Montaje). */
  subestacion: string | null;
  /** Identifica la OP (incluye la empresa en la vista consolidada). */
  claveOrden: string;
  codigoOrden: string;
  idLineaProduccion: number;
  codigoLine: string;
  producto: string;
  descripcion: string;
  estilo: string | null;
  deporte: string | null;
  tallas: { talla: string; orden: number; cantidad: number }[];
  /** Cuánto de este bulto está ahí. */
  enEstacion: number;
}

export interface FilaPrendas {
  codigoOrden: string;
  codigoLine: string;
  producto: string;
  descripcion: string;
  estilo: string;
  deporte: string;
  subestaciones: string[];
  tallas: { talla: string; cantidad: number }[];
  sinDesglose: number;
  cantidad: number;
  unidad: 'pz' | 'yd';
}

export interface FilaProducto {
  producto: string;
  descripcion: string;
  estilo: string;
  deporte: string;
  tallas: { talla: string; cantidad: number }[];
  sinDesglose: number;
  piezas: number;
  ordenes: number;
}

export interface EstacionPrendas {
  idEstacion: number;
  codigo: string;
  nombre: string;
  ordenes: number;
  piezas: number;
  yardas: number;
  items: FilaPrendas[];
  porProducto: FilaProducto[];
}

export interface PrendasPorEstacion {
  ordenes: number;
  piezas: number;
  yardas: number;
  /** Las tallas que aparecen en algún lado, en el orden del catálogo. */
  tallas: string[];
  estaciones: EstacionPrendas[];
}

export const SIN_ESTILO_DETALLE = 'Sin estilo';
export const SIN_DEPORTE_DETALLE = 'Sin deporte';

const alfa = (a: string, b: string) => a.localeCompare(b, 'es');

/**
 * Estilo de prenda y luego deporte, alfabético; «Sin estilo» y «Sin deporte» al final de
 * su grupo para que lo no clasificado no se mezcle con lo demás.
 */
const porEstiloYDeporte = (
  x: { estilo: string; deporte: string },
  y: { estilo: string; deporte: string },
) =>
  Number(x.estilo === SIN_ESTILO_DETALLE) -
    Number(y.estilo === SIN_ESTILO_DETALLE) ||
  alfa(x.estilo, y.estilo) ||
  Number(x.deporte === SIN_DEPORTE_DETALLE) -
    Number(y.deporte === SIN_DEPORTE_DETALLE) ||
  alfa(x.deporte, y.deporte);

export function prendasPorEstacion(items: ItemEnPlanta[]): PrendasPorEstacion {
  const ordenTalla = new Map<string, number>();
  const todasOrdenes = new Set<string>();
  let piezasTotal = 0;
  let yardasTotal = 0;

  interface ItemAcum {
    base: ItemEnPlanta;
    enEstacion: number;
    subestaciones: Set<string>;
  }
  interface EstAcum {
    base: ItemEnPlanta;
    items: Map<number, ItemAcum>;
  }
  const estaciones = new Map<number, EstAcum>();

  // Lo que está en una estación (y sus subestaciones) se junta por ítem.
  for (const it of items) {
    if (it.enEstacion <= 0) continue;
    let e = estaciones.get(it.idEstacion);
    if (!e) {
      e = { base: it, items: new Map() };
      estaciones.set(it.idEstacion, e);
    }
    const previo = e.items.get(it.idLineaProduccion);
    if (previo) {
      previo.enEstacion += it.enEstacion;
      if (it.subestacion) previo.subestaciones.add(it.subestacion);
    } else {
      e.items.set(it.idLineaProduccion, {
        base: it,
        enEstacion: it.enEstacion,
        subestaciones: new Set(it.subestacion ? [it.subestacion] : []),
      });
    }
  }

  const resultado: EstacionPrendas[] = [];
  const ordenados = [...estaciones.values()].sort(
    (a, b) =>
      a.base.ordenEstacion - b.base.ordenEstacion ||
      a.base.idEstacion - b.base.idEstacion,
  );
  for (const e of ordenados) {
    const ordenes = new Set<string>();
    let piezas = 0;
    let yardas = 0;
    const filas: FilaPrendas[] = [];
    const productos = new Map<
      string,
      FilaProducto & {
        tallasMap: Map<string, number>;
        ordenesSet: Set<string>;
      }
    >();

    for (const a of e.items.values()) {
      const b = a.base;
      ordenes.add(b.claveOrden);
      todasOrdenes.add(b.claveOrden);
      const prendas = b.tallas.filter((t) => t.talla !== TALLA_YARDAS);
      const esServicio = prendas.length === 0 && b.tallas.length > 0;
      const estilo = b.estilo?.trim() || SIN_ESTILO_DETALLE;
      const deporte = b.deporte?.trim() || SIN_DEPORTE_DETALLE;
      const subestaciones = [...a.subestaciones].sort(alfa);

      if (esServicio) {
        yardas += a.enEstacion;
        yardasTotal += a.enEstacion;
        filas.push({
          codigoOrden: b.codigoOrden,
          codigoLine: b.codigoLine,
          producto: b.producto,
          descripcion: b.descripcion,
          estilo,
          deporte,
          subestaciones,
          tallas: [],
          sinDesglose: 0,
          cantidad: a.enEstacion,
          unidad: 'yd',
        });
        continue;
      }

      const completo =
        prendas.reduce((s, t) => s + t.cantidad, 0) === a.enEstacion;
      const tallas = completo
        ? prendas
            .filter((t) => t.cantidad > 0)
            .sort((x, y) => x.orden - y.orden || alfa(x.talla, y.talla))
            .map((t) => ({ talla: t.talla, cantidad: t.cantidad }))
        : [];
      for (const t of prendas) ordenTalla.set(t.talla, t.orden);
      piezas += a.enEstacion;
      piezasTotal += a.enEstacion;
      filas.push({
        codigoOrden: b.codigoOrden,
        codigoLine: b.codigoLine,
        producto: b.producto,
        descripcion: b.descripcion,
        estilo,
        deporte,
        subestaciones,
        tallas,
        sinDesglose: completo ? 0 : a.enEstacion,
        cantidad: a.enEstacion,
        unidad: 'pz',
      });

      const p = productos.get(b.producto) ?? {
        producto: b.producto,
        descripcion: b.descripcion,
        estilo,
        deporte,
        tallas: [],
        sinDesglose: 0,
        piezas: 0,
        ordenes: 0,
        tallasMap: new Map<string, number>(),
        ordenesSet: new Set<string>(),
      };
      p.piezas += a.enEstacion;
      p.ordenesSet.add(b.claveOrden);
      if (completo)
        for (const t of tallas)
          p.tallasMap.set(
            t.talla,
            (p.tallasMap.get(t.talla) ?? 0) + t.cantidad,
          );
      else p.sinDesglose += a.enEstacion;
      productos.set(b.producto, p);
    }

    // Estación (ya viene ordenada), luego estilo, deporte, producto y por último OP e ítem.
    filas.sort(
      (x, y) =>
        porEstiloYDeporte(x, y) ||
        alfa(x.producto, y.producto) ||
        alfa(x.codigoOrden, y.codigoOrden) ||
        alfa(x.codigoLine, y.codigoLine),
    );
    const porProducto: FilaProducto[] = [...productos.values()]
      .map((p) => ({
        producto: p.producto,
        descripcion: p.descripcion,
        estilo: p.estilo,
        deporte: p.deporte,
        tallas: [...p.tallasMap]
          .sort(
            ([x], [y]) =>
              (ordenTalla.get(x) ?? 0) - (ordenTalla.get(y) ?? 0) || alfa(x, y),
          )
          .map(([talla, cantidad]) => ({ talla, cantidad })),
        sinDesglose: p.sinDesglose,
        piezas: p.piezas,
        ordenes: p.ordenesSet.size,
      }))
      .sort((x, y) => porEstiloYDeporte(x, y) || alfa(x.producto, y.producto));

    resultado.push({
      idEstacion: e.base.idEstacion,
      codigo: e.base.codigoEstacion,
      nombre: e.base.estacion,
      ordenes: ordenes.size,
      piezas,
      yardas,
      items: filas,
      porProducto,
    });
  }

  return {
    ordenes: todasOrdenes.size,
    piezas: piezasTotal,
    yardas: yardasTotal,
    tallas: [...ordenTalla]
      .sort(([x, i], [y, j]) => i - j || alfa(x, y))
      .map(([talla]) => talla),
    estaciones: resultado,
  };
}
