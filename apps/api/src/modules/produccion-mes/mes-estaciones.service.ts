import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { separarCantidad } from '../../common/cantidad-linea';
import { codigoBulto } from '../../common/mes-codigos';
import {
  horasEntre,
  limitesPorEstacion,
  semaforoWip,
  type SemaforoWip,
} from '../../common/mes-wip';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PrismaService } from '../../prisma/prisma.service';

/** Lo que hay en una estación: bultos y su cantidad, sin mezclar prendas con yardas. */
export interface Cantidades {
  bultos: number;
  piezas: number;
  yardas: number;
}

export interface FiltrosEstaciones {
  idCliente?: number;
  idTipoOrden?: number;
  /** Solo lo que lleva más horas que el límite de su estación. */
  soloAtrasados?: boolean;
  /** Las dos empresas a la vez: pide `produccion.consolidado.ver`. */
  consolidado: boolean;
}

interface Actor {
  idEmpresa: number;
  /** ¿Tiene `produccion.consolidado.ver`? */
  puedeConsolidado: boolean;
}

/** Tope del detalle de una estación: sobre esto se pide filtrar. */
const MAX_DETALLE = 1000;

const vacio = (): Cantidades => ({ bultos: 0, piezas: 0, yardas: 0 });

const INCLUDE_BULTO = {
  estacion: { select: { codigo: true, nombre: true } },
  linea: {
    select: {
      codigoLine: true,
      fechaCliente: true,
      tipoOrden: { select: { codigo: true, nombre: true } },
      ruta: { select: { numero: true } },
      producto: { select: { codigo: true, descripcion: true } },
      tallas: {
        select: { cantidad: true, talla: { select: { nombre: true } } },
      },
      ordenProduccion: {
        select: {
          codigo: true,
          idCliente: true,
          idEmpresa: true,
          cliente: { select: { nombre: true } },
        },
      },
    },
  },
} satisfies Prisma.BultoInclude;

type BultoConLinea = Prisma.BultoGetPayload<{ include: typeof INCLUDE_BULTO }>;

/** Los bultos de planta: en proceso o que ya salieron de su estación y esperan el siguiente paso. */
const ESTADOS_EN_PLANTA = ['EN_PROCESO', 'TERMINADO'];

@Injectable()
export class MesEstacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private alcance(
    f: FiltrosEstaciones,
    a: Actor,
    limites: Map<number, number>,
    ahora: Date,
  ): Prisma.BultoWhereInput {
    if (f.consolidado && !a.puedeConsolidado)
      throw new ForbiddenException(
        'No tenés permiso para ver las dos empresas a la vez.',
      );
    const linea: Prisma.LineaProduccionWhereInput = {
      ...(f.idTipoOrden ? { idTipoOrden: f.idTipoOrden } : {}),
      ...(f.idCliente ? { ordenProduccion: { idCliente: f.idCliente } } : {}),
    };
    return {
      estado: { in: ESTADOS_EN_PLANTA },
      idEstacion: { not: null },
      ...(f.consolidado ? {} : { idEmpresa: a.idEmpresa }),
      ...(Object.keys(linea).length > 0 ? { linea } : {}),
      // Atrasado = lleva MÁS horas que el límite de SU estación (cada una el suyo).
      ...(f.soloAtrasados
        ? {
            OR: [...limites].map(([idEstacion, horas]) => ({
              idEstacion,
              desde: { lt: new Date(ahora.getTime() - horas * 3_600_000) },
            })),
          }
        : {}),
    };
  }

  /** `piezas` o `yardas`: un servicio de sublimación cuenta yardas, no prendas. */
  private cantidadDe(b: BultoConLinea): { piezas: number; yardas: number } {
    const { piezas, yardas } = separarCantidad(
      b.linea.tallas.map((t) => ({
        talla: t.talla.nombre,
        cantidad: t.cantidad,
      })),
    );
    return yardas > 0 && piezas === 0
      ? { piezas: 0, yardas: b.cantidad }
      : { piezas: b.cantidad, yardas: 0 };
  }

  /**
   * Una tarjeta por estación (con sus subestaciones aparte: la pantalla las suma si
   * quiere), con lo que tiene ahora, lo más viejo, lo urgente y lo vencido.
   * Solo lectura: no escribe nada.
   */
  async resumen(f: FiltrosEstaciones, actor: Actor) {
    const ahora = new Date();
    const hoy = ahora.toLocaleDateString('en-CA', {
      timeZone: 'America/Guatemala',
    });
    const estaciones = await this.prisma.estacion.findMany({
      where: { activa: true },
      orderBy: [{ orden: 'asc' }, { idEstacion: 'asc' }],
    });
    const limites = limitesPorEstacion(estaciones);
    const bultos = await this.prisma.bulto.findMany({
      where: this.alcance(f, actor, limites, ahora),
      include: INCLUDE_BULTO,
    });

    interface Acum {
      enProceso: Cantidades;
      terminado: Cantidades;
      urgentes: Cantidades;
      vencidos: Cantidades;
      atrasados: Cantidades;
      masViejoDesde: Date | null;
      ordenes: Set<string>;
    }
    const acum = new Map<number, Acum>();
    const ordenes = new Set<string>();
    const sumar = (c: Cantidades, q: { piezas: number; yardas: number }) => {
      c.bultos += 1;
      c.piezas += q.piezas;
      c.yardas += q.yardas;
    };

    for (const b of bultos) {
      const op = b.linea.ordenProduccion;
      const q = this.cantidadDe(b);
      const a =
        acum.get(b.idEstacion!) ??
        ({
          enProceso: vacio(),
          terminado: vacio(),
          urgentes: vacio(),
          vencidos: vacio(),
          atrasados: vacio(),
          masViejoDesde: null,
          ordenes: new Set<string>(),
        } satisfies Acum);
      acum.set(b.idEstacion!, a);
      sumar(b.estado === 'TERMINADO' ? a.terminado : a.enProceso, q);
      if (b.linea.tipoOrden.codigo === 'RUSH') sumar(a.urgentes, q);
      const fecha = b.linea.fechaCliente?.toISOString().slice(0, 10);
      if (fecha && fecha < hoy) sumar(a.vencidos, q);
      if (
        semaforoWip(horasEntre(b.desde, ahora), limites.get(b.idEstacion!)!) ===
        'ATRASADO'
      )
        sumar(a.atrasados, q);
      if (!a.masViejoDesde || b.desde < a.masViejoDesde)
        a.masViejoDesde = b.desde;
      a.ordenes.add(`${op.idEmpresa}:${op.codigo}`);
      ordenes.add(`${op.idEmpresa}:${op.codigo}`);
    }

    // Los filtros se arman con TODOS los tipos y clientes de la planta, no solo con
    // lo filtrado: elegir uno no debe borrar las demás opciones.
    const [todosTipos, todosClientes] = await Promise.all([
      this.prisma.tipoOrden.findMany({
        where: { activo: true },
        orderBy: { orden: 'asc' },
        select: { idTipoOrden: true, codigo: true, nombre: true },
      }),
      this.prisma.bulto.findMany({
        where: {
          estado: { in: ESTADOS_EN_PLANTA },
          idEstacion: { not: null },
          ...(f.consolidado ? {} : { idEmpresa: actor.idEmpresa }),
        },
        select: {
          linea: {
            select: {
              ordenProduccion: {
                select: {
                  idCliente: true,
                  cliente: { select: { nombre: true } },
                },
              },
            },
          },
        },
        distinct: ['idLineaProduccion'],
      }),
    ]);
    const opcionesClientes = new Map<number, string>();
    for (const x of todosClientes) {
      const op = x.linea.ordenProduccion;
      if (op.idCliente && op.cliente)
        opcionesClientes.set(op.idCliente, op.cliente.nombre);
    }

    const total = {
      enProceso: vacio(),
      terminado: vacio(),
      urgentes: vacio(),
      vencidos: vacio(),
      atrasados: vacio(),
    };
    for (const a of acum.values())
      for (const k of [
        'enProceso',
        'terminado',
        'urgentes',
        'vencidos',
        'atrasados',
      ] as const) {
        total[k].bultos += a[k].bultos;
        total[k].piezas += a[k].piezas;
        total[k].yardas += a[k].yardas;
      }

    return {
      generadoEn: ahora,
      consolidado: f.consolidado,
      ordenes: ordenes.size,
      total,
      estaciones: estaciones.map((e) => {
        const a = acum.get(e.idEstacion);
        const limiteHoras = limites.get(e.idEstacion)!;
        // El semáforo de la estación lo manda su bulto más viejo.
        const semaforo: SemaforoWip | null = a?.masViejoDesde
          ? semaforoWip(horasEntre(a.masViejoDesde, ahora), limiteHoras)
          : null;
        return {
          idEstacion: e.idEstacion,
          codigo: e.codigo,
          nombre: e.nombre,
          idEstacionPadre: e.idEstacionPadre,
          fueraDeRuta: e.fueraDeRuta,
          requiereMotivo: e.requiereMotivo,
          marcaExportacion: e.marcaExportacion,
          enProceso: a?.enProceso ?? vacio(),
          terminado: a?.terminado ?? vacio(),
          urgentes: a?.urgentes ?? vacio(),
          vencidos: a?.vencidos ?? vacio(),
          atrasados: a?.atrasados ?? vacio(),
          horasAtraso: e.horasAtraso,
          limiteHoras,
          semaforo,
          masViejoDesde: a?.masViejoDesde ?? null,
          ordenes: a?.ordenes.size ?? 0,
        };
      }),
      opciones: {
        tiposOrden: todosTipos,
        clientes: [...opcionesClientes.entries()]
          .map(([idCliente, nombre]) => ({ idCliente, nombre }))
          .sort((x, y) => x.nombre.localeCompare(y.nombre)),
      },
    };
  }

  /**
   * Los bultos de una estación (y de sus subestaciones), del más viejo al más nuevo:
   * es lo que se atiende primero. Con tope: sobre eso se pide filtrar.
   */
  async bultos(idEstacion: number, f: FiltrosEstaciones, actor: Actor) {
    const ahora = new Date();
    const todas = await this.prisma.estacion.findMany({
      where: { activa: true },
    });
    const limites = limitesPorEstacion(todas);
    const where = this.alcance(f, actor, limites, ahora);
    const estacion = await this.prisma.estacion.findFirst({
      where: { idEstacion, activa: true },
      include: { subestaciones: { select: { idEstacion: true } } },
    });
    if (!estacion) return null;
    const ids = [
      idEstacion,
      ...estacion.subestaciones.map((s) => s.idEstacion),
    ];
    const dondeEstan: Prisma.BultoWhereInput = {
      ...where,
      idEstacion: { in: ids },
    };
    const [cuantos, filas, empresas] = await Promise.all([
      this.prisma.bulto.count({ where: dondeEstan }),
      this.prisma.bulto.findMany({
        where: dondeEstan,
        include: INCLUDE_BULTO,
        orderBy: [{ desde: 'asc' }, { idBulto: 'asc' }],
        take: MAX_DETALLE,
      }),
      this.prisma.empresa.findMany({
        select: { idEmpresa: true, nombreComercial: true },
      }),
    ]);
    const nombreEmpresa = new Map(
      empresas.map((e) => [e.idEmpresa, e.nombreComercial]),
    );
    const hoy = ahora.toLocaleDateString('en-CA', {
      timeZone: 'America/Guatemala',
    });
    return {
      estacion: {
        idEstacion: estacion.idEstacion,
        codigo: estacion.codigo,
        nombre: estacion.nombre,
      },
      total: cuantos,
      truncado: cuantos > filas.length,
      bultos: filas.map((b) => {
        const q = this.cantidadDe(b);
        const fecha = b.linea.fechaCliente?.toISOString().slice(0, 10) ?? null;
        const horas = horasEntre(b.desde, ahora);
        const limiteHoras = limites.get(b.idEstacion!)!;
        return {
          idBulto: b.idBulto,
          horas: Math.round(horas * 10) / 10,
          limiteHoras,
          semaforo: semaforoWip(horas, limiteHoras),
          codigoBulto: codigoBulto(b.idBulto),
          estado: b.estado,
          cantidad: b.cantidad,
          unidad: q.yardas > 0 ? ('yd' as const) : ('pz' as const),
          desde: b.desde,
          estacion: b.estacion,
          empresa: nombreEmpresa.get(b.idEmpresa) ?? null,
          orden: {
            codigo: b.linea.ordenProduccion.codigo,
            cliente: b.linea.ordenProduccion.cliente?.nombre ?? null,
          },
          item: {
            codigoLine: b.linea.codigoLine,
            producto: b.linea.producto.codigo,
            descripcion: b.linea.producto.descripcion,
            tipoOrden: b.linea.tipoOrden,
            ruta: b.linea.ruta?.numero ?? null,
            fechaCliente: fecha,
            vencido: !!fecha && fecha < hoy,
          },
        };
      }),
    };
  }

  /**
   * Cambia el límite de horas de una estación (null = el de su madre o el general).
   * Aplica al instante a lo que ya está en planta: el atraso se calcula al consultar.
   */
  async configurarHorasAtraso(
    idEstacion: number,
    horasAtraso: number | null,
    actor: { idUsuario: number; idEmpresa: number },
  ) {
    const e = await this.prisma.estacion.findFirst({
      where: { idEstacion, activa: true },
      select: {
        idEstacion: true,
        codigo: true,
        nombre: true,
        horasAtraso: true,
      },
    });
    if (!e) return null;
    if (e.horasAtraso === horasAtraso)
      return { modificado: false, horasAtraso };
    await this.prisma.estacion.update({
      where: { idEstacion },
      data: { horasAtraso },
    });
    await this.auditoria.registrar({
      idUsuario: actor.idUsuario,
      idEmpresa: actor.idEmpresa,
      entidad: 'produccion.estacion',
      idEntidad: String(idEstacion),
      accion: 'UPDATE',
      datosAnteriores: { horasAtraso: e.horasAtraso },
      datosNuevos: {
        estacion: e.nombre,
        horasAtraso,
      },
    });
    return { modificado: true, horasAtraso };
  }
}
