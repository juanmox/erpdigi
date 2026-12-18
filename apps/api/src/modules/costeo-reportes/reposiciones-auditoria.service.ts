import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { rangoDeDiasGT } from '../../common/dia-guatemala';
import {
  type Celda,
  type Col,
  FMT_FECHA_HORA,
  FMT_YD,
  hoja,
  instante,
  r4,
} from '../../common/excel-hojas';
import { resumirPrendas, etiquetaItem } from '../../common/prendas-texto';
import { PrismaService } from '../../prisma/prisma.service';
import { ESTADOS_AUTORIZADOS, NOMBRE_PASO } from '../costeo-reposiciones/flujo';
import type { ExportarReposicionesDto } from './dto/exportar-reposiciones.dto';
import {
  condicionImpresora,
  resumirMateriales,
} from './costeo-reportes.service';

/** Tope defensivo: el Excel se arma en memoria. Hoy el historial completo son ~9 mil. */
const TOPE_REPOSICIONES = 50_000;

const ETIQUETA_ESTADO: Record<string, string> = {
  EN_VALIDACION: 'En validación',
  DEVUELTA: 'Devuelta',
  POR_IMPRIMIR: 'Por imprimir',
  POR_DESPACHAR: 'En bodega',
  POR_RECOGER: 'Por recoger',
  DESPACHADA: 'Entregada',
  HISTORICA: 'Histórica',
};

/** Valores distintos en el orden en que aparecen, para una sola celda. */
const unicos = (valores: (string | null | undefined)[]) =>
  [...new Set(valores.filter((v): v is string => !!v))].join(' | ');

/**
 * Reporte de reposiciones para AUDITORÍA: el «Detalle de reposiciones» del reporte de
 * costeo (una fila por reposición) con su subcliente, planta, estado y quién la registró,
 * y filtros propios. Lo piden quienes auditan y no tienen el reporte de costeo completo
 * (que además trae consumo de impresión, resumen por OP y dinero de materiales).
 *
 * ⚠️ El SUBCLIENTE sale de las prendas repuestas (cada prenda es de un producto y es el
 * producto el que lo trae); una reposición sin prendas (las migradas del legacy) o de un
 * cliente directo lo lleva vacío. El filtro por subcliente deja solo las que tienen
 * alguna prenda de él.
 */
@Injectable()
export class ReposicionesAuditoriaService {
  constructor(private readonly prisma: PrismaService) {}

  /** Opciones de los filtros: salen de acá y no de otros módulos (otros permisos). */
  async opciones(idEmpresa: number) {
    const [clientes, subclientes, areas, departamentos, defectos, impresoras] =
      await Promise.all([
        this.prisma.cliente.findMany({
          orderBy: { nombre: 'asc' },
          select: { idCliente: true, nombre: true, activo: true },
        }),
        this.prisma.subcliente.findMany({
          orderBy: [{ cliente: { nombre: 'asc' } }, { nombre: 'asc' }],
          select: {
            idSubcliente: true,
            nombre: true,
            activo: true,
            cliente: { select: { nombre: true } },
          },
        }),
        this.prisma.areaReposicion.findMany({
          where: { idEmpresa },
          orderBy: { orden: 'asc' },
          select: { idArea: true, codigo: true, nombre: true, activo: true },
        }),
        this.prisma.departamento.findMany({
          orderBy: { nombre: 'asc' },
          select: { idDepartamento: true, nombre: true, activo: true },
        }),
        this.prisma.defecto.findMany({
          orderBy: { nombre: 'asc' },
          select: { idDefecto: true, nombre: true, activo: true },
        }),
        this.prisma.impresora.findMany({
          orderBy: { orden: 'asc' },
          select: { idImpresora: true, codigo: true, activo: true },
        }),
      ]);
    return {
      clientes,
      subclientes: subclientes.map((s) => ({
        idSubcliente: s.idSubcliente,
        nombre: s.nombre,
        cliente: s.cliente.nombre,
        activo: s.activo,
      })),
      areas,
      departamentos,
      defectos,
      impresoras,
    };
  }

  async exportar(
    f: ExportarReposicionesDto,
    ctx: { idEmpresa: number },
  ): Promise<{ buffer: ExcelJS.Buffer; nombre: string }> {
    if (f.desde && f.hasta && f.desde > f.hasta)
      throw new BadRequestException('"Desde" no puede ser posterior a "hasta"');

    const y: Prisma.ReposicionWhereInput[] = [];
    if (f.idImpresora) y.push(condicionImpresora(f.idImpresora));
    if (f.idDepartamento)
      y.push({
        OR: [
          { idDepartamento: f.idDepartamento },
          { defectos: { some: { idDepartamento: f.idDepartamento } } },
        ],
      });
    if (f.idDefecto)
      y.push({
        OR: [
          { idDefecto: f.idDefecto },
          { defectos: { some: { idDefecto: f.idDefecto } } },
        ],
      });
    if (f.idSubcliente)
      y.push({
        prendas: { some: { producto: { idSubcliente: f.idSubcliente } } },
      });
    if (f.tipo === 'MATERIALES') y.push({ reposicionInsumos: { some: {} } });
    if (f.tipo === 'REIMPRESION') y.push({ tipo: 'REIMPRESION' });

    const where: Prisma.ReposicionWhereInput = {
      // La reposición no lleva empresa propia: la hereda de su orden.
      ordenProduccion: {
        idEmpresa: ctx.idEmpresa,
        ...(f.idCliente ? { idCliente: f.idCliente } : {}),
      },
      fecha: rangoDeDiasGT(f.desde, f.hasta),
      ...(f.incluirAnuladas ? {} : { anuladoEn: null }),
      // Por defecto solo las que ya consumieron: lo mismo que cuenta el reporte de costeo.
      ...(f.estado === 'todas' ? {} : { estado: { in: ESTADOS_AUTORIZADOS } }),
      ...(f.idArea ? { idArea: f.idArea } : {}),
      ...(y.length > 0 ? { AND: y } : {}),
    };

    const cuantas = await this.prisma.reposicion.count({ where });
    if (cuantas > TOPE_REPOSICIONES)
      throw new BadRequestException(
        `El informe tendría ${cuantas.toLocaleString('es-GT')} reposiciones y el máximo es ${TOPE_REPOSICIONES.toLocaleString('es-GT')}. Acotá el período o agregá filtros.`,
      );

    const reposiciones = await this.prisma.reposicion.findMany({
      where,
      orderBy: [{ fecha: 'asc' }, { idReposicion: 'asc' }],
      include: {
        ordenProduccion: {
          select: { codigo: true, cliente: { select: { nombre: true } } },
        },
        area: { select: { codigo: true } },
        departamento: { select: { nombre: true } },
        defecto: { select: { nombre: true } },
        impresora: { select: { codigo: true } },
        tipoPapel: { select: { nombre: true } },
        insumoTela: { select: { descripcion: true } },
        defectos: {
          orderBy: { orden: 'asc' },
          select: {
            idMontajeRollo: true,
            defecto: { select: { nombre: true } },
            departamento: { select: { nombre: true } },
            empleado: { select: { nombres: true } },
            impresora: { select: { codigo: true } },
            tipoPapel: { select: { nombre: true } },
            insumoTela: { select: { descripcion: true } },
          },
        },
        reposicionInsumos: {
          orderBy: { idReposicionInsumo: 'asc' },
          include: {
            insumo: {
              select: {
                codigo: true,
                unidad: { select: { nombre: true } },
              },
            },
          },
        },
        prendas: {
          orderBy: { idReposicionPrenda: 'asc' },
          include: {
            lineaProduccion: { select: { codigoLine: true } },
            producto: {
              select: {
                codigo: true,
                subcliente: { select: { nombre: true } },
              },
            },
            talla: { select: { nombre: true } },
            pieza: { select: { nombre: true } },
          },
        },
      },
    });

    // Quién la registró: en lote, no una consulta por fila.
    const idsUsuario = [...new Set(reposiciones.map((r) => r.creadoPor))];
    const usuarios =
      idsUsuario.length > 0
        ? await this.prisma.usuario.findMany({
            where: { idUsuario: { in: idsUsuario } },
            select: { idUsuario: true, nombreCompleto: true },
          })
        : [];
    const nombreDe = new Map(
      usuarios.map((u) => [u.idUsuario, u.nombreCompleto]),
    );

    // Número de rollo (factura-total-secuencia, como `costeo.v_rollo_codigo`), en una consulta.
    const idsMontaje = [
      ...new Set(
        [
          ...reposiciones.map((r) => r.idMontajeRollo),
          ...reposiciones.flatMap((r) =>
            r.defectos.map((d) => d.idMontajeRollo),
          ),
        ].filter((x): x is number => x != null),
      ),
    ];
    const montajes =
      idsMontaje.length > 0
        ? await this.prisma.montajeRollo.findMany({
            where: { idMontajeRollo: { in: idsMontaje } },
            select: {
              idMontajeRollo: true,
              rolloPapel: {
                select: {
                  secuencia: true,
                  facturaPapel: {
                    select: { numeroFactura: true, totalRollos: true },
                  },
                },
              },
            },
          })
        : [];
    const rolloPorMontaje = new Map(
      montajes.map((m) => [
        m.idMontajeRollo,
        `${m.rolloPapel.facturaPapel.numeroFactura}-${m.rolloPapel.facturaPapel.totalRollos}-${m.rolloPapel.secuencia}`,
      ]),
    );
    const rolloDe = (id: number | null) =>
      id == null ? null : (rolloPorMontaje.get(id) ?? null);

    const estadoDe = (r: (typeof reposiciones)[number]) =>
      r.anuladoEn
        ? 'Anulada'
        : r.estado === 'EN_VALIDACION'
          ? `Paso ${r.pasoPendiente}: ${NOMBRE_PASO[r.pasoPendiente ?? 2] ?? ''}`
          : (ETIQUETA_ESTADO[r.estado] ?? r.estado);

    const cols: Col[] = [
      { h: 'Fecha', w: 17, fmt: FMT_FECHA_HORA },
      { h: 'OP', w: 14 },
      { h: 'Cliente', w: 24 },
      { h: 'Subcliente', w: 24 },
      { h: 'No. repo', w: 14 },
      { h: 'Planta', w: 9 },
      { h: 'Tipo', w: 13 },
      { h: 'Estado', w: 22 },
      { h: 'Departamento', w: 22 },
      { h: 'Defecto', w: 28 },
      { h: 'Responsable', w: 20 },
      { h: 'Impresora', w: 14 },
      { h: 'Tipo de papel', w: 20 },
      { h: 'Rollo', w: 18 },
      { h: 'Yardas papel', w: 13, fmt: FMT_YD },
      { h: 'Tela', w: 26 },
      { h: 'Yardas tela', w: 13, fmt: FMT_YD },
      { h: 'Materiales', w: 32 },
      { h: 'Prendas', w: 40 },
      { h: 'Bodega SAC', w: 14 },
      { h: 'Registrada por', w: 22 },
      { h: 'Comentario', w: 40 },
      { h: 'Motivo de anulación', w: 30 },
    ];

    const filas: Celda[][] = reposiciones.map((r) => {
      const subcliente = unicos(
        r.prendas.map((p) => p.producto.subcliente?.nombre),
      );
      return [
        instante(r.fecha),
        r.ordenProduccion.codigo,
        r.ordenProduccion.cliente?.nombre ?? '',
        subcliente,
        r.codigoRepo,
        r.area?.codigo ?? '',
        r.tipo === 'MATERIALES' ? 'Materiales' : 'Reimpresión',
        estadoDe(r),
        // Con varios defectos van todos juntos: la reposición sigue siendo UNA fila.
        unicos(r.defectos.map((d) => d.departamento.nombre)) ||
          r.departamento.nombre,
        r.defectos.map((d) => d.defecto.nombre).join(' | ') || r.defecto.nombre,
        unicos(r.defectos.map((d) => d.empleado?.nombres)),
        unicos(r.defectos.map((d) => d.impresora?.codigo)) ||
          r.impresora?.codigo ||
          '',
        unicos(r.defectos.map((d) => d.tipoPapel?.nombre)) ||
          r.tipoPapel?.nombre ||
          '',
        unicos(r.defectos.map((d) => rolloDe(d.idMontajeRollo))) ||
          rolloDe(r.idMontajeRollo) ||
          '',
        r4(Number(r.yardasPapel)),
        unicos(r.defectos.map((d) => d.insumoTela?.descripcion)) ||
          r.insumoTela?.descripcion ||
          '',
        r4(Number(r.yardasTela)),
        // Los materiales no suman a ningún total de yardas: cada uno trae su unidad.
        resumirMateriales(
          r.reposicionInsumos.map((m) => ({
            codigo: m.insumo.codigo,
            cantidad: Number(m.cantidad),
            unidad: m.insumo.unidad.nombre,
          })),
        ),
        resumirPrendas(
          r.prendas.map((p) => ({
            producto: etiquetaItem(
              p.producto.codigo,
              p.lineaProduccion?.codigoLine,
            ),
            talla: p.talla.nombre,
            pieza: p.pieza.nombre,
            cantidad: p.cantidad,
          })),
        ),
        r.bodegaSac ?? '',
        nombreDe.get(r.creadoPor) ?? '',
        r.comentario ?? '',
        r.motivoAnulacion ?? '',
      ];
    });

    const wb = new ExcelJS.Workbook();
    // Sin fila TOTAL a propósito: se colaría en filtros y tablas dinámicas.
    hoja(wb, 'Detalle reposiciones', cols, filas);

    const hoy = new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Guatemala',
    });
    const nombre =
      f.desde || f.hasta
        ? `reposiciones_${f.desde ?? 'inicio'}_a_${f.hasta ?? hoy}.xlsx`
        : `reposiciones_${hoy}.xlsx`;
    return { buffer: await wb.xlsx.writeBuffer(), nombre };
  }
}
