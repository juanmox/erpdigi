import { Prisma, PrismaClient } from '@prisma/client';
import { TALLA_YARDAS } from '../../common/enguiamiento';
import {
  escalaPorTalla,
  factorDeTalla,
  redondearConsumo,
} from '../../common/receta-talla';

/**
 * Carga de la receta por talla. La matriz, el prellenado, la lista de pendientes,
 * el Excel y la liberación leen TODOS de acá: si cada uno hiciera su consulta,
 * terminarían discrepando.
 */
export type Db = PrismaClient | Prisma.TransactionClient;

export interface Talla {
  idTalla: number;
  nombre: string;
  orden: number;
  grupo: string | null;
}

export interface Linea {
  idLinea: number;
  idInsumo: number;
  codigo: string;
  descripcion: string;
  categoria: string;
  unidad: string;
  idArea: number | null;
  area: string | null;
  /** Consumo de la talla base (o de todas, si la línea no varía). */
  consumoBase: number;
  varia: boolean;
  decidida: boolean;
  esPapelRollo: boolean;
  costo: number;
}

export interface Valor {
  consumo: number;
  estado: 'SUGERIDO' | 'VALIDADO';
  origen: string;
}

export interface FilaCorrido {
  idTalla: number;
  liberadaEn: Date | null;
  liberadaPor: number | null;
  motivoLiberacion: string | null;
  ydPapel: number | null;
  reabiertaEn: Date | null;
  motivoReapertura: string | null;
}

export interface Receta {
  idDesarrollo: number;
  codigo: string;
  descripcion: string;
  estado: string;
  activo: boolean;
  idTallaBase: number | null;
  manoObra: number;
  idProducto: number | null;
  producto: string | null;
  lineas: Linea[];
  /** Clave `idLinea|idTalla`. */
  valores: Map<string, Valor>;
  guardado: Map<number, FilaCorrido>;
  /** Consumo Estándar vigente hoy, por talla. */
  estandar: Map<number, number>;
  /** Tallas de la receta: las guardadas o, si nunca se tocó, las propuestas. */
  corrido: number[];
}

export interface Catalogo {
  tallas: Map<number, Talla>;
  factores: Map<number, number>;
}

export const clave = (idLinea: number, idTalla: number) =>
  `${idLinea}|${idTalla}`;

export const esLiberada = (r: Receta, idTalla: number) =>
  r.guardado.get(idTalla)?.liberadaEn != null;

export const liberadas = (r: Receta) =>
  r.corrido.filter((t) => esLiberada(r, t));

/** Valor que rige para una línea en una talla. `falta` = varía y nadie lo llenó. */
export function valorDe(r: Receta, l: Linea, idTalla: number) {
  if (idTalla === r.idTallaBase || !l.varia)
    return { consumo: l.consumoBase, falta: false, valor: null };
  const v = r.valores.get(clave(l.idLinea, idTalla));
  return v
    ? { consumo: v.consumo, falta: false, valor: v }
    : { consumo: l.consumoBase, falta: true, valor: null };
}

export function costoDeTalla(r: Receta, idTalla: number): number {
  return r.lineas.reduce(
    (a, l) => a + valorDe(r, l, idTalla).consumo * l.costo,
    r.manoObra,
  );
}

export function papelDeTalla(r: Receta, idTalla: number): number {
  return +r.lineas
    .filter((l) => l.esPapelRollo)
    .reduce((a, l) => a + valorDe(r, l, idTalla).consumo, 0)
    .toFixed(6);
}

export async function cargarCatalogo(db: Db): Promise<Catalogo> {
  const [tallas, factores] = await Promise.all([
    db.talla.findMany({
      select: { idTalla: true, nombre: true, orden: true, grupo: true },
    }),
    db.tallaFactor.findMany(),
  ]);
  return {
    tallas: new Map(tallas.map((t) => [t.idTalla, t])),
    factores: new Map(factores.map((f) => [f.idTalla, Number(f.factor)])),
  };
}

/** Sin `ids`, todas las recetas que tienen al menos un insumo. */
export async function cargarRecetas(
  db: Db,
  catalogo: Catalogo,
  ids?: number[],
): Promise<Receta[]> {
  const filtro = ids
    ? Prisma.sql`d.id_desarrollo = ANY(${ids})`
    : Prisma.sql`EXISTS (SELECT 1 FROM recetas.desarrollo_insumos x
                         WHERE x.id_desarrollo = d.id_desarrollo)`;
  const cabeceras = await db.$queryRaw<
    {
      id_desarrollo: number;
      codigo: string;
      descripcion: string;
      estado: string;
      activo: boolean;
      id_talla_base: number | null;
      mano_obra: Prisma.Decimal;
      id_producto: number | null;
      producto: string | null;
    }[]
  >`
    SELECT d.id_desarrollo, d.codigo, d.descripcion, d.estado, d.activo,
           d.id_talla_base, d.minutos_mo * d.costo_mo_minuto AS mano_obra,
           p.id_producto, p.codigo AS producto
    FROM recetas.desarrollos d
    LEFT JOIN recetas.productos p ON p.desarrollo = d.codigo
    WHERE ${filtro}
    ORDER BY d.codigo
  `;
  if (cabeceras.length === 0) return [];
  const idsDes = cabeceras.map((c) => c.id_desarrollo);
  const idsPro = cabeceras
    .map((c) => c.id_producto)
    .filter((x): x is number => x != null);

  const [lineas, valores, guardado, estandar, pedidas] = await Promise.all([
    db.$queryRaw<
      {
        id_desarrollo: number;
        id_desarrollo_insumo: number;
        id_insumo: number;
        codigo: string;
        descripcion: string;
        categoria: string;
        unidad: string;
        id_area: number | null;
        area: string | null;
        consumo: Prisma.Decimal;
        varia_por_talla: boolean;
        talla_decidida: boolean;
        es_papel: boolean;
        costo: Prisma.Decimal;
      }[]
    >`
      SELECT di.id_desarrollo, di.id_desarrollo_insumo, di.id_insumo, i.codigo,
             i.descripcion, cat.nombre AS categoria, um.nombre AS unidad,
             di.id_area, ar.nombre AS area, di.consumo, di.varia_por_talla,
             di.talla_decidida, i.costo_promedio AS costo,
             EXISTS (SELECT 1 FROM costeo.tipo_papel tp
                     WHERE tp.id_insumo = di.id_insumo) AS es_papel
      FROM recetas.desarrollo_insumos di
      JOIN recetas.insumos i ON i.id_insumo = di.id_insumo
      JOIN recetas.categorias_insumo cat ON cat.id_categoria = i.id_categoria
      JOIN recetas.unidades_medida um ON um.id_unidad = i.id_unidad
      LEFT JOIN recetas.areas_uso ar ON ar.id_area = di.id_area
      WHERE di.id_desarrollo = ANY(${idsDes})
      ORDER BY cat.orden, i.codigo, di.id_desarrollo_insumo
    `,
    db.desarrolloInsumoTalla.findMany({
      where: { idDesarrollo: { in: idsDes } },
    }),
    db.desarrolloTalla.findMany({ where: { idDesarrollo: { in: idsDes } } }),
    idsPro.length
      ? db.$queryRaw<
          { id_producto: number; id_talla: number; yardas: Prisma.Decimal }[]
        >`
          SELECT id_producto, id_talla, yardas FROM costeo.consumo_estandar
          WHERE id_producto = ANY(${idsPro}) AND vigente_desde <= now()
            AND (vigente_hasta IS NULL OR vigente_hasta > now())
        `
      : Promise.resolve([]),
    idsPro.length
      ? db.$queryRaw<{ id_producto: number; id_talla: number }[]>`
          SELECT DISTINCT lp.id_producto, lpt.id_talla
          FROM costeo.linea_produccion lp
          JOIN costeo.linea_produccion_talla lpt
            ON lpt.id_linea_produccion = lp.id_linea_produccion
          WHERE lp.id_producto = ANY(${idsPro})
        `
      : Promise.resolve([]),
  ]);

  const agrupar = <T>(filas: T[], id: (f: T) => number) => {
    const m = new Map<number, T[]>();
    for (const f of filas) {
      const k = id(f);
      const lista = m.get(k);
      if (lista) lista.push(f);
      else m.set(k, [f]);
    }
    return m;
  };
  const lineasPor = agrupar(lineas, (l) => l.id_desarrollo);
  const valoresPor = agrupar(valores, (v) => v.idDesarrollo);
  const guardadoPor = agrupar(guardado, (g) => g.idDesarrollo);
  const estandarPor = agrupar(estandar, (e) => e.id_producto);
  const pedidasPor = agrupar(pedidas, (e) => e.id_producto);
  const esYardas = (idTalla: number) =>
    catalogo.tallas.get(idTalla)?.nombre === TALLA_YARDAS;
  const orden = (a: number, b: number) =>
    (catalogo.tallas.get(a)?.orden ?? 0) - (catalogo.tallas.get(b)?.orden ?? 0);

  return cabeceras.map((c) => {
    const std = new Map(
      (c.id_producto ? (estandarPor.get(c.id_producto) ?? []) : []).map((e) => [
        e.id_talla,
        Number(e.yardas),
      ]),
    );
    const filas = new Map<number, FilaCorrido>(
      (guardadoPor.get(c.id_desarrollo) ?? []).map((g) => [
        g.idTalla,
        {
          idTalla: g.idTalla,
          liberadaEn: g.liberadaEn,
          liberadaPor: g.liberadaPor,
          motivoLiberacion: g.motivoLiberacion,
          ydPapel: g.ydPapel === null ? null : Number(g.ydPapel),
          reabiertaEn: g.reabiertaEn,
          motivoReapertura: g.motivoReapertura,
        },
      ]),
    );
    const base = new Set<number>(
      filas.size
        ? filas.keys()
        : [
            ...std.keys(),
            ...(c.id_producto
              ? (pedidasPor.get(c.id_producto) ?? []).map((p) => p.id_talla)
              : []),
          ],
    );
    if (c.id_talla_base) base.add(c.id_talla_base);
    return {
      idDesarrollo: c.id_desarrollo,
      codigo: c.codigo,
      descripcion: c.descripcion,
      estado: c.estado,
      activo: c.activo,
      idTallaBase: c.id_talla_base,
      manoObra: Number(c.mano_obra),
      idProducto: c.id_producto,
      producto: c.producto,
      lineas: (lineasPor.get(c.id_desarrollo) ?? []).map((l) => ({
        idLinea: l.id_desarrollo_insumo,
        idInsumo: l.id_insumo,
        codigo: l.codigo,
        descripcion: l.descripcion,
        categoria: l.categoria,
        unidad: l.unidad,
        idArea: l.id_area,
        area: l.area,
        consumoBase: Number(l.consumo),
        varia: l.varia_por_talla,
        decidida: l.talla_decidida,
        esPapelRollo: l.es_papel,
        costo: Number(l.costo),
      })),
      valores: new Map(
        (valoresPor.get(c.id_desarrollo) ?? []).map((v) => [
          clave(v.idDesarrolloInsumo, v.idTalla),
          {
            consumo: Number(v.consumo),
            estado: v.estado as Valor['estado'],
            origen: v.origen,
          },
        ]),
      ),
      guardado: filas,
      estandar: std,
      corrido: [...base].filter((t) => !esYardas(t)).sort(orden),
    };
  });
}

export interface ValorNuevo {
  idDesarrolloInsumo: number;
  idDesarrollo: number;
  idTalla: number;
  consumo: number;
  estado: 'SUGERIDO' | 'VALIDADO';
  origen: string;
  actualizadoPor: number;
}

/**
 * Valores que habría que crear para que una línea pase a variar por talla, sin
 * pisar nada. Las tallas ya liberadas reciben el valor base como validado, para
 * que su columna quede exactamente igual que antes.
 */
export function sugeridosDeLinea(
  r: Receta,
  l: Linea,
  catalogo: Catalogo,
  idUsuario: number,
): { nuevos: ValorNuevo[]; sugeridos: number; sinReferencia: number } {
  const nuevos: ValorNuevo[] = [];
  let sugeridos = 0;
  let sinReferencia = 0;
  if (r.idTallaBase === null) return { nuevos, sugeridos, sinReferencia };
  for (const idTalla of r.corrido) {
    if (idTalla === r.idTallaBase) continue;
    if (r.valores.has(clave(l.idLinea, idTalla))) continue;
    const comun = {
      idDesarrolloInsumo: l.idLinea,
      idDesarrollo: r.idDesarrollo,
      idTalla,
      actualizadoPor: idUsuario,
    };
    if (esLiberada(r, idTalla)) {
      if (!l.varia)
        nuevos.push({
          ...comun,
          consumo: l.consumoBase,
          estado: 'VALIDADO',
          origen: 'MANUAL',
        });
      continue;
    }
    const f = factorDeTalla(
      idTalla,
      r.idTallaBase,
      r.estandar,
      catalogo.factores,
    );
    if (!f) {
      sinReferencia++;
      continue;
    }
    sugeridos++;
    nuevos.push({
      ...comun,
      consumo: redondearConsumo(l.consumoBase * f.factor, l.unidad),
      estado: 'SUGERIDO',
      origen: f.origen,
    });
  }
  return { nuevos, sugeridos, sinReferencia };
}

/** ¿El prellenado en lote puede tocar esta línea? */
export function prellenable(r: Receta, l: Linea): boolean {
  return (
    escalaPorTalla(l.categoria, l.unidad) &&
    (l.varia || !l.decidida) &&
    l.consumoBase > 0 &&
    !(l.esPapelRollo && liberadas(r).length > 0)
  );
}

export async function asegurarCorrido(db: Db, r: Receta) {
  await db.desarrolloTalla.createMany({
    data: r.corrido.map((idTalla) => ({
      idDesarrollo: r.idDesarrollo,
      idTalla,
    })),
    skipDuplicates: true,
  });
}
