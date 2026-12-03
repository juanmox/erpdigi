import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { rangoDeDiasGT } from '../../common/dia-guatemala';
import { PrismaService } from '../../prisma/prisma.service';
import {
  alertasDeMontaje,
  calcularMontaje,
  totalesPorMontaje,
  type ConsumoLiviano,
  type MontajeBase,
} from './consumo-rollos-calculo';
import {
  construirExcelConsumoRollos,
  type FilaDetalle,
  type FilaMontaje,
  type FilaRollo,
  type RegistroResumen,
} from './consumo-rollos-excel';
import type { ExportarConsumoRollosDto } from './dto/exportar-consumo-rollos.dto';

/** Tope de filas de la hoja de detalle: más allá, el archivo deja de abrirse con fluidez. */
const TOPE_DETALLE = 50_000;
/** Tope de registros que se leen para los resúmenes: protege la memoria, no la precisión. */
const TOPE_REGISTROS = 400_000;

const INCLUDE_ROLLO = {
  tipoPapel: true,
  facturaPapel: true,
  ubicacion: true,
} as const;

/** Mismo formato que `costeo.v_rollo_codigo` (es lo que viaja a Sheets como NRollo). */
const codigoRollo = (r: {
  secuencia: number;
  facturaPapel: { numeroFactura: string; totalRollos: number };
}) =>
  `${r.facturaPapel.numeroFactura}-${r.facturaPapel.totalRollos}-${r.secuencia}`;

const num = (d: Prisma.Decimal | null | undefined) =>
  d == null ? null : Number(d);

const fechaCorta = (dia: string) => {
  const [a, m, d] = dia.split('-');
  return `${d}/${m}/${a}`;
};

const ETIQUETA_ORIGEN: Record<string, string> = {
  PRODUCCION: 'Impresión',
  REPOSICION: 'Reposición',
  EN_BLANCO: 'Papel en blanco',
};

export interface ContextoInforme {
  idEmpresa: number;
  idUsuario: number;
  /** `costeo.dashboard.ver_financiero`: sin él el informe no trae dinero. */
  incluyeCostos: boolean;
}

@Injectable()
export class ConsumoRollosReporteService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Opciones de los selectores de filtro. Las devuelve el propio informe y no los
   * catálogos de otros módulos: quien exporta puede no tener `/usuarios` ni
   * `costeo.rollo.ver` (misma lección que el reporte de consumo por OP).
   */
  async opciones() {
    const [tiposPapel, impresoras, montaron, desmontaron] = await Promise.all([
      this.prisma.tipoPapel.findMany({
        orderBy: { nombre: 'asc' },
        select: { idTipoPapel: true, codigo: true, nombre: true, activo: true },
      }),
      this.prisma.impresora.findMany({
        orderBy: { orden: 'asc' },
        select: { idImpresora: true, codigo: true, activo: true },
      }),
      this.prisma.montajeRollo.groupBy({ by: ['creadoPor'] }),
      this.prisma.montajeRollo.groupBy({ by: ['desmontadoPor'] }),
    ]);
    const ids = new Set<number>();
    for (const m of montaron) ids.add(m.creadoPor);
    for (const m of desmontaron)
      if (m.desmontadoPor != null) ids.add(m.desmontadoPor);
    const usuarios = await this.prisma.usuario.findMany({
      where: { idUsuario: { in: [...ids] } },
      select: { idUsuario: true, username: true, nombreCompleto: true },
      orderBy: { nombreCompleto: 'asc' },
    });
    return {
      tiposPapel,
      impresoras,
      usuarios: usuarios.map((u) => ({
        idUsuario: u.idUsuario,
        nombre: u.nombreCompleto || u.username,
      })),
    };
  }

  async exportar(f: ExportarConsumoRollosDto, ctx: ContextoInforme) {
    if (f.desde && f.hasta && f.desde > f.hasta)
      throw new BadRequestException('"Desde" no puede ser posterior a "hasta"');

    const ahora = new Date();
    const rango = rangoDeDiasGT(f.desde, f.hasta);
    const rangoCalc = rango
      ? { desde: rango.gte, hastaExclusivo: rango.lt }
      : undefined;

    // ── 1. Montajes que cumplen los filtros de MONTAJE ──────────────────────
    const estadoMontaje = f.estadoMontaje ?? 'todos';
    const hayFiltroMontaje =
      f.montadoPor != null ||
      f.desmontadoPor != null ||
      estadoMontaje !== 'todos' ||
      f.estadoRollo != null ||
      f.soloCambioTurno === true;

    const whereMontaje: Prisma.MontajeRolloWhereInput = {
      idImpresora: f.idImpresora,
      creadoPor: f.montadoPor,
      desmontadoPor: f.desmontadoPor,
      ...(estadoMontaje === 'abiertos' ? { desmontadoEn: null } : {}),
      ...(estadoMontaje === 'cerrados' ? { desmontadoEn: { not: null } } : {}),
      ...(f.idTipoPapel != null || f.estadoRollo
        ? { rolloPapel: { idTipoPapel: f.idTipoPapel, estado: f.estadoRollo } }
        : {}),
      // Un montaje "está en el rango" si estuvo en la impresora en algún momento
      // de él: empezó antes de que termine y no terminó antes de que empiece.
      ...(rango
        ? {
            AND: [
              ...(rango.lt ? [{ montadoEn: { lt: rango.lt } }] : []),
              ...(rango.gte
                ? [
                    {
                      OR: [
                        { desmontadoEn: null },
                        { desmontadoEn: { gte: rango.gte } },
                      ],
                    },
                  ]
                : []),
            ],
          }
        : {}),
    };

    let montajesDb = await this.prisma.montajeRollo.findMany({
      where: whereMontaje,
      include: {
        impresora: { select: { codigo: true } },
        rolloPapel: { include: INCLUDE_ROLLO },
      },
      orderBy: { montadoEn: 'asc' },
    });
    // Comparar dos columnas entre sí no se expresa en Prisma: en memoria.
    if (f.soloCambioTurno)
      montajesDb = montajesDb.filter(
        (m) => m.desmontadoPor != null && m.desmontadoPor !== m.creadoPor,
      );

    // ── 2. Todo el consumo de los rollos tocados (vida completa) ────────────
    // TODOS los montajes de esos rollos, no solo los que pasaron el filtro: lo
    // que quedaba al montarse depende de todo lo consumido antes.
    const idsRollo = [...new Set(montajesDb.map((m) => m.idRolloPapel))];
    const todosMontajes = idsRollo.length
      ? await this.prisma.montajeRollo.findMany({
          where: { idRolloPapel: { in: idsRollo } },
          select: {
            idMontajeRollo: true,
            idRolloPapel: true,
            montadoEn: true,
            desmontadoEn: true,
            yardasFinales: true,
            creadoPor: true,
            desmontadoPor: true,
            impresora: { select: { codigo: true } },
          },
        })
      : [];
    const baseDe = (m: (typeof todosMontajes)[number]): MontajeBase => ({
      idMontajeRollo: m.idMontajeRollo,
      idRolloPapel: m.idRolloPapel,
      montadoEn: m.montadoEn,
      desmontadoEn: m.desmontadoEn,
      yardasFinales: num(m.yardasFinales),
      creadoPor: m.creadoPor,
      desmontadoPor: m.desmontadoPor,
    });
    const basesPorRollo = new Map<number, MontajeBase[]>();
    for (const m of todosMontajes) {
      const l = basesPorRollo.get(m.idRolloPapel) ?? [];
      l.push(baseDe(m));
      basesPorRollo.set(m.idRolloPapel, l);
    }

    const consumosDeRollos = todosMontajes.length
      ? await this.prisma.consumoPapel.findMany({
          where: {
            idMontajeRollo: { in: todosMontajes.map((m) => m.idMontajeRollo) },
          },
          select: {
            idMontajeRollo: true,
            origen: true,
            consumoYd: true,
            enguiamientoYd: true,
            enBlancoYd: true,
            anuladoEn: true,
            idOrdenProduccion: true,
            fecha: true,
          },
        })
      : [];
    const livianos: ConsumoLiviano[] = consumosDeRollos.map((c) => ({
      idMontajeRollo: c.idMontajeRollo,
      origen: c.origen,
      consumoYd: Number(c.consumoYd),
      enguiamientoYd: Number(c.enguiamientoYd),
      enBlancoYd: Number(c.enBlancoYd),
      anulado: c.anuladoEn != null,
      idOrdenProduccion: c.idOrdenProduccion,
      fecha: c.fecha,
    }));
    const totales = totalesPorMontaje(livianos, rangoCalc);

    // ── 3. Registros de consumo que cumplen los filtros de CONSUMO ──────────
    const whereConsumo: Prisma.ConsumoPapelWhereInput = {
      fecha: rango,
      idImpresora: f.idImpresora,
      idTipoPapel: f.idTipoPapel,
      origen: f.origen,
      ...(hayFiltroMontaje
        ? { idMontajeRollo: { in: montajesDb.map((m) => m.idMontajeRollo) } }
        : {}),
    };
    const totalRegistros = await this.prisma.consumoPapel.count({
      where: whereConsumo,
    });
    if (totalRegistros > TOPE_REGISTROS)
      throw new BadRequestException(
        `Hay ${totalRegistros.toLocaleString('es-GT')} registros con estos filtros, demasiados para un solo informe. Acotá el rango de fechas.`,
      );
    const registrosDb = await this.prisma.consumoPapel.findMany({
      where: whereConsumo,
      select: {
        fecha: true,
        origen: true,
        consumoYd: true,
        enguiamientoYd: true,
        enBlancoYd: true,
        anuladoEn: true,
        idOrdenProduccion: true,
        idTipoPapel: true,
        idImpresora: true,
        creadoPor: true,
        idMontajeRollo: true,
      },
    });

    // ── 4. Detalle (con tope) ───────────────────────────────────────────────
    const whereDetalle: Prisma.ConsumoPapelWhereInput = {
      ...whereConsumo,
      ...(f.incluirAnulados ? {} : { anuladoEn: null }),
    };
    const totalDetalle = f.incluirAnulados
      ? totalRegistros
      : await this.prisma.consumoPapel.count({ where: whereDetalle });
    const detalleDb = await this.prisma.consumoPapel.findMany({
      where: whereDetalle,
      orderBy: [{ fecha: 'asc' }, { idConsumoPapel: 'asc' }],
      take: TOPE_DETALLE,
      select: {
        idConsumoPapel: true,
        fecha: true,
        origen: true,
        cantidad: true,
        idMontajeRollo: true,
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
        impresora: { select: { codigo: true } },
        tipoPapel: { select: { nombre: true } },
      },
    });

    // ── 5. Catálogos auxiliares en lote (nada de una consulta por fila) ─────
    const idsMontajeUsados = new Set<number>();
    for (const r of registrosDb)
      if (r.idMontajeRollo != null) idsMontajeUsados.add(r.idMontajeRollo);
    for (const r of detalleDb)
      if (r.idMontajeRollo != null) idsMontajeUsados.add(r.idMontajeRollo);
    const montajesUsados = idsMontajeUsados.size
      ? await this.prisma.montajeRollo.findMany({
          where: { idMontajeRollo: { in: [...idsMontajeUsados] } },
          select: {
            idMontajeRollo: true,
            rolloPapel: {
              select: {
                secuencia: true,
                costoUnitario: true,
                facturaPapel: {
                  select: { numeroFactura: true, totalRollos: true },
                },
              },
            },
          },
        })
      : [];
    const rolloDeMontaje = new Map(
      montajesUsados.map((m) => [
        m.idMontajeRollo,
        {
          codigo: codigoRollo(m.rolloPapel),
          costoYd: ctx.incluyeCostos ? num(m.rolloPapel.costoUnitario) : null,
        },
      ]),
    );

    const idsUsuario = new Set<number>([ctx.idUsuario]);
    for (const m of montajesDb) {
      idsUsuario.add(m.creadoPor);
      if (m.desmontadoPor != null) idsUsuario.add(m.desmontadoPor);
    }
    for (const r of registrosDb) idsUsuario.add(r.creadoPor);
    for (const r of detalleDb) {
      idsUsuario.add(r.creadoPor);
      if (r.anuladoPor != null) idsUsuario.add(r.anuladoPor);
    }
    for (const id of [f.montadoPor, f.desmontadoPor])
      if (id != null) idsUsuario.add(id);
    const [usuarios, empresas, tiposPapel, impresoras, empresaActual] =
      await Promise.all([
        this.prisma.usuario.findMany({
          where: { idUsuario: { in: [...idsUsuario] } },
          select: { idUsuario: true, username: true, nombreCompleto: true },
        }),
        this.prisma.empresa.findMany({
          select: { idEmpresa: true, codigo: true, nombreComercial: true },
        }),
        this.prisma.tipoPapel.findMany({
          select: { idTipoPapel: true, nombre: true },
        }),
        this.prisma.impresora.findMany({
          select: { idImpresora: true, codigo: true },
        }),
        this.prisma.empresa.findUnique({
          where: { idEmpresa: ctx.idEmpresa },
          select: { nombreComercial: true, codigo: true },
        }),
      ]);
    const nombreUsuario = (id: number | null) => {
      if (id == null) return null;
      const u = usuarios.find((x) => x.idUsuario === id);
      return u ? u.nombreCompleto || u.username : `usuario ${id}`;
    };
    const nombreEmpresa = new Map(
      empresas.map((e) => [e.idEmpresa, e.nombreComercial || e.codigo]),
    );
    const tipoNombre = new Map(
      tiposPapel.map((t) => [t.idTipoPapel, t.nombre]),
    );
    const impresoraCodigo = new Map(
      impresoras.map((i) => [i.idImpresora, i.codigo]),
    );

    // ── 6. Armado de filas ──────────────────────────────────────────────────
    const montajes: FilaMontaje[] = montajesDb.map((m) => {
      const todos = basesPorRollo.get(m.idRolloPapel) ?? [];
      const base = todos.find((b) => b.idMontajeRollo === m.idMontajeRollo)!;
      const calculo = calcularMontaje(
        base,
        todos,
        totales,
        num(m.rolloPapel.yardasIniciales),
      );
      const total = totales.get(m.idMontajeRollo);
      const fin = m.desmontadoEn ?? ahora;
      return {
        idMontajeRollo: m.idMontajeRollo,
        impresora: m.impresora.codigo,
        rollo: codigoRollo(m.rolloPapel),
        tipoPapel: m.rolloPapel.tipoPapel.nombre,
        factura: m.rolloPapel.facturaPapel.numeroFactura,
        fechaFactura: m.rolloPapel.facturaPapel.fecha
          .toISOString()
          .slice(0, 10),
        estadoRollo: m.rolloPapel.estado,
        ydInicialesRollo: num(m.rolloPapel.yardasIniciales),
        costoYd: ctx.incluyeCostos ? num(m.rolloPapel.costoUnitario) : null,
        montadoEn: m.montadoEn,
        montadoPor: nombreUsuario(m.creadoPor)!,
        desmontadoEn: m.desmontadoEn,
        desmontadoPor: nombreUsuario(m.desmontadoPor),
        abierto: m.desmontadoEn == null,
        cambioDeTurno:
          m.desmontadoPor != null && m.desmontadoPor !== m.creadoPor,
        horas: (fin.getTime() - m.montadoEn.getTime()) / 3_600_000,
        calculo,
        totales: total ?? {
          impresion: 0,
          enguiamiento: 0,
          enBlanco: 0,
          reposicion: 0,
          total: 0,
          registros: 0,
          opsDistintas: 0,
          anuladoYd: 0,
          anuladoRegistros: 0,
          enRango: 0,
        },
        alertas: alertasDeMontaje(base, calculo, ahora),
      };
    });

    const rollos: FilaRollo[] = [];
    const rollosVistos = new Set<number>();
    for (const m of montajesDb) {
      if (rollosVistos.has(m.idRolloPapel)) continue;
      rollosVistos.add(m.idRolloPapel);
      const r = m.rolloPapel;
      const mismos = todosMontajes.filter(
        (x) => x.idRolloPapel === m.idRolloPapel,
      );
      const consumido = mismos.reduce(
        (a, x) => a + (totales.get(x.idMontajeRollo)?.total ?? 0),
        0,
      );
      const iniciales = num(r.yardasIniciales);
      const cierres = mismos
        .map((x) => x.desmontadoEn)
        .filter((x): x is Date => x != null);
      rollos.push({
        rollo: codigoRollo(r),
        tipoPapel: r.tipoPapel.nombre,
        factura: r.facturaPapel.numeroFactura,
        fechaFactura: r.facturaPapel.fecha.toISOString().slice(0, 10),
        secuencia: r.secuencia,
        totalRollos: r.facturaPapel.totalRollos,
        estado: r.estado,
        ubicacion: r.ubicacion?.nombre ?? null,
        ydIniciales: iniciales,
        ydConsumidas: consumido,
        ydRestantes: iniciales != null ? iniciales - consumido : null,
        montajes: mismos.length,
        impresoras: [...new Set(mismos.map((x) => x.impresora.codigo))]
          .sort()
          .join(', '),
        primerMontaje: mismos.reduce<Date | null>(
          (a, x) => (a == null || x.montadoEn < a ? x.montadoEn : a),
          null,
        ),
        ultimoDesmontaje: cierres.length
          ? cierres.reduce((a, x) => (x > a ? x : a))
          : null,
        costoYd: ctx.incluyeCostos ? num(r.costoUnitario) : null,
      });
    }

    const registros: RegistroResumen[] = registrosDb.map((r) => ({
      fecha: r.fecha,
      origen: r.origen,
      consumoYd: Number(r.consumoYd),
      enguiamientoYd: Number(r.enguiamientoYd),
      enBlancoYd: Number(r.enBlancoYd),
      anulado: r.anuladoEn != null,
      idOrdenProduccion: r.idOrdenProduccion,
      tipoPapel: tipoNombre.get(r.idTipoPapel) ?? `tipo ${r.idTipoPapel}`,
      impresora:
        impresoraCodigo.get(r.idImpresora) ?? `impresora ${r.idImpresora}`,
      enviadoPor: nombreUsuario(r.creadoPor)!,
      costoYd:
        r.idMontajeRollo != null
          ? (rolloDeMontaje.get(r.idMontajeRollo)?.costoYd ?? null)
          : null,
    }));

    const detalle: FilaDetalle[] = detalleDb.map((r) => {
      const esMia = r.ordenProduccion.idEmpresa === ctx.idEmpresa;
      const rollo =
        r.idMontajeRollo != null
          ? rolloDeMontaje.get(r.idMontajeRollo)
          : undefined;
      return {
        idConsumoPapel: r.idConsumoPapel,
        fecha: r.fecha,
        empresa: nombreEmpresa.get(r.ordenProduccion.idEmpresa) ?? '',
        origen: r.origen,
        op: esMia ? r.ordenProduccion.codigo : null,
        cliente: esMia ? (r.ordenProduccion.cliente?.nombre ?? null) : null,
        item: esMia ? (r.lineaProduccion?.codigoLine ?? null) : null,
        producto: esMia ? (r.producto?.codigo ?? null) : null,
        talla: esMia ? (r.talla?.nombre ?? null) : null,
        cantidad: esMia ? r.cantidad : null,
        reposicion: esMia ? (r.reposicion?.codigoRepo ?? null) : null,
        impresora: r.impresora.codigo,
        rollo: rollo?.codigo ?? null,
        tipoPapel: r.tipoPapel.nombre,
        idMontajeRollo: r.idMontajeRollo,
        impresion: Number(r.consumoYd),
        enguiamiento: Number(r.enguiamientoYd),
        enBlanco: Number(r.enBlancoYd),
        enviadoPor: nombreUsuario(r.creadoPor)!,
        anulado: r.anuladoEn != null,
        anuladoEn: r.anuladoEn,
        anuladoPor: nombreUsuario(r.anuladoPor),
        motivoAnulacion: r.motivoAnulacion,
        costoYd: rollo?.costoYd ?? null,
      };
    });

    // ── 7. Texto de los filtros, para dejarlo escrito en el archivo ─────────
    const filtros: string[] = [];
    if (f.desde || f.hasta)
      filtros.push(
        f.desde && f.hasta
          ? `del ${fechaCorta(f.desde)} al ${fechaCorta(f.hasta)}`
          : f.desde
            ? `desde el ${fechaCorta(f.desde)}`
            : `hasta el ${fechaCorta(f.hasta!)}`,
      );
    if (f.idTipoPapel != null)
      filtros.push(
        `tipo de papel: ${tipoNombre.get(f.idTipoPapel) ?? f.idTipoPapel}`,
      );
    if (f.idImpresora != null)
      filtros.push(
        `impresora: ${impresoraCodigo.get(f.idImpresora) ?? f.idImpresora}`,
      );
    if (f.montadoPor != null)
      filtros.push(`montó: ${nombreUsuario(f.montadoPor)}`);
    if (f.desmontadoPor != null)
      filtros.push(`desmontó: ${nombreUsuario(f.desmontadoPor)}`);
    if (estadoMontaje !== 'todos')
      filtros.push(
        `montajes ${estadoMontaje === 'abiertos' ? 'abiertos' : 'cerrados'}`,
      );
    if (f.estadoRollo) filtros.push(`rollo en estado ${f.estadoRollo}`);
    if (f.soloCambioTurno) filtros.push('solo cambios de turno');
    if (f.origen) filtros.push(`tipo de consumo: ${ETIQUETA_ORIGEN[f.origen]}`);
    if (f.incluirAnulados) filtros.push('detalle con anulados');

    const buffer = await construirExcelConsumoRollos({
      planta: `Planta compartida (Digitexsa y Digitalpro) — informe generado en ${empresaActual?.nombreComercial || empresaActual?.codigo || 'ERP'}`,
      generadoPor: nombreUsuario(ctx.idUsuario) ?? 'ERP',
      generadoEn: ahora,
      filtros,
      hayRango: rango != null,
      verDinero: ctx.incluyeCostos,
      truncadoDetalle:
        totalDetalle > detalleDb.length
          ? { total: totalDetalle, exportados: detalleDb.length }
          : null,
      montajes,
      rollos,
      registros,
      detalle,
    });

    const hoy = new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Guatemala',
    });
    const nombre =
      f.desde || f.hasta
        ? `consumo_papel_${f.desde ?? 'inicio'}_a_${f.hasta ?? hoy}.xlsx`
        : `consumo_papel_${hoy}.xlsx`;
    return { buffer, nombre };
  }
}
