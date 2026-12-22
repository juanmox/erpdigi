import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import {
  FMT_ENTERO,
  FMT_PCT,
  FMT_YD,
  hoja,
  r4,
} from '../../common/excel-hojas';
import { desvioPapel } from '../../common/receta-talla';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  cargarCatalogo,
  cargarRecetas,
  clave,
  esLiberada,
  papelDeTalla,
} from '../recetas-desarrollos/receta-talla.datos';

export interface FilaComparacion {
  producto: string;
  desarrollo: string;
  talla: string;
  liberada: boolean;
  porRevisar: number;
  ydReceta: number;
  ydEstandar: number | null;
  desvio: number | null;
  piezas: number;
  /** (receta − estándar) × piezas: lo que habría cambiado el descuento. */
  ydCambio: number | null;
}

const DIAS = 90;

/** Interruptor "papel desde la receta" y el informe para decidir prenderlo. */
@Injectable()
export class FuentePapelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /**
   * Receta contra Consumo Estándar, talla por talla, con las piezas que de
   * verdad se enviaron en los últimos 90 días en esta empresa. Solo lee.
   */
  async comparacion(idEmpresa: number) {
    const catalogo = await cargarCatalogo(this.prisma);
    const recetas = (await cargarRecetas(this.prisma, catalogo)).filter(
      (r) => r.idProducto && r.lineas.some((l) => l.esPapelRollo),
    );
    const enviadas = await this.prisma.$queryRaw<
      { id_producto: number; id_talla: number; piezas: bigint }[]
    >(Prisma.sql`
      SELECT c.id_producto, c.id_talla, sum(c.cantidad)::bigint AS piezas
      FROM costeo.consumo_papel c
      JOIN costeo.orden_produccion o USING (id_orden_produccion)
      WHERE o.id_empresa = ${idEmpresa} AND c.origen = 'PRODUCCION'
        AND c.anulado_en IS NULL AND c.fecha >= now() - make_interval(days => ${DIAS})
        AND c.id_producto IS NOT NULL AND c.id_talla IS NOT NULL
      GROUP BY c.id_producto, c.id_talla
    `);
    const piezasPor = new Map(
      enviadas.map((e) => [`${e.id_producto}|${e.id_talla}`, Number(e.piezas)]),
    );

    const filas: FilaComparacion[] = [];
    for (const r of recetas) {
      for (const idTalla of r.corrido) {
        const liberada = esLiberada(r, idTalla);
        const ydReceta = liberada
          ? (r.guardado.get(idTalla)?.ydPapel ?? 0)
          : papelDeTalla(r, idTalla);
        const ydEstandar = r.estandar.get(idTalla) ?? null;
        const piezas = piezasPor.get(`${r.idProducto}|${idTalla}`) ?? 0;
        filas.push({
          producto: r.producto!,
          desarrollo: r.codigo,
          talla: catalogo.tallas.get(idTalla)!.nombre,
          liberada,
          porRevisar: r.lineas.filter(
            (l) =>
              l.esPapelRollo &&
              l.varia &&
              idTalla !== r.idTallaBase &&
              r.valores.get(clave(l.idLinea, idTalla))?.estado !== 'VALIDADO',
          ).length,
          ydReceta: +ydReceta.toFixed(4),
          ydEstandar,
          desvio: desvioPapel(ydReceta, ydEstandar),
          piezas,
          ydCambio:
            ydEstandar === null
              ? null
              : +((ydReceta - ydEstandar) * piezas).toFixed(4),
        });
      }
    }
    filas.sort(
      (a, b) =>
        Number(b.liberada) - Number(a.liberada) ||
        Math.abs(b.ydCambio ?? 0) - Math.abs(a.ydCambio ?? 0) ||
        a.producto.localeCompare(b.producto),
    );

    const liberadas = filas.filter((f) => f.liberada);
    const suma = (l: FilaComparacion[]) =>
      +l.reduce((a, f) => a + (f.ydCambio ?? 0), 0).toFixed(2);
    return {
      dias: DIAS,
      filas,
      resumen: {
        tallasLiberadas: liberadas.length,
        productosLiberados: new Set(liberadas.map((f) => f.producto)).size,
        ydCambioLiberadas: suma(liberadas),
        ydCambioTodas: suma(filas),
        sinEstandar: filas.filter((f) => f.ydEstandar === null).length,
      },
    };
  }

  async excel(idEmpresa: number) {
    const { filas } = await this.comparacion(idEmpresa);
    const wb = new ExcelJS.Workbook();
    hoja(
      wb,
      'Receta vs Estándar',
      [
        { h: 'Producto', w: 22 },
        { h: 'Desarrollo', w: 20 },
        { h: 'Talla', w: 8 },
        { h: 'Liberada', w: 10 },
        { h: 'Sin revisar', w: 11 },
        { h: 'Receta (yd/pieza)', w: 17, fmt: FMT_YD },
        { h: 'Estándar (yd/pieza)', w: 18, fmt: FMT_YD },
        { h: 'Diferencia', w: 11, fmt: FMT_PCT },
        { h: `Piezas ${DIAS} días`, w: 14, fmt: FMT_ENTERO },
        { h: 'Cambio (yd)', w: 13, fmt: FMT_YD },
      ],
      filas.map((f) => [
        f.producto,
        f.desarrollo,
        f.talla,
        f.liberada ? 'SI' : 'NO',
        f.porRevisar,
        r4(f.ydReceta),
        r4(f.ydEstandar),
        r4(f.desvio),
        f.piezas,
        r4(f.ydCambio),
      ]),
    );
    return wb.xlsx.writeBuffer();
  }

  async estado(idEmpresa: number) {
    const empresa = await this.prisma.empresa.findUniqueOrThrow({
      where: { idEmpresa },
      select: { consumoDesdeReceta: true },
    });
    return { activo: empresa.consumoDesdeReceta };
  }

  async cambiar(idEmpresa: number, activo: boolean, idUsuario: number) {
    const antes = await this.estado(idEmpresa);
    if (antes.activo === activo) return antes;
    const { resumen } = await this.comparacion(idEmpresa);
    await this.prisma.empresa.update({
      where: { idEmpresa },
      data: { consumoDesdeReceta: activo },
    });
    await this.auditoria.registrar({
      idUsuario,
      idEmpresa,
      entidad: 'core.empresas',
      idEntidad: String(idEmpresa),
      accion: 'UPDATE',
      datosAnteriores: { consumoDesdeReceta: antes.activo },
      datosNuevos: {
        consumoDesdeReceta: activo,
        tallasLiberadas: resumen.tallasLiberadas,
      },
    });
    return { activo };
  }
}
