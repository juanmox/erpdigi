import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { separarCantidad } from '../../common/cantidad-linea';
import {
  codigoBulto,
  codigoNivel,
  nombreContenedor,
} from '../../common/mes-codigos';
import { banderasDe } from '../../common/mes-planta';
import {
  horasEntre,
  limitesPorEstacion,
  semaforoWip,
  type SemaforoWip,
} from '../../common/mes-wip';
import {
  resumirPrendas,
  type ItemEnEstacion,
} from '../../common/mes-resumen-prendas';
import {
  prendasPorEstacion,
  type ItemEnPlanta,
} from '../../common/mes-prendas-estaciones';
import { siguientePaso } from '../../common/mes-secuencia';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PrismaService } from '../../prisma/prisma.service';
import { contenedorDe, INCLUDE_BULTO_MES } from './mes-datos';

/** Lo que hay en una estación: bultos y su cantidad, sin mezclar prendas con yardas. */
export interface Cantidades {
  bultos: number;
  piezas: number;
  yardas: number;
}

export interface FiltrosEstaciones {
  idCliente?: number;
  idTipoOrden?: number;
  /** Una línea de producción; 0 = lo que no tiene línea. */
  idLineaPlanta?: number;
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
  ...INCLUDE_BULTO_MES,
  estacion: { select: { codigo: true, nombre: true } },
  linea: {
    select: {
      codigoLine: true,
      fechaCliente: true,
      tipoOrden: { select: { codigo: true, nombre: true } },
      ruta: {
        select: {
          numero: true,
          estaciones: {
            select: { idEstacion: true },
            orderBy: { secuencia: 'asc' as const },
          },
        },
      },
      producto: { select: { codigo: true, descripcion: true } },
      tallas: {
        select: { cantidad: true, talla: { select: { nombre: true } } },
      },
      // Para saber si el ítem lleva Corte por su lado (otra pista de bultos).
      bultos: {
        where: { pista: 'CORTE' },
        select: { idBulto: true },
        take: 1,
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

/**
 * Los bultos de planta: EN_PROCESO está en su estación; TERMINADO ya salió de ella
 * y todavía no entró a otra: va en tránsito (no se cuenta en la que dejó).
 */
const ESTADOS_EN_PLANTA = ['EN_PROCESO', 'TERMINADO'];

/**
 * "aaaa-mm-dd" de una fecha del cliente, o null si falta o es inválida. Una
 * fecha corrupta (año 46393, de un número de Excel mal leído) no puede tumbar
 * toda la pantalla: sería un 500 por un solo ítem (2026-12-17).
 */
function diaDeFecha(fecha: Date | null | undefined): string | null {
  if (!fecha || Number.isNaN(fecha.getTime())) return null;
  const anio = fecha.getUTCFullYear();
  if (anio < 1990 || anio > 2100) return null;
  return fecha.toISOString().slice(0, 10);
}

/** La siguiente estación según la ruta del ítem. */
function destinoDe(
  b: BultoConLinea,
  nombres: ReadonlyMap<number, string>,
  paralelas: number[],
): string | null {
  // Si Corte corre por su lado, la pista principal no lo tiene como siguiente paso.
  const sinParalelas = b.pista === 'PRINCIPAL' && b.linea.bultos.length > 0;
  const ruta = b.linea.ruta
    ? {
        numero: b.linea.ruta.numero,
        pasos: b.linea.ruta.estaciones
          .map((e) => e.idEstacion)
          .filter((id) => !sinParalelas || !paralelas.includes(id)),
      }
    : null;
  const id = siguientePaso(b.idEstacionRuta, ruta);
  return id === null ? null : (nombres.get(id) ?? null);
}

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
      // La tela que ya salió de Corte no va "en tránsito": cada pista cierra por su lado.
      NOT: { pista: 'CORTE', estado: 'TERMINADO' },
      ...(f.consolidado ? {} : { idEmpresa: a.idEmpresa }),
      ...(f.idLineaPlanta === undefined
        ? {}
        : { idLineaPlanta: f.idLineaPlanta === 0 ? null : f.idLineaPlanta }),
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
      urgentes: Cantidades;
      vencidos: Cantidades;
      atrasados: Cantidades;
      masViejoDesde: Date | null;
      ordenes: Set<string>;
      /** Por línea de producción (0 = sin línea). */
      lineas: Map<
        number,
        {
          numero: number | null;
          cantidades: Cantidades;
          atrasados: Cantidades;
          masViejoDesde: Date;
        }
      >;
      enTote: Cantidades;
      sinTote: Cantidades;
    }
    const banderas = new Map(estaciones.map((e) => [e.idEstacion, e]));
    const acum = new Map<number, Acum>();
    const ordenes = new Set<string>();
    const sumar = (c: Cantidades, q: { piezas: number; yardas: number }) => {
      c.bultos += 1;
      c.piezas += q.piezas;
      c.yardas += q.yardas;
    };
    const nuevo = (): Acum => ({
      enProceso: vacio(),
      urgentes: vacio(),
      vencidos: vacio(),
      atrasados: vacio(),
      masViejoDesde: null,
      ordenes: new Set<string>(),
      lineas: new Map(),
      enTote: vacio(),
      sinTote: vacio(),
    });
    const nombres = new Map(estaciones.map((e) => [e.idEstacion, e.nombre]));
    const paralelas = estaciones
      .filter((e) => e.paralela)
      .map((e) => e.idEstacion);
    // Lo que salió de una estación y no ha entrado a otra, y de dónde a dónde va.
    const transito = nuevo();
    let transitoPeor: SemaforoWip | null = null;
    const tramos = new Map<
      string,
      { de: string; a: string | null; cantidades: Cantidades }
    >();
    const total = { ...nuevo(), transito: vacio() };

    for (const b of bultos) {
      const op = b.linea.ordenProduccion;
      const q = this.cantidadDe(b);
      const enTransito = b.estado === 'TERMINADO';
      let a = enTransito ? transito : acum.get(b.idEstacion!);
      if (!a) {
        a = nuevo();
        acum.set(b.idEstacion!, a);
      }
      const urgente = b.linea.tipoOrden.codigo === 'RUSH';
      const fecha = diaDeFecha(b.linea.fechaCliente);
      const vencido = !!fecha && fecha < hoy;
      const semaforo = semaforoWip(
        horasEntre(b.desde, ahora),
        limites.get(b.idEstacion!)!,
      );
      sumar(a.enProceso, q);
      sumar(enTransito ? total.transito : total.enProceso, q);
      for (const x of [a, total]) {
        if (urgente) sumar(x.urgentes, q);
        if (vencido) sumar(x.vencidos, q);
        if (semaforo === 'ATRASADO') sumar(x.atrasados, q);
      }
      if (!a.masViejoDesde || b.desde < a.masViejoDesde)
        a.masViejoDesde = b.desde;
      a.ordenes.add(`${op.idEmpresa}:${op.codigo}`);
      ordenes.add(`${op.idEmpresa}:${op.codigo}`);
      if (!enTransito) {
        const propias = banderasDe(b.idEstacion!, banderas);
        if (propias.usaLinea) {
          const clave = b.idLineaPlanta ?? 0;
          const l = a.lineas.get(clave) ?? {
            numero: b.lineaPlanta?.numero ?? null,
            cantidades: vacio(),
            atrasados: vacio(),
            masViejoDesde: b.desde,
          };
          a.lineas.set(clave, l);
          sumar(l.cantidades, q);
          if (semaforo === 'ATRASADO') sumar(l.atrasados, q);
          if (b.desde < l.masViejoDesde) l.masViejoDesde = b.desde;
        }
        if (propias.usaTote)
          sumar(
            b.contenedores[0]?.contenedor.tipo === 'TOTE'
              ? a.enTote
              : a.sinTote,
            q,
          );
      }
      if (!enTransito) continue;
      // Cada bulto en tránsito se mide con el límite de la estación que dejó.
      if (semaforo === 'ATRASADO') transitoPeor = 'ATRASADO';
      else if (semaforo === 'POR_VENCER') transitoPeor ??= 'POR_VENCER';
      const de = nombres.get(b.idEstacion!) ?? '—';
      const destino = destinoDe(b, nombres, paralelas);
      const clave = `${de}>${destino ?? ''}`;
      const tramo = tramos.get(clave) ?? {
        de,
        a: destino,
        cantidades: vacio(),
      };
      tramos.set(clave, tramo);
      sumar(tramo.cantidades, q);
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

    return {
      generadoEn: ahora,
      consolidado: f.consolidado,
      ordenes: ordenes.size,
      total: {
        enProceso: total.enProceso,
        transito: total.transito,
        urgentes: total.urgentes,
        vencidos: total.vencidos,
        atrasados: total.atrasados,
      },
      transito: {
        cantidades: transito.enProceso,
        urgentes: transito.urgentes,
        vencidos: transito.vencidos,
        atrasados: transito.atrasados,
        semaforo: transitoPeor ?? (transito.masViejoDesde ? 'AL_DIA' : null),
        masViejoDesde: transito.masViejoDesde,
        ordenes: transito.ordenes.size,
        tramos: [...tramos.values()].sort(
          (x, y) => y.cantidades.piezas - x.cantidades.piezas,
        ),
      },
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
          urgentes: a?.urgentes ?? vacio(),
          vencidos: a?.vencidos ?? vacio(),
          atrasados: a?.atrasados ?? vacio(),
          horasAtraso: e.horasAtraso,
          limiteHoras,
          semaforo,
          masViejoDesde: a?.masViejoDesde ?? null,
          ordenes: a?.ordenes.size ?? 0,
          usaLinea: banderasDe(e.idEstacion, banderas).usaLinea,
          usaTote: banderasDe(e.idEstacion, banderas).usaTote,
          lineas: [...(a?.lineas ?? [])]
            .map(([idLineaPlanta, l]) => ({
              idLineaPlanta,
              numero: l.numero,
              cantidades: l.cantidades,
              atrasados: l.atrasados,
              semaforo: semaforoWip(
                horasEntre(l.masViejoDesde, ahora),
                limiteHoras,
              ),
            }))
            // Por número, y lo sin línea al final.
            .sort((x, y) => (x.numero ?? 1000) - (y.numero ?? 1000)),
          enTote: a?.enTote ?? vacio(),
          sinTote: a?.sinTote ?? vacio(),
        };
      }),
      opciones: {
        lineas: await this.prisma.lineaPlanta.findMany({
          where: { activa: true },
          orderBy: { numero: 'asc' },
          select: { idLineaPlanta: true, numero: true, nombre: true },
        }),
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
    return {
      estacion: {
        idEstacion: estacion.idEstacion,
        codigo: estacion.codigo,
        nombre: estacion.nombre,
      },
      ...(await this.detalle(
        { ...where, estado: 'EN_PROCESO', idEstacion: { in: ids } },
        todas,
        limites,
        ahora,
      )),
    };
  }

  /** Prendas que hay en una estación (con sus subestaciones) por estilo, deporte y talla. */
  async resumenPrendas(idEstacion: number, f: FiltrosEstaciones, actor: Actor) {
    const ahora = new Date();
    const todas = await this.prisma.estacion.findMany({
      where: { activa: true },
    });
    const estacion = todas.find((e) => e.idEstacion === idEstacion);
    if (!estacion) return null;
    const ids = todas
      .filter(
        (e) => e.idEstacion === idEstacion || e.idEstacionPadre === idEstacion,
      )
      .map((e) => e.idEstacion);
    const bultos = await this.prisma.bulto.findMany({
      where: {
        ...this.alcance(f, actor, limitesPorEstacion(todas), ahora),
        estado: 'EN_PROCESO',
        idEstacion: { in: ids },
      },
      select: {
        cantidad: true,
        idEmpresa: true,
        linea: {
          select: {
            idLineaProduccion: true,
            ordenProduccion: { select: { codigo: true } },
            producto: {
              select: {
                deporte: true,
                estilo: { select: { nombre: true } },
              },
            },
            tallas: {
              select: {
                cantidad: true,
                talla: { select: { nombre: true, orden: true } },
              },
            },
          },
        },
      },
    });
    // Las partes de un mismo ítem que están juntas se suman antes de comparar
    // con lo que pide la orden.
    const items = new Map<number, ItemEnEstacion>();
    for (const b of bultos) {
      const l = b.linea;
      const codigo = l.ordenProduccion.codigo;
      const item = items.get(l.idLineaProduccion) ?? {
        claveOrden: `${b.idEmpresa}:${codigo}`,
        codigoOrden: codigo,
        estilo: l.producto.estilo?.nombre ?? null,
        deporte: l.producto.deporte,
        tallas: l.tallas.map((t) => ({
          talla: t.talla.nombre,
          orden: t.talla.orden,
          cantidad: t.cantidad,
        })),
        enEstacion: 0,
      };
      item.enEstacion += b.cantidad;
      items.set(l.idLineaProduccion, item);
    }
    return {
      generadoEn: ahora,
      estacion: {
        idEstacion: estacion.idEstacion,
        codigo: estacion.codigo,
        nombre: estacion.nombre,
      },
      ...resumirPrendas([...items.values()]),
    };
  }

  /**
   * Las prendas de TODAS las estaciones: por estación, cada ítem con su código de
   * producto, estilo, deporte y tallas. Una subestación suma a su estación madre.
   */
  async prendasPorEstacion(f: FiltrosEstaciones, actor: Actor) {
    const ahora = new Date();
    const todas = await this.prisma.estacion.findMany({
      where: { activa: true },
    });
    const porId = new Map(todas.map((e) => [e.idEstacion, e]));
    const bultos = await this.prisma.bulto.findMany({
      where: {
        ...this.alcance(f, actor, limitesPorEstacion(todas), ahora),
        estado: 'EN_PROCESO',
      },
      select: {
        cantidad: true,
        idEmpresa: true,
        idEstacion: true,
        linea: {
          select: {
            idLineaProduccion: true,
            codigoLine: true,
            ordenProduccion: { select: { codigo: true } },
            producto: {
              select: {
                codigo: true,
                descripcion: true,
                deporte: true,
                estilo: { select: { nombre: true } },
              },
            },
            tallas: {
              select: {
                cantidad: true,
                talla: { select: { nombre: true, orden: true } },
              },
            },
          },
        },
      },
    });
    const items: ItemEnPlanta[] = [];
    for (const b of bultos) {
      const aqui = porId.get(b.idEstacion!);
      if (!aqui) continue;
      const madre = aqui.idEstacionPadre
        ? (porId.get(aqui.idEstacionPadre) ?? aqui)
        : aqui;
      const l = b.linea;
      items.push({
        idEstacion: madre.idEstacion,
        codigoEstacion: madre.codigo,
        estacion: madre.nombre,
        ordenEstacion: madre.orden,
        subestacion: madre === aqui ? null : aqui.nombre,
        claveOrden: `${b.idEmpresa}:${l.ordenProduccion.codigo}`,
        codigoOrden: l.ordenProduccion.codigo,
        idLineaProduccion: l.idLineaProduccion,
        codigoLine: l.codigoLine,
        producto: l.producto.codigo,
        descripcion: l.producto.descripcion,
        estilo: l.producto.estilo?.nombre ?? null,
        deporte: l.producto.deporte,
        tallas: l.tallas.map((t) => ({
          talla: t.talla.nombre,
          orden: t.talla.orden,
          cantidad: t.cantidad,
        })),
        enEstacion: b.cantidad,
      });
    }
    return { generadoEn: ahora, ...prendasPorEstacion(items) };
  }

  /** Los racks de una estación, con lo que lleva cada tote ahora. */
  async racks(idEstacion: number, f: FiltrosEstaciones, actor: Actor) {
    if (f.consolidado && !actor.puedeConsolidado)
      throw new ForbiddenException(
        'No tenés permiso para ver las dos empresas a la vez.',
      );
    const estacion = await this.prisma.estacion.findFirst({
      where: { idEstacion, activa: true },
      select: { idEstacion: true, codigo: true, nombre: true },
    });
    if (!estacion) return null;
    const contenido = {
      where: {
        hasta: null,
        ...(f.consolidado ? {} : { bulto: { idEmpresa: actor.idEmpresa } }),
      },
      select: {
        bulto: {
          select: {
            idEmpresa: true,
            cantidad: true,
            linea: {
              select: {
                tallas: {
                  select: {
                    cantidad: true,
                    talla: { select: { nombre: true } },
                  },
                },
                ordenProduccion: { select: { codigo: true } },
              },
            },
          },
        },
      },
    } satisfies Prisma.Contenedor$contenidoArgs;
    const racks = await this.prisma.rack.findMany({
      where: { idEstacion, activo: true },
      orderBy: { codigo: 'asc' },
      include: {
        niveles: {
          where: { activo: true },
          orderBy: { numero: 'asc' },
          include: {
            contenedores: {
              where: { activo: true },
              orderBy: { numero: 'asc' },
              include: { contenido },
            },
          },
        },
      },
    });
    type Tote =
      (typeof racks)[number]['niveles'][number]['contenedores'][number];
    const resumirTote = (t: Tote) => {
      let piezas = 0;
      let yardas = 0;
      const ordenes = new Set<string>();
      for (const { bulto } of t.contenido) {
        const { piezas: p, yardas: y } = separarCantidad(
          bulto.linea.tallas.map((x) => ({
            talla: x.talla.nombre,
            cantidad: x.cantidad,
          })),
        );
        if (y > 0 && p === 0) yardas += bulto.cantidad;
        else piezas += bulto.cantidad;
        ordenes.add(bulto.linea.ordenProduccion.codigo);
      }
      return {
        numero: t.numero,
        bultos: t.contenido.length,
        piezas,
        yardas,
        ordenes: [...ordenes].sort(),
      };
    };
    return {
      estacion,
      racks: racks.map((r) => ({
        codigo: r.codigo,
        nombre: r.nombre,
        niveles: r.niveles.map((n) => ({
          numero: n.numero,
          codigo: codigoNivel(r.codigo, n.numero),
          totes: n.contenedores.map(resumirTote),
        })),
      })),
    };
  }

  /** Lo que salió de su estación y todavía no entró a otra. */
  async enTransito(f: FiltrosEstaciones, actor: Actor) {
    const ahora = new Date();
    const todas = await this.prisma.estacion.findMany({
      where: { activa: true },
    });
    const limites = limitesPorEstacion(todas);
    return {
      estacion: { idEstacion: 0, codigo: '', nombre: 'En tránsito' },
      ...(await this.detalle(
        {
          ...this.alcance(f, actor, limites, ahora),
          estado: 'TERMINADO',
          idEstacion: { in: todas.map((e) => e.idEstacion) },
        },
        todas,
        limites,
        ahora,
      )),
    };
  }

  private async detalle(
    dondeEstan: Prisma.BultoWhereInput,
    estaciones: { idEstacion: number; nombre: string; paralela: boolean }[],
    limites: Map<number, number>,
    ahora: Date,
  ) {
    const nombres = new Map(estaciones.map((e) => [e.idEstacion, e.nombre]));
    const paralelas = estaciones
      .filter((e) => e.paralela)
      .map((e) => e.idEstacion);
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
      total: cuantos,
      truncado: cuantos > filas.length,
      bultos: filas.map((b) => {
        const contenedor = contenedorDe(b);
        const q = this.cantidadDe(b);
        const fecha = diaDeFecha(b.linea.fechaCliente);
        const horas = horasEntre(b.desde, ahora);
        const limiteHoras = limites.get(b.idEstacion!)!;
        return {
          idBulto: b.idBulto,
          horas: Math.round(horas * 10) / 10,
          limiteHoras,
          semaforo: semaforoWip(horas, limiteHoras),
          codigoBulto: codigoBulto(b.idBulto),
          lineaPlanta: b.lineaPlanta?.numero ?? null,
          contenedor: contenedor && {
            nombre: nombreContenedor(contenedor.tipo, contenedor.numero),
            ubicacion: contenedor.ubicacion && {
              rack: contenedor.ubicacion.rack,
              nivel: contenedor.ubicacion.nivel,
            },
          },
          estado: b.estado,
          cantidad: b.cantidad,
          unidad: q.yardas > 0 ? ('yd' as const) : ('pz' as const),
          desde: b.desde,
          estacion: b.estacion,
          siguiente:
            b.estado === 'TERMINADO' ? destinoDe(b, nombres, paralelas) : null,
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
