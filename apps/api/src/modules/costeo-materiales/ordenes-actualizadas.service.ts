import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type ExcelJS from 'exceljs';
import {
  type DespachoOp,
  type ItemReporte,
  nombreArchivo,
} from '../../common/ordenes-actualizadas';
import { PrismaService } from '../../prisma/prisma.service';
import { armarLibro, type AvisosReporte } from './ordenes-actualizadas-excel';

/** yyyy-mm-dd (la columna es `date`: sin zona, sin corrimientos). */
const FECHA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;

export interface PlanificacionResumen {
  codigo: string;
  /** yyyy-mm-dd */
  fechaPlanificadorDesde: string;
  fechaPlanificadorHasta: string;
  ops: number;
  /** OP de la planificación que todavía no están cargadas en Órdenes. */
  opsSinCargar: number;
  items: number;
  /** Ítems de material que todavía no salen de bodega. */
  pendientes: number;
  despachoDesde: string | null;
  despachoHasta: string | null;
}

export interface FiltrosPlanificaciones {
  q?: string;
  desde?: string;
  hasta?: string;
}

/**
 * Reporte «Órdenes actualizadas» de una planificación: el libro que Luis armaba
 * a mano con el reporte WIP del SAC. Sale de lo cargado en Ingresos x
 * Planificador (`costeo.material_op`) y de los ítems de las OP de esa
 * planificación (`costeo.linea_produccion`).
 *
 * Solo lee. La planificación es cualquiera de las cargadas en la empresa.
 */
@Injectable()
export class OrdenesActualizadasService {
  constructor(private readonly prisma: PrismaService) {}

  /** Todas las planificaciones de la empresa, la más reciente primero. */
  async listarPlanificaciones(
    idEmpresa: number,
    f: FiltrosPlanificaciones,
  ): Promise<{ planificaciones: PlanificacionResumen[]; truncado: boolean }> {
    const q = f.q?.trim();
    if (f.desde && !FECHA_VALIDA.test(f.desde))
      throw new BadRequestException('La fecha "desde" no es válida');
    if (f.hasta && !FECHA_VALIDA.test(f.hasta))
      throw new BadRequestException('La fecha "hasta" no es válida');

    const cond: Prisma.Sql[] = [
      Prisma.sql`m.id_empresa = ${idEmpresa}`,
      Prisma.sql`m.anulado_en IS NULL`,
    ];
    if (q) cond.push(Prisma.sql`m.orden_planificacion ILIKE ${`%${q}%`}`);
    if (f.desde)
      cond.push(Prisma.sql`m.fecha_planificador >= ${f.desde}::date`);
    if (f.hasta)
      cond.push(Prisma.sql`m.fecha_planificador <= ${f.hasta}::date`);
    const where = Prisma.join(cond, ' AND ');
    const TOPE = 200;

    // Dos niveles: primero por OP (una OP puede tener varios ítems de material)
    // y después por planificación, para contar OP y no filas.
    const filas = await this.prisma.$queryRaw<
      {
        codigo: string;
        fp_min: string;
        fp_max: string;
        ops: number;
        sin_cargar: number;
        items: number;
        pendientes: number;
        fe_min: string | null;
        fe_max: string | null;
      }[]
    >`
      WITH por_op AS (
        SELECT m.orden_planificacion, m.codigo_op,
               max(m.id_orden_produccion) AS id_op,
               min(m.fecha_planificador) AS fp_min,
               max(m.fecha_planificador) AS fp_max,
               count(*) AS items,
               count(*) FILTER (WHERE m.entregado_en IS NULL) AS pendientes,
               min(m.fecha_entrega) AS fe_min,
               max(m.fecha_entrega) AS fe_max
        FROM costeo.material_op m
        WHERE ${where}
        GROUP BY m.orden_planificacion, m.codigo_op
      )
      SELECT orden_planificacion AS codigo,
             to_char(min(fp_min), 'YYYY-MM-DD') AS fp_min,
             to_char(max(fp_max), 'YYYY-MM-DD') AS fp_max,
             count(*)::int AS ops,
             (count(*) FILTER (WHERE id_op IS NULL))::int AS sin_cargar,
             sum(items)::int AS items,
             sum(pendientes)::int AS pendientes,
             to_char(min(fe_min), 'YYYY-MM-DD') AS fe_min,
             to_char(max(fe_max), 'YYYY-MM-DD') AS fe_max
      FROM por_op
      GROUP BY orden_planificacion
      ORDER BY max(fp_max) DESC, orden_planificacion DESC
      LIMIT ${TOPE + 1}
    `;
    return {
      planificaciones: filas.slice(0, TOPE).map((r) => ({
        codigo: r.codigo,
        fechaPlanificadorDesde: r.fp_min,
        fechaPlanificadorHasta: r.fp_max,
        ops: r.ops,
        opsSinCargar: r.sin_cargar,
        items: r.items,
        pendientes: r.pendientes,
        despachoDesde: r.fe_min,
        despachoHasta: r.fe_max,
      })),
      truncado: filas.length > TOPE,
    };
  }

  /** El libro de UNA planificación. */
  async generar(
    idEmpresa: number,
    planificacionCruda: string,
  ): Promise<{ buffer: ExcelJS.Buffer; nombre: string }> {
    const planificacion = (planificacionCruda ?? '').trim();
    if (!planificacion || planificacion.length > 30)
      throw new BadRequestException('Indicá la planificación (ej. 26P0000298)');

    // Una fila por OP: sus fechas de despacho, salidas y lo pendiente.
    const materiales = await this.prisma.$queryRaw<
      {
        codigo_op: string;
        id_op: number | null;
        planificacion: string;
        fp: string[];
        fechas: string[] | null;
        salidas: string[] | null;
        pendientes: number;
        items: number;
      }[]
    >`
      SELECT m.codigo_op,
             max(m.id_orden_produccion) AS id_op,
             max(m.orden_planificacion) AS planificacion,
             array_agg(DISTINCT to_char(m.fecha_planificador, 'YYYY-MM-DD')) AS fp,
             array_agg(DISTINCT to_char(m.fecha_entrega, 'YYYY-MM-DD'))
               FILTER (WHERE m.fecha_entrega IS NOT NULL) AS fechas,
             array_agg(DISTINCT m.salida_sac)
               FILTER (WHERE m.salida_sac IS NOT NULL) AS salidas,
             (count(*) FILTER (WHERE m.entregado_en IS NULL))::int AS pendientes,
             count(*)::int AS items
      FROM costeo.material_op m
      WHERE m.id_empresa = ${idEmpresa}
        AND m.anulado_en IS NULL
        AND upper(m.orden_planificacion) = upper(${planificacion})
      GROUP BY m.codigo_op
      ORDER BY m.codigo_op
    `;
    if (materiales.length === 0)
      throw new NotFoundException(
        `No hay materiales cargados de la planificación ${planificacion} en esta empresa`,
      );

    const codigoPlanificacion = materiales[0].planificacion;
    const fechasPlanificador = [
      ...new Set(materiales.flatMap((m) => m.fp)),
    ].sort();
    const despachoPorOp = new Map<string, DespachoOp>(
      materiales.map((m) => [
        m.codigo_op,
        {
          fechas: (m.fechas ?? []).sort(),
          pendientes: m.pendientes,
          items: m.items,
          salidas: (m.salidas ?? []).sort(),
        },
      ]),
    );
    const sinCargar = materiales
      .filter((m) => m.id_op == null)
      .map((m) => m.codigo_op);
    const idsOp = materiales
      .map((m) => m.id_op)
      .filter((x): x is number => x != null);

    const lineas = idsOp.length
      ? await this.prisma.lineaProduccion.findMany({
          where: { idEmpresa, idOrdenProduccion: { in: idsOp } },
          select: {
            idLineaProduccion: true,
            codigoLine: true,
            descripcion: true,
            ordenProduccion: {
              select: {
                idOrdenProduccion: true,
                codigo: true,
                cliente: { select: { nombre: true } },
              },
            },
            producto: {
              select: {
                codigo: true,
                descripcion: true,
                deporte: true,
                estilo: { select: { nombre: true } },
                seccionReparto: { select: { nombre: true } },
              },
            },
            tallas: {
              select: {
                cantidad: true,
                talla: { select: { nombre: true, orden: true } },
              },
            },
          },
        })
      : [];

    // OP y luego Item: el correlativo del Item (`…-10`) se ordena como número.
    lineas.sort(
      (a, b) =>
        (a.ordenProduccion.codigo ?? '').localeCompare(
          b.ordenProduccion.codigo ?? '',
        ) ||
        a.codigoLine.localeCompare(b.codigoLine, 'es', { numeric: true }) ||
        a.idLineaProduccion - b.idLineaProduccion,
    );

    const items: ItemReporte[] = lineas.map((l) => ({
      op: l.ordenProduccion.codigo ?? '',
      cliente: l.ordenProduccion.cliente?.nombre ?? null,
      item: l.producto.codigo,
      // La del SAC (con diseño y color) si el ítem la trae; si no, la del producto.
      descripcion: l.descripcion?.trim() || l.producto.descripcion,
      deporte: l.producto.deporte,
      estilo: l.producto.estilo?.nombre ?? null,
      seccion: l.producto.seccionReparto?.nombre ?? null,
      tallas: l.tallas.map((t) => ({
        talla: t.talla.nombre,
        orden: t.talla.orden,
        cantidad: t.cantidad,
      })),
    }));

    const opsConItems = new Set(lineas.map((l) => l.ordenProduccion.codigo));
    const opsSinItems = materiales
      .filter((m) => m.id_op != null && !opsConItems.has(m.codigo_op))
      .map((m) => m.codigo_op);

    const sinSeccion = new Map<
      string,
      { codigo: string; estilo: string | null; items: number }
    >();
    for (const it of items) {
      if (it.seccion) continue;
      const x = sinSeccion.get(it.item) ?? {
        codigo: it.item,
        estilo: it.estilo,
        items: 0,
      };
      x.items++;
      sinSeccion.set(it.item, x);
    }
    const avisos: AvisosReporte = {
      opsSinCargar: sinCargar,
      opsSinItems,
      productosSinSeccion: [...sinSeccion.values()].sort((a, b) =>
        a.codigo.localeCompare(b.codigo),
      ),
    };

    const wb = armarLibro({
      planificacion: codigoPlanificacion,
      fechasPlanificador,
      items,
      despachoPorOp,
      avisos,
    });
    return {
      buffer: await wb.xlsx.writeBuffer(),
      nombre: nombreArchivo(codigoPlanificacion),
    };
  }
}
