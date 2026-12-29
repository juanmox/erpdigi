import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { rangoDeDiasGT } from '../../common/dia-guatemala';
import {
  codigoBulto,
  codigoContenedor,
  codigoLinea,
  codigoNivel,
  CodigoMes,
  nombreContenedor,
  parsearCodigoMes,
} from '../../common/mes-codigos';
import {
  asignarLinea,
  etiquetasDeReglas,
  banderasDe,
  evaluarCarga,
  lineasEnUso,
  momentoDeAsignar,
} from '../../common/mes-planta';
import {
  evaluarIngreso,
  evaluarSalida,
  pideConfirmacion,
  preseleccionar,
} from '../../common/mes-secuencia';
import { semanaDeEntrega } from '../../common/mes-semana';
import { nombreDeRuta } from '../../common/mes-catalogos';
import { Pista, pistaDeEstacion } from '../../common/mes-pistas';
import { sumarTelas, telasDeItem } from '../../common/mes-tela';
import { parsearCodigoOp } from '../../common/op-codigo';
import { mensajeOpNoEncontrada } from '../../common/op-otra-empresa';
import { PrismaService } from '../../prisma/prisma.service';
import { MesAccesoService } from './mes-acceso.service';
import {
  BultoVista,
  bultosVivos,
  CatalogoSecuencia,
  cantidadDeLinea,
  cargarLineasPlanta,
  cargarSecuencia,
  INCLUDE_LINEA,
  LineaMes,
  rutaDeLinea,
  tallasDeLinea,
  vistaBultos,
  vistaBultosTodas,
  tieneCorte,
} from './mes-datos';

const MAX_HOJAS = 200;

interface Actor {
  idUsuario: number;
  idEmpresa: number;
  /** Tiene `produccion.estacion.todas`: escanea en cualquier estación. */
  estacionesTodas?: boolean;
}

type LineasPlanta = Awaited<ReturnType<typeof cargarLineasPlanta>>;
type EstacionSecuencia = NonNullable<
  ReturnType<CatalogoSecuencia['estaciones']['get']>
>;

/** Desde dónde se lee: hace falta para evaluar cada bulto. */
interface Lugar {
  estacion: EstacionSecuencia;
  accion: 'INGRESO' | 'SALIDA';
  secuencia: CatalogoSecuencia;
  lineas: LineasPlanta;
  contenedor: { idContenedor: number; nombre: string } | null;
}

export interface PermisosMes {
  capturar: boolean;
  corregir: boolean;
}

const INCLUDE_ORDEN = {
  cliente: { select: { nombre: true } },
} as const;

/** El ítem más las telas de la receta de su producto (solo para la hoja de ruta). */
const INCLUDE_LINEA_CON_TELA = {
  ...INCLUDE_LINEA,
  producto: {
    select: {
      ...INCLUDE_LINEA.producto.select,
      desarrolloRef: {
        select: {
          insumos: {
            where: { insumo: { categoria: { nombre: 'Telas' } } },
            select: {
              consumo: true,
              insumo: {
                select: {
                  codigo: true,
                  descripcion: true,
                  unidad: { select: { nombre: true } },
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

@Injectable()
export class MesConsultasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: MesAccesoService,
  ) {}

  async catalogos(idEmpresa: number, actor: Actor) {
    const [estaciones, rutas, areas, lineas, estilos] = await Promise.all([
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
      cargarLineasPlanta(this.prisma),
      this.prisma.estilo.findMany({
        select: { idEstilo: true, nombre: true },
      }),
    ]);
    const nombreEstilo = new Map(estilos.map((e) => [e.idEstilo, e.nombre]));
    return {
      estaciones,
      lineas: lineas.map((l) => {
        const reglas = l.reglas.map((r) => ({
          estilo: nombreEstilo.get(r.idEstilo) ?? '',
          deporte: r.deporte,
        }));
        return {
          idLineaPlanta: l.idLineaPlanta,
          numero: l.numero,
          nombre: l.nombre,
          activa: l.activa,
          estilos: etiquetasDeReglas(reglas),
          reglas,
        };
      }),
      lineasEnUso: lineasEnUso(lineas),
      // Con el escaneo por estación prendido, Escanear ofrece solo las suyas (null = todas).
      acceso: await this.acceso.resumen(actor, estaciones),
      rutas: rutas.map((r) => ({
        idRuta: r.idRuta,
        numero: r.numero,
        nombre: nombreDeRuta(r),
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
    idContenedor?: number,
  ) {
    const codigo = parsearCodigoMes(texto);
    if (!codigo)
      throw new NotFoundException(`No reconozco el código "${texto.trim()}"`);
    // La estación elegida (o leída por su QR) tiene que ser una de las suyas.
    await this.acceso.exigir(idEstacion, actor);

    if (codigo.tipo === 'ESTACION') {
      const estacion = await this.prisma.estacion.findFirst({
        where: { codigo: codigo.codigo, activa: true },
      });
      if (!estacion)
        throw new NotFoundException(`No existe la estación ${codigo.codigo}`);
      await this.acceso.exigir(estacion.idEstacion, actor);
      return { tipo: 'ESTACION' as const, estacion };
    }
    if (codigo.tipo === 'NIVEL') return this.leerNivel(codigo, actor);
    if (codigo.tipo === 'LINEA') return this.leerLinea(codigo, actor);

    const secuencia = await cargarSecuencia(this.prisma);
    const estacion =
      idEstacion === undefined
        ? undefined
        : secuencia.estaciones.get(idEstacion);
    if (idEstacion !== undefined && !estacion)
      throw new BadRequestException('Esa estación no existe');
    const lineas = await cargarLineasPlanta(this.prisma);
    const activo = idContenedor
      ? await this.prisma.contenedor.findFirst({
          where: { idContenedor, activo: true },
        })
      : null;
    const lugar: Lugar | null = estacion
      ? {
          estacion,
          accion,
          secuencia,
          lineas,
          contenedor: activo
            ? {
                idContenedor: activo.idContenedor,
                nombre: nombreContenedor(activo.tipo, activo.numero),
              }
            : null,
        }
      : null;
    // Un tote o unipack se puede consultar sin estación; lo demás, no.
    if (codigo.tipo === 'CONTENEDOR')
      return this.leerContenedor(codigo, lugar, secuencia, actor);
    if (!lugar) throw new BadRequestException('Elegí primero la estación');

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
      const pista = bulto.pista as Pista;
      const vista = vistaBultos(bulto.linea, pista);
      const elegido = vista.bultos.find((b) => b.idBulto === bulto.idBulto)!;
      return {
        tipo: 'BULTO' as const,
        orden: ordenResumen(bulto.linea.ordenProduccion),
        items: [
          this.itemParaMover(
            bulto.linea,
            [elegido],
            vista.descuadre,
            lugar,
            pista,
          ),
        ],
      };
    }

    const orden = await this.buscarOrden(codigo.codigo, actor);
    return {
      tipo: 'OP' as const,
      orden: ordenResumen(orden),
      items: orden.lineasProduccion.map((linea) => {
        // En Corte se trabaja la pista de la tela; en el resto, la principal.
        const pista = pistaDeEstacion(
          lugar.estacion.idEstacion,
          lugar.secuencia.estaciones,
          tieneCorte(linea),
        );
        const vista = vistaBultos(linea, pista);
        return this.itemParaMover(
          linea,
          vista.bultos,
          vista.descuadre,
          lugar,
          pista,
        );
      }),
    };
  }

  private itemParaMover(
    linea: LineaMes,
    bultos: BultoVista[],
    descuadre: number,
    lugar: Lugar,
    pista: Pista = 'PRINCIPAL',
  ) {
    const { estacion, accion, secuencia, lineas, contenedor } = lugar;
    const evaluaciones = bultos.map(
      (b) =>
        (contenedor
          ? evaluarCarga(
              accion,
              { ...b, idContenedor: b.contenedor?.idContenedor ?? null },
              estacion.idEstacion,
              contenedor,
            )
          : null) ??
        (accion === 'SALIDA'
          ? evaluarSalida(b, estacion)
          : evaluarIngreso(
              b,
              estacion,
              rutaDeLinea(linea, secuencia.paralelas, pista),
              secuencia,
            )),
    );
    const marcados = preseleccionar(evaluaciones);
    // La línea se elige solo al salir de Supermercado o entrar a una de líneas.
    const eligeLinea =
      momentoDeAsignar(
        accion,
        banderasDe(estacion.idEstacion, secuencia.estaciones),
      ) && lineasEnUso(lineas);
    const asignaciones = bultos.map((b) =>
      eligeLinea ? asignarLinea(b.idLineaPlanta, linea.producto, lineas) : null,
    );
    const automatica = asignaciones.find((a) => a?.tipo === 'AUTOMATICA');
    const pregunta = asignaciones.find((a) => a?.tipo === 'PREGUNTAR');
    return {
      ...this.itemBase(linea),
      descuadre,
      eligeLinea,
      lineaAutomatica: automatica?.idLineaPlanta ?? null,
      opcionesLinea: pregunta?.opciones ?? null,
      bultos: bultos.map((b, i) => ({
        ...this.bultoSalida(b, secuencia),
        nivel: evaluaciones[i].nivel,
        mensaje: evaluaciones[i].mensaje,
        pideConfirmar: pideConfirmacion(evaluaciones[i]),
        pideLinea: asignaciones[i]?.tipo === 'PREGUNTAR',
        preseleccionado: marcados[i],
      })),
    };
  }

  // ── Totes, unipacks y niveles de rack ─────────────────────────────────────

  private async leerContenedor(
    codigo: Extract<CodigoMes, { tipo: 'CONTENEDOR' }>,
    lugar: Lugar | null,
    secuencia: CatalogoSecuencia,
    actor: Actor,
  ) {
    const c = await this.prisma.contenedor.findUnique({
      where: {
        tipo_numero: { tipo: codigo.contenedor, numero: codigo.numero },
      },
      include: {
        nivel: { include: { rack: { select: { codigo: true } } } },
        contenido: {
          where: { hasta: null },
          select: {
            bulto: {
              select: {
                idBulto: true,
                idEmpresa: true,
                idLineaProduccion: true,
              },
            },
          },
        },
      },
    });
    const nombre = nombreContenedor(codigo.contenedor, codigo.numero);
    if (!c || !c.activo)
      throw new NotFoundException(`No existe el ${nombre.toLowerCase()}`);

    const propios = c.contenido
      .map((x) => x.bulto)
      .filter((b) => b.idEmpresa === actor.idEmpresa);
    const ids = new Set(propios.map((b) => b.idBulto));
    const lineas = await this.prisma.lineaProduccion.findMany({
      where: {
        idLineaProduccion: {
          in: [...new Set(propios.map((b) => b.idLineaProduccion))],
        },
      },
      include: {
        ...INCLUDE_LINEA,
        ordenProduccion: { select: { codigo: true } },
      },
      orderBy: { idLineaProduccion: 'asc' },
    });
    const dentro = lineas.map((linea) => {
      const vista = vistaBultosTodas(linea);
      return {
        linea,
        descuadre: vista.descuadre,
        bultos: vista.bultos.filter(
          (b) => b.idBulto !== null && ids.has(b.idBulto),
        ),
      };
    });
    const banderas = lugar
      ? banderasDe(lugar.estacion.idEstacion, secuencia.estaciones)
      : null;
    return {
      tipo: 'CONTENEDOR' as const,
      contenedor: {
        idContenedor: c.idContenedor,
        tipo: codigo.contenedor,
        numero: c.numero,
        codigo: codigoContenedor(c.tipo, c.numero),
        nombre,
        ubicacion: c.nivel
          ? {
              rack: c.nivel.rack.codigo,
              nivel: c.nivel.numero,
              codigo: codigoNivel(c.nivel.rack.codigo, c.nivel.numero),
            }
          : null,
      },
      /** Si en la estación elegida se puede seguir cargando. */
      aplicaAqui: !!(codigo.contenedor === 'TOTE'
        ? banderas?.usaTote
        : codigo.contenedor === 'ROLLO'
          ? banderas?.usaRollo
          : banderas?.usaUnipack),
      otraEmpresa: c.contenido.length - propios.length,
      contenido: dentro.flatMap((d) =>
        d.bultos.map((b) => ({
          codigo: codigoBulto(b.idBulto!),
          op: d.linea.ordenProduccion.codigo,
          codigoLine: d.linea.codigoLine,
          producto: d.linea.producto.codigo,
          cantidad: b.cantidad,
          unidad: cantidadDeLinea(d.linea).unidad,
          estado: b.estado,
          estacion:
            b.idEstacion === null
              ? null
              : (secuencia.estaciones.get(b.idEstacion)?.nombre ?? null),
        })),
      ),
      items: lugar
        ? dentro.map((d) =>
            // Leer el contenedor mueve su contenido: se evalúa sin él activo.
            this.itemParaMover(
              d.linea,
              d.bultos,
              d.descuadre,
              { ...lugar, contenedor: null },
              d.bultos[0]?.pista ?? 'PRINCIPAL',
            ),
          )
        : [],
    };
  }

  private async leerNivel(
    codigo: Extract<CodigoMes, { tipo: 'NIVEL' }>,
    actor: Actor,
  ) {
    const nivel = await this.prisma.rackNivel.findFirst({
      where: {
        numero: codigo.numero,
        activo: true,
        rack: { codigo: codigo.rack, activo: true },
      },
      include: {
        rack: { include: { estacion: { select: { nombre: true } } } },
        contenedores: {
          where: { activo: true },
          orderBy: { numero: 'asc' },
          include: {
            _count: {
              select: {
                contenido: {
                  where: {
                    hasta: null,
                    bulto: { idEmpresa: actor.idEmpresa },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!nivel)
      throw new NotFoundException(
        `No existe el nivel ${codigo.numero} del rack ${codigo.rack}`,
      );
    return {
      tipo: 'NIVEL' as const,
      nivel: {
        idRackNivel: nivel.idRackNivel,
        codigo: codigoNivel(nivel.rack.codigo, nivel.numero),
        rack: nivel.rack.codigo,
        numero: nivel.numero,
        estacion: nivel.rack.estacion.nombre,
      },
      totes: nivel.contenedores.map((t) => ({
        numero: t.numero,
        bultos: t._count.contenido,
      })),
    };
  }

  /**
   * Una línea de la planta (QR LN5): quién es y qué lleva en proceso. En
   * Escanear queda activa y lo que se lea después se le asigna.
   */
  private async leerLinea(
    codigo: Extract<CodigoMes, { tipo: 'LINEA' }>,
    actor: Actor,
  ) {
    const linea = await this.prisma.lineaPlanta.findUnique({
      where: { numero: codigo.numero },
      include: { estilos: { include: { estilo: true, deporte: true } } },
    });
    if (!linea)
      throw new NotFoundException(
        `No existe la línea ${codigo.numero} de la planta`,
      );
    if (!linea.activa)
      throw new NotFoundException(
        `La línea ${codigo.numero} está retirada: ya no se le asigna nada`,
      );
    const [secuencia, bultos] = await Promise.all([
      cargarSecuencia(this.prisma),
      this.prisma.bulto.findMany({
        where: {
          idEmpresa: actor.idEmpresa,
          idLineaPlanta: linea.idLineaPlanta,
          estado: 'EN_PROCESO',
        },
        include: {
          linea: {
            include: {
              ...INCLUDE_LINEA,
              ordenProduccion: { select: { codigo: true } },
            },
          },
        },
      }),
    ]);
    const reglas = linea.estilos.map((e) => ({
      estilo: e.estilo.nombre,
      deporte: e.deporte?.nombre ?? null,
    }));
    const porEstacion = new Map<string, number>();
    const ordenes = new Set<string>();
    let piezas = 0;
    let yardas = 0;
    for (const b of bultos) {
      ordenes.add(b.linea.ordenProduccion.codigo);
      const nombre =
        (b.idEstacion === null
          ? null
          : secuencia.estaciones.get(b.idEstacion)?.nombre) ?? 'Sin estación';
      porEstacion.set(nombre, (porEstacion.get(nombre) ?? 0) + 1);
      if (cantidadDeLinea(b.linea).unidad === 'yd') yardas += b.cantidad;
      else piezas += b.cantidad;
    }
    return {
      tipo: 'LINEA' as const,
      linea: {
        idLineaPlanta: linea.idLineaPlanta,
        numero: linea.numero,
        codigo: codigoLinea(linea.numero),
        nombre: linea.nombre,
        estilos: etiquetasDeReglas(reglas),
        reglas,
      },
      enProceso: {
        bultos: bultos.length,
        ordenes: ordenes.size,
        piezas,
        yardas,
        porEstacion: [...porEstacion.entries()].map(([estacion, n]) => ({
          estacion,
          bultos: n,
        })),
      },
    };
  }

  private itemBase(linea: LineaMes) {
    return {
      idLinea: linea.idLineaProduccion,
      codigoLine: linea.codigoLine,
      producto: linea.producto.codigo,
      descripcion: linea.producto.descripcion,
      estilo: linea.producto.estilo?.nombre ?? null,
      deporte: linea.producto.deporte,
      tallas: tallasDeLinea(linea),
      ...cantidadDeLinea(linea),
      ruta: linea.ruta
        ? {
            numero: linea.ruta.numero,
            nombre: nombreDeRuta(linea.ruta),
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
      pista: b.pista,
      idEstacionRuta: b.idEstacionRuta,
      desde: b.desde,
      codigoOrigen:
        b.idBultoOrigen === null ? null : codigoBulto(b.idBultoOrigen),
      idLineaPlanta: b.idLineaPlanta,
      lineaPlanta: b.lineaPlanta?.numero ?? null,
      contenedor: b.contenedor,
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
        const vista = vistaBultosTodas(linea);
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
          include: INCLUDE_LINEA_CON_TELA,
          orderBy: { idLineaProduccion: 'asc' },
        },
      },
      orderBy: [{ anio: 'asc' }, { correlativo: 'asc' }],
      take: MAX_HOJAS + 1,
    });
    const secuencia = await cargarSecuencia(this.prisma);
    const configuracion = await this.prisma.configuracionMes.findFirst();
    const halladas = new Set(ordenes.map((o) => `${o.anio}:${o.correlativo}`));
    return {
      colorSemana: configuracion?.hojaColorSemana ?? false,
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
      ordenes: ordenes.slice(0, MAX_HOJAS).map((o) => {
        const items = o.lineasProduccion.map((l) => {
          const { cantidad, unidad } = cantidadDeLinea(l);
          return {
            ...this.itemBase(l),
            lineasPlanta: [
              ...new Set(
                bultosVivos(l.bultos).flatMap((b) =>
                  b.lineaPlanta ? [b.lineaPlanta.numero] : [],
                ),
              ),
            ].sort((a, b) => a - b),
            estaciones: (l.ruta?.estaciones ?? []).map(
              (e) => secuencia.estaciones.get(e.idEstacion)?.codigo ?? '',
            ),
            // null: un servicio por yardas no lleva tela. []: la receta no la tiene.
            telas:
              unidad === 'yd'
                ? null
                : telasDeItem(
                    l.producto.desarrolloRef.insumos.map((i) => ({
                      codigo: i.insumo.codigo,
                      descripcion: i.insumo.descripcion,
                      unidad: i.insumo.unidad.nombre,
                      consumo: Number(i.consumo),
                    })),
                    cantidad,
                  ),
          };
        });
        // La más próxima de sus ítems; si no traen, la de la orden.
        const fechas = o.lineasProduccion
          .flatMap((l) => (l.fechaCliente ? [l.fechaCliente.getTime()] : []))
          .sort((a, b) => a - b);
        const fechaEntrega = fechas.length
          ? new Date(fechas[0])
          : o.fechaCompromiso;
        return {
          ...ordenResumen(o),
          fechaRecibido: o.fechaRecibido,
          fechaCompromiso: o.fechaCompromiso,
          fechaEntrega,
          semana: semanaDeEntrega(fechaEntrega),
          items,
          telaTotal: sumarTelas(items.flatMap((i) => i.telas ?? [])),
          itemsSinTela: items.filter((i) => i.telas?.length === 0).length,
        };
      }),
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
