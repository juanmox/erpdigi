import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { rangoDeDiasGT } from '../../common/dia-guatemala';
import { codigoBulto, parsearCodigoMes } from '../../common/mes-codigos';
import {
  evaluarIngreso,
  evaluarSalida,
  preseleccionar,
} from '../../common/mes-secuencia';
import { parsearCodigoOp } from '../../common/op-codigo';
import { mensajeOpNoEncontrada } from '../../common/op-otra-empresa';
import { PrismaService } from '../../prisma/prisma.service';
import {
  BultoVista,
  CatalogoSecuencia,
  cantidadDeLinea,
  cargarSecuencia,
  INCLUDE_LINEA,
  LineaMes,
  rutaDeLinea,
  tallasDeLinea,
  vistaBultos,
} from './mes-datos';

const MAX_HOJAS = 200;

interface Actor {
  idUsuario: number;
  idEmpresa: number;
}

export interface PermisosMes {
  capturar: boolean;
  corregir: boolean;
}

const INCLUDE_ORDEN = {
  cliente: { select: { nombre: true } },
} as const;

@Injectable()
export class MesConsultasService {
  constructor(private readonly prisma: PrismaService) {}

  async catalogos(idEmpresa: number) {
    const [estaciones, rutas, areas] = await Promise.all([
      this.prisma.estacion.findMany({
        where: { activa: true },
        orderBy: [{ orden: 'asc' }, { idEstacion: 'asc' }],
      }),
      this.prisma.ruta.findMany({
        where: { activa: true },
        orderBy: { numero: 'asc' },
        include: {
          estaciones: {
            orderBy: { secuencia: 'asc' },
            select: { idEstacion: true },
          },
        },
      }),
      this.prisma.areaReposicion.findMany({
        where: { idEmpresa, activo: true },
        orderBy: [{ orden: 'asc' }, { codigo: 'asc' }],
        select: { idArea: true, codigo: true, nombre: true },
      }),
    ]);
    return {
      estaciones,
      rutas: rutas.map((r) => ({
        idRuta: r.idRuta,
        numero: r.numero,
        nombre: r.nombre,
        pasos: r.estaciones.map((e) => e.idEstacion),
      })),
      areas,
    };
  }

  // ── Leer un código en una estación ────────────────────────────────────────

  async leer(
    texto: string,
    idEstacion: number | undefined,
    accion: 'INGRESO' | 'SALIDA',
    actor: Actor,
  ) {
    const codigo = parsearCodigoMes(texto);
    if (!codigo)
      throw new NotFoundException(`No reconozco el código "${texto.trim()}"`);

    if (codigo.tipo === 'ESTACION') {
      const estacion = await this.prisma.estacion.findFirst({
        where: { codigo: codigo.codigo, activa: true },
      });
      if (!estacion)
        throw new NotFoundException(`No existe la estación ${codigo.codigo}`);
      return { tipo: 'ESTACION' as const, estacion };
    }
    if (codigo.tipo === 'TOTE')
      throw new BadRequestException('Los totes todavía no están habilitados');
    if (idEstacion === undefined)
      throw new BadRequestException('Elegí primero la estación');

    const secuencia = await cargarSecuencia(this.prisma);
    const estacion = secuencia.estaciones.get(idEstacion);
    if (!estacion) throw new BadRequestException('Esa estación no existe');

    if (codigo.tipo === 'BULTO') {
      const bulto = await this.prisma.bulto.findFirst({
        where: { idBulto: codigo.idBulto, idEmpresa: actor.idEmpresa },
        include: {
          linea: {
            include: {
              ...INCLUDE_LINEA,
              ordenProduccion: { include: INCLUDE_ORDEN },
            },
          },
        },
      });
      if (!bulto)
        throw new NotFoundException(
          `No existe el bulto ${codigoBulto(codigo.idBulto)} en esta empresa`,
        );
      if (bulto.estado === 'UNIDO' || bulto.estado === 'ANULADO')
        throw new NotFoundException(
          `El bulto ${codigoBulto(bulto.idBulto)} ya no existe: ${bulto.estado === 'UNIDO' ? 'se unió a otro' : 'se anuló'}. Leé la hoja de la OP ${bulto.linea.ordenProduccion.codigo}.`,
        );
      const vista = vistaBultos(bulto.linea);
      const elegido = vista.bultos.find((b) => b.idBulto === bulto.idBulto)!;
      return {
        tipo: 'BULTO' as const,
        orden: ordenResumen(bulto.linea.ordenProduccion),
        items: [
          this.itemParaMover(
            bulto.linea,
            [elegido],
            vista.descuadre,
            estacion,
            accion,
            secuencia,
          ),
        ],
      };
    }

    const orden = await this.buscarOrden(codigo.codigo, actor);
    return {
      tipo: 'OP' as const,
      orden: ordenResumen(orden),
      items: orden.lineasProduccion.map((linea) => {
        const vista = vistaBultos(linea);
        return this.itemParaMover(
          linea,
          vista.bultos,
          vista.descuadre,
          estacion,
          accion,
          secuencia,
        );
      }),
    };
  }

  private itemParaMover(
    linea: LineaMes,
    bultos: BultoVista[],
    descuadre: number,
    estacion: NonNullable<ReturnType<CatalogoSecuencia['estaciones']['get']>>,
    accion: 'INGRESO' | 'SALIDA',
    secuencia: CatalogoSecuencia,
  ) {
    const evaluaciones = bultos.map((b) =>
      accion === 'SALIDA'
        ? evaluarSalida(b, estacion)
        : evaluarIngreso(b, estacion, rutaDeLinea(linea), secuencia),
    );
    const marcados = preseleccionar(evaluaciones);
    return {
      ...this.itemBase(linea),
      descuadre,
      bultos: bultos.map((b, i) => ({
        ...this.bultoSalida(b, secuencia),
        nivel: evaluaciones[i].nivel,
        mensaje: evaluaciones[i].mensaje,
        preseleccionado: marcados[i],
      })),
    };
  }

  private itemBase(linea: LineaMes) {
    return {
      idLinea: linea.idLineaProduccion,
      codigoLine: linea.codigoLine,
      producto: linea.producto.codigo,
      descripcion: linea.producto.descripcion,
      tallas: tallasDeLinea(linea),
      ...cantidadDeLinea(linea),
      ruta: linea.ruta
        ? {
            numero: linea.ruta.numero,
            nombre: linea.ruta.nombre,
            pasos: linea.ruta.estaciones.map((e) => e.idEstacion),
          }
        : null,
      tipoOrden: linea.tipoOrden,
      fechaCliente: linea.fechaCliente,
      fechaExportacion: linea.fechaExportacion,
    };
  }

  private bultoSalida(b: BultoVista, secuencia: CatalogoSecuencia) {
    return {
      idBulto: b.idBulto,
      codigo: b.idBulto === null ? null : codigoBulto(b.idBulto),
      cantidad: b.cantidad,
      estado: b.estado,
      idEstacion: b.idEstacion,
      estacion:
        b.idEstacion === null
          ? null
          : (secuencia.estaciones.get(b.idEstacion)?.nombre ?? null),
      idEstacionRuta: b.idEstacionRuta,
      desde: b.desde,
      codigoOrigen:
        b.idBultoOrigen === null ? null : codigoBulto(b.idBultoOrigen),
    };
  }

  private async buscarOrden(codigo: string, actor: Actor) {
    const parsed = parsearCodigoOp(codigo);
    if (!parsed)
      throw new BadRequestException(
        'Código de OP inválido (formato esperado: 26OP014154)',
      );
    const orden = await this.prisma.ordenProduccion.findUnique({
      where: {
        idEmpresa_anio_correlativo: {
          idEmpresa: actor.idEmpresa,
          anio: parsed.anio,
          correlativo: parsed.correlativo,
        },
      },
      include: {
        ...INCLUDE_ORDEN,
        lineasProduccion: {
          include: INCLUDE_LINEA,
          orderBy: { idLineaProduccion: 'asc' },
        },
      },
    });
    if (!orden)
      throw new NotFoundException(
        await mensajeOpNoEncontrada(this.prisma, {
          codigo,
          anio: parsed.anio,
          correlativo: parsed.correlativo,
          idUsuario: actor.idUsuario,
          idEmpresaActual: actor.idEmpresa,
        }),
      );
    return orden;
  }

  // ── Seguimiento de una OP ─────────────────────────────────────────────────

  async seguimiento(codigo: string, actor: Actor, permisos: PermisosMes) {
    const orden = await this.buscarOrden(codigo.trim().toUpperCase(), actor);
    const idsLinea = orden.lineasProduccion.map((l) => l.idLineaProduccion);
    const secuencia = await cargarSecuencia(this.prisma);
    const [lecturas, impresiones, reposiciones] = await Promise.all([
      this.prisma.lectura.findMany({
        where: {
          movimientos: {
            some: { bulto: { idLineaProduccion: { in: idsLinea } } },
          },
        },
        include: {
          estacion: { select: { nombre: true } },
          area: { select: { codigo: true } },
          movimientos: {
            orderBy: { idMovimiento: 'asc' },
            include: { bulto: { select: { idLineaProduccion: true } } },
          },
        },
        orderBy: { creadoEn: 'desc' },
      }),
      this.prisma.consumoPapel.findMany({
        where: {
          idLineaProduccion: { in: idsLinea },
          origen: 'PRODUCCION',
          anuladoEn: null,
        },
        select: {
          idLineaProduccion: true,
          fecha: true,
          creadoPor: true,
          impresora: { select: { codigo: true } },
        },
        orderBy: { fecha: 'asc' },
      }),
      this.prisma.reposicion.findMany({
        where: { idOrdenProduccion: orden.idOrdenProduccion },
        select: {
          codigoRepo: true,
          fecha: true,
          estado: true,
          anuladoEn: true,
          prendas: { select: { idLineaProduccion: true, cantidad: true } },
        },
        orderBy: { fecha: 'asc' },
      }),
    ]);

    const idsUsuario = [
      ...new Set([
        ...lecturas.flatMap((l) => [l.creadoPor, l.anuladaPor]),
        ...impresiones.map((i) => i.creadoPor),
      ]),
    ].filter((id): id is number => id !== null);
    const usuarios = new Map(
      (
        await this.prisma.usuario.findMany({
          where: { idUsuario: { in: idsUsuario } },
          select: { idUsuario: true, nombreCompleto: true },
        })
      ).map((u) => [u.idUsuario, u.nombreCompleto]),
    );
    const nombre = (id: number | null) =>
      id === null ? null : (usuarios.get(id) ?? `usuario ${id}`);

    // El último movimiento vigente de cada bulto: solo la lectura que los tiene
    // a todos como últimos se puede anular.
    const ultimo = new Map<number, number>();
    for (const l of lecturas) {
      if (l.anuladaEn) continue;
      for (const m of l.movimientos)
        ultimo.set(
          m.idBulto,
          Math.max(ultimo.get(m.idBulto) ?? 0, m.idMovimiento),
        );
    }
    const codigoLinea = new Map(
      orden.lineasProduccion.map((l) => [l.idLineaProduccion, l.codigoLine]),
    );

    return {
      orden: {
        ...ordenResumen(orden),
        fechaRecibido: orden.fechaRecibido,
        fechaCompromiso: orden.fechaCompromiso,
        fechaExportacion: orden.fechaExportacion,
        creadoEn: orden.creadoEn,
      },
      items: orden.lineasProduccion.map((linea) => {
        const vista = vistaBultos(linea);
        const propias = impresiones.filter(
          (i) => i.idLineaProduccion === linea.idLineaProduccion,
        );
        const primera = propias[0];
        return {
          ...this.itemBase(linea),
          descuadre: vista.descuadre,
          bultos: vista.bultos.map((b) => this.bultoSalida(b, secuencia)),
          impresion: primera
            ? {
                fecha: primera.fecha,
                usuario: nombre(primera.creadoPor),
                impresora: primera.impresora.codigo,
              }
            : null,
        };
      }),
      lecturas: lecturas.map((l) => ({
        idLectura: l.idLectura,
        tipo: l.tipo,
        estacion: l.estacion?.nombre ?? null,
        planta: l.area?.codigo ?? null,
        usuario: nombre(l.creadoPor),
        creadoEn: l.creadoEn,
        fechaEquipo: l.fechaEquipo,
        origen: l.origen,
        motivo: l.motivo,
        anulada: l.anuladaEn
          ? {
              fecha: l.anuladaEn,
              usuario: nombre(l.anuladaPor),
              motivo: l.motivoAnulacion,
            }
          : null,
        puedeAnular:
          !l.anuladaEn &&
          l.origen !== 'AUTOMATICO' &&
          ((permisos.capturar && l.creadoPor === actor.idUsuario) ||
            permisos.corregir) &&
          l.movimientos.every((m) => ultimo.get(m.idBulto) === m.idMovimiento),
        movimientos: l.movimientos.map((m) => ({
          codigo: codigoBulto(m.idBulto),
          codigoLine: codigoLinea.get(m.bulto.idLineaProduccion) ?? '',
          tipo: m.tipo,
          cantidad: m.cantidad,
          queda: m.despuesCantidad,
          fueraSecuencia: m.fueraSecuencia,
          nota: m.nota,
        })),
      })),
      reposiciones: reposiciones.map((r) => ({
        codigoRepo: r.codigoRepo,
        fecha: r.fecha,
        estado: r.anuladoEn ? 'ANULADA' : r.estado,
        items: [
          ...new Set(
            r.prendas
              .map((p) => codigoLinea.get(p.idLineaProduccion ?? 0))
              .filter((c): c is string => !!c),
          ),
        ],
        prendas: r.prendas.reduce((s, p) => s + p.cantidad, 0),
      })),
      permisos,
    };
  }

  // ── Hojas de ruta (la ruta HTTP sigue siendo hojas-viajeras) ────────────────────────────────────────────────────────

  /** Por códigos, o todas las OP cargadas un día (la tanda del planificador). */
  async hojas(
    params: { codigos?: string[]; cargadasEl?: string },
    actor: Actor,
  ) {
    const pedidos = (params.codigos ?? []).map((c) => c.trim().toUpperCase());
    if (!params.cargadasEl && pedidos.length === 0)
      throw new BadRequestException('Indicá las órdenes o el día de carga');
    const claves = pedidos.map((c) => ({ codigo: c, p: parsearCodigoOp(c) }));
    const invalidos = claves.filter((c) => !c.p).map((c) => c.codigo);
    const validos = claves.filter((c) => c.p);
    if (!params.cargadasEl && validos.length === 0)
      throw new BadRequestException(
        `Códigos de OP inválidos: ${invalidos.join(', ')}`,
      );

    const ordenes = await this.prisma.ordenProduccion.findMany({
      where: {
        idEmpresa: actor.idEmpresa,
        ...(params.cargadasEl
          ? { creadoEn: rangoDeDiasGT(params.cargadasEl, params.cargadasEl) }
          : {
              OR: validos.map((c) => ({
                anio: c.p!.anio,
                correlativo: c.p!.correlativo,
              })),
            }),
      },
      include: {
        ...INCLUDE_ORDEN,
        lineasProduccion: {
          include: INCLUDE_LINEA,
          orderBy: { idLineaProduccion: 'asc' },
        },
      },
      orderBy: [{ anio: 'asc' }, { correlativo: 'asc' }],
      take: MAX_HOJAS + 1,
    });
    const secuencia = await cargarSecuencia(this.prisma);
    const halladas = new Set(ordenes.map((o) => `${o.anio}:${o.correlativo}`));
    return {
      truncado: ordenes.length > MAX_HOJAS,
      maximo: MAX_HOJAS,
      noEncontradas: params.cargadasEl
        ? []
        : [
            ...invalidos,
            ...validos
              .filter((c) => !halladas.has(`${c.p!.anio}:${c.p!.correlativo}`))
              .map((c) => c.codigo),
          ],
      ordenes: ordenes.slice(0, MAX_HOJAS).map((o) => ({
        ...ordenResumen(o),
        fechaRecibido: o.fechaRecibido,
        fechaCompromiso: o.fechaCompromiso,
        items: o.lineasProduccion.map((l) => ({
          ...this.itemBase(l),
          estaciones: (l.ruta?.estaciones ?? []).map(
            (e) => secuencia.estaciones.get(e.idEstacion)?.codigo ?? '',
          ),
        })),
      })),
    };
  }
}

function ordenResumen(orden: {
  codigo: string;
  ordenCompra: string | null;
  cliente: { nombre: string } | null;
}) {
  return {
    codigo: orden.codigo,
    ordenCompra: orden.ordenCompra,
    cliente: orden.cliente?.nombre ?? null,
  };
}
