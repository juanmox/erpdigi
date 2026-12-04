import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { rangoDeDiasGT } from '../../common/dia-guatemala';
import { PrismaService } from '../../prisma/prisma.service';
import { construirExcelConsumos, type FilaConsumo } from './consumos-excel';
import type { ExportarConsumosDto } from './dto/exportar-consumos.dto';

/** Tope de registros por archivo: protege la memoria del servidor. Nunca recorta. */
const TOPE_REGISTROS = 400_000;
/** Registros por tanda de lectura: entre una y otra la API atiende a los demás. */
const TANDA = 2_000;

const ETIQUETA_ORIGEN: Record<string, string> = {
  PRODUCCION: 'Impresión',
  REPOSICION: 'Reposición',
  EN_BLANCO: 'Papel en blanco',
};

const fechaCorta = (dia: string) => {
  const [a, m, d] = dia.split('-');
  return `${d}/${m}/${a}`;
};

/**
 * Reporte «Consumos»: cuántas yardas de papel se gastaron. Va aparte del informe
 * completo (`ConsumoRollosReporteService`) porque lo ven otras personas: acá no se
 * lee ningún costo, así que no hay forma de que uno se cuele en el archivo.
 */
@Injectable()
export class ConsumosReporteService {
  constructor(private readonly prisma: PrismaService) {}

  async opciones() {
    const [tiposPapel, impresoras] = await Promise.all([
      this.prisma.tipoPapel.findMany({
        orderBy: { nombre: 'asc' },
        select: { idTipoPapel: true, codigo: true, nombre: true, activo: true },
      }),
      this.prisma.impresora.findMany({
        orderBy: { orden: 'asc' },
        select: { idImpresora: true, codigo: true, activo: true },
      }),
    ]);
    return { tiposPapel, impresoras };
  }

  async exportar(
    f: ExportarConsumosDto,
    ctx: { idEmpresa: number; idUsuario: number },
  ) {
    if (f.desde && f.hasta && f.desde > f.hasta)
      throw new BadRequestException('"Desde" no puede ser posterior a "hasta"');

    const where: Prisma.ConsumoPapelWhereInput = {
      fecha: rangoDeDiasGT(f.desde, f.hasta),
      idImpresora: f.idImpresora,
      idTipoPapel: f.idTipoPapel,
      origen: f.origen,
      ...(f.incluirAnulados ? {} : { anuladoEn: null }),
    };
    const cuantos = await this.prisma.consumoPapel.count({ where });
    if (cuantos > TOPE_REGISTROS)
      throw new BadRequestException(
        `Hay ${cuantos.toLocaleString('es-GT')} registros con estos filtros, demasiados para un solo archivo. Acotá el rango de fechas.`,
      );

    const [empresas, tiposPapel, impresoras] = await Promise.all([
      this.prisma.empresa.findMany({
        select: { idEmpresa: true, codigo: true, nombreComercial: true },
      }),
      this.prisma.tipoPapel.findMany({
        select: { idTipoPapel: true, nombre: true },
      }),
      this.prisma.impresora.findMany({
        select: { idImpresora: true, codigo: true, orden: true },
      }),
    ]);
    const nombreEmpresa = new Map(
      empresas.map((e) => [e.idEmpresa, e.nombreComercial || e.codigo]),
    );
    const tipoNombre = new Map(
      tiposPapel.map((t) => [t.idTipoPapel, t.nombre]),
    );
    const impresora = new Map(impresoras.map((i) => [i.idImpresora, i]));

    // El detalle va completo, leído por tandas en orden de id.
    const filas: FilaConsumo[] = [];
    const usuarioDe: { creadoPor: number; anuladoPor: number | null }[] = [];
    const montajeDe: (number | null)[] = [];
    let ultimo = 0;
    for (;;) {
      const tanda = await this.prisma.consumoPapel.findMany({
        where: { ...where, idConsumoPapel: { gt: ultimo } },
        orderBy: { idConsumoPapel: 'asc' },
        take: TANDA,
        select: {
          idConsumoPapel: true,
          fecha: true,
          origen: true,
          cantidad: true,
          idMontajeRollo: true,
          idImpresora: true,
          idTipoPapel: true,
          idOrdenProduccion: true,
          consumoYd: true,
          enguiamientoYd: true,
          enBlancoYd: true,
          creadoPor: true,
          anuladoEn: true,
          anuladoPor: true,
          motivoAnulacion: true,
          ordenProduccion: {
            select: {
              codigo: true,
              idEmpresa: true,
              cliente: { select: { nombre: true } },
            },
          },
          lineaProduccion: { select: { codigoLine: true } },
          producto: { select: { codigo: true } },
          talla: { select: { nombre: true } },
          reposicion: { select: { codigoRepo: true } },
        },
      });
      for (const r of tanda) {
        // La planta es compartida: el papel cuenta siempre, pero el detalle de la
        // OP solo se muestra para las de la empresa en la que se genera.
        const esMia = r.ordenProduccion.idEmpresa === ctx.idEmpresa;
        const imp = impresora.get(r.idImpresora);
        filas.push({
          idConsumoPapel: r.idConsumoPapel,
          fecha: r.fecha,
          empresa: nombreEmpresa.get(r.ordenProduccion.idEmpresa) ?? '',
          origen: r.origen,
          idOrdenProduccion: r.idOrdenProduccion,
          op: esMia ? r.ordenProduccion.codigo : null,
          cliente: esMia ? (r.ordenProduccion.cliente?.nombre ?? null) : null,
          item: esMia ? (r.lineaProduccion?.codigoLine ?? null) : null,
          producto: esMia ? (r.producto?.codigo ?? null) : null,
          talla: esMia ? (r.talla?.nombre ?? null) : null,
          cantidad: esMia ? r.cantidad : null,
          reposicion: esMia ? (r.reposicion?.codigoRepo ?? null) : null,
          impresora: imp?.codigo ?? `impresora ${r.idImpresora}`,
          ordenImpresora: imp?.orden ?? Number.MAX_SAFE_INTEGER,
          rollo: null,
          tipoPapel: tipoNombre.get(r.idTipoPapel) ?? `tipo ${r.idTipoPapel}`,
          consumoYd: Number(r.consumoYd),
          enguiamientoYd: Number(r.enguiamientoYd),
          enBlancoYd: Number(r.enBlancoYd),
          enviadoPor: '',
          anulado: r.anuladoEn != null,
          anuladoEn: r.anuladoEn,
          anuladoPor: null,
          motivoAnulacion: r.motivoAnulacion,
        });
        usuarioDe.push({ creadoPor: r.creadoPor, anuladoPor: r.anuladoPor });
        montajeDe.push(r.idMontajeRollo);
      }
      if (tanda.length < TANDA) break;
      ultimo = tanda[tanda.length - 1].idConsumoPapel;
    }

    // Rollos y usuarios en lote, una sola consulta cada uno.
    const idsMontaje = [
      ...new Set(montajeDe.filter((x): x is number => x != null)),
    ];
    const montajes = idsMontaje.length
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
    // Mismo formato que `costeo.v_rollo_codigo`.
    const codigoRollo = new Map(
      montajes.map((m) => [
        m.idMontajeRollo,
        `${m.rolloPapel.facturaPapel.numeroFactura}-${m.rolloPapel.facturaPapel.totalRollos}-${m.rolloPapel.secuencia}`,
      ]),
    );
    const idsUsuario = new Set<number>([ctx.idUsuario]);
    for (const u of usuarioDe) {
      idsUsuario.add(u.creadoPor);
      if (u.anuladoPor != null) idsUsuario.add(u.anuladoPor);
    }
    const usuarios = await this.prisma.usuario.findMany({
      where: { idUsuario: { in: [...idsUsuario] } },
      select: { idUsuario: true, username: true, nombreCompleto: true },
    });
    const nombres = new Map(
      usuarios.map((u) => [u.idUsuario, u.nombreCompleto || u.username]),
    );
    const nombreUsuario = (id: number) => nombres.get(id) ?? `usuario ${id}`;
    filas.forEach((fila, i) => {
      const { creadoPor, anuladoPor } = usuarioDe[i];
      fila.enviadoPor = nombreUsuario(creadoPor);
      fila.anuladoPor = anuladoPor == null ? null : nombreUsuario(anuladoPor);
      const m = montajeDe[i];
      fila.rollo = m == null ? null : (codigoRollo.get(m) ?? null);
    });
    filas.sort(
      (a, b) =>
        a.fecha.getTime() - b.fecha.getTime() ||
        a.idConsumoPapel - b.idConsumoPapel,
    );

    const periodo =
      f.desde && f.hasta
        ? `del ${fechaCorta(f.desde)} al ${fechaCorta(f.hasta)}`
        : f.desde
          ? `desde el ${fechaCorta(f.desde)}`
          : f.hasta
            ? `hasta el ${fechaCorta(f.hasta)}`
            : 'todo lo registrado';
    const filtros: string[] = [];
    if (f.idTipoPapel != null)
      filtros.push(
        `tipo de papel: ${tipoNombre.get(f.idTipoPapel) ?? f.idTipoPapel}`,
      );
    if (f.idImpresora != null)
      filtros.push(
        `impresora: ${impresora.get(f.idImpresora)?.codigo ?? f.idImpresora}`,
      );
    if (f.origen) filtros.push(`tipo de consumo: ${ETIQUETA_ORIGEN[f.origen]}`);
    if (f.incluirAnulados) filtros.push('detalle con anulados (no suman)');

    const ahora = new Date();
    const buffer = await construirExcelConsumos({
      generadoPor: nombreUsuario(ctx.idUsuario),
      generadoEn: ahora,
      periodo,
      filtros,
      incluirAnulados: f.incluirAnulados === true,
      filas,
    });
    const hoy = ahora.toLocaleDateString('en-CA', {
      timeZone: 'America/Guatemala',
    });
    const nombre =
      f.desde || f.hasta
        ? `consumos_${f.desde ?? 'inicio'}_a_${f.hasta ?? hoy}.xlsx`
        : `consumos_${hoy}.xlsx`;
    return { buffer, nombre };
  }
}
