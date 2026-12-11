import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  codigoContenedor,
  codigoNivel,
  nombreContenedor,
} from '../../common/mes-codigos';
import { banderasDe } from '../../common/mes-planta';
import { COLORES_SEMANA } from '../../common/mes-semana';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  AgregarNivelesDto,
  CrearContenedoresDto,
  CrearRackDto,
  EditarLineaPlantaDto,
  EditarRackDto,
} from './dto/configuracion.dto';

interface Actor {
  idUsuario: number;
  idEmpresa: number;
}

/** Lo que todavía está en planta. */
const EN_PLANTA = ['EN_PROCESO', 'TERMINADO'];

/**
 * Líneas de producción, racks, totes y unipacks. Son de la planta, que comparten
 * las dos empresas, igual que las estaciones. "Quitar" borra lo que nunca se usó
 * y retira (activo = false) lo que ya tiene historia.
 */
@Injectable()
export class MesConfiguracionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private async anotar(
    actor: Actor,
    entidad: string,
    id: number,
    accion: 'CREATE' | 'UPDATE' | 'DELETE',
    que: string,
    cambios?: string,
  ) {
    await this.auditoria.registrar({
      idUsuario: actor.idUsuario,
      idEmpresa: actor.idEmpresa,
      entidad,
      idEntidad: String(id),
      accion,
      datosNuevos: { que, cambios: cambios ?? null },
    });
  }

  // ── Hoja de ruta ──────────────────────────────────────────────────────────

  async hojaRuta() {
    const c = await this.prisma.configuracionMes.findFirst();
    return {
      colorSemana: c?.hojaColorSemana ?? false,
      colores: COLORES_SEMANA,
    };
  }

  async editarHojaRuta(colorSemana: boolean, actor: Actor) {
    const antes = await this.hojaRuta();
    if (antes.colorSemana === colorSemana) return { modificado: false };
    await this.prisma.configuracionMes.upsert({
      where: { idConfiguracion: 1 },
      update: { hojaColorSemana: colorSemana },
      create: { idConfiguracion: 1, hojaColorSemana: colorSemana },
    });
    await this.anotar(
      actor,
      'produccion.configuracion',
      1,
      'UPDATE',
      colorSemana
        ? 'puso a color la semana de la hoja de ruta'
        : 'puso sin color la semana de la hoja de ruta',
    );
    return { modificado: true };
  }

  // ── Líneas ────────────────────────────────────────────────────────────────

  async lineas() {
    const [lineas, estilos, enProceso] = await Promise.all([
      this.prisma.lineaPlanta.findMany({
        orderBy: { numero: 'asc' },
        include: {
          estilos: {
            include: { estilo: { select: { nombre: true } } },
            orderBy: { estilo: { nombre: 'asc' } },
          },
          _count: { select: { bultos: true, movimientos: true, antes: true } },
        },
      }),
      // Solo los estilos que algún producto usa (más los que ya estén puestos).
      this.prisma.estilo.findMany({
        where: {
          OR: [
            { activo: true, productos: { some: {} } },
            { lineasPlanta: { some: {} } },
          ],
        },
        orderBy: { nombre: 'asc' },
        select: { idEstilo: true, nombre: true },
      }),
      this.prisma.bulto.groupBy({
        by: ['idLineaPlanta'],
        where: await this.enEstacionesDeLinea(),
        _count: true,
      }),
    ]);
    const bultos = new Map(enProceso.map((g) => [g.idLineaPlanta, g._count]));
    const conLinea = new Set(
      lineas
        .filter((l) => l.activa)
        .flatMap((l) => l.estilos.map((e) => e.idEstilo)),
    );
    return {
      lineas: lineas.map((l) => ({
        idLineaPlanta: l.idLineaPlanta,
        numero: l.numero,
        nombre: l.nombre,
        activa: l.activa,
        estilos: l.estilos.map((e) => ({
          idEstilo: e.idEstilo,
          nombre: e.estilo.nombre,
        })),
        enProceso: bultos.get(l.idLineaPlanta) ?? 0,
        usada: l._count.bultos + l._count.movimientos + l._count.antes > 0,
      })),
      estilos,
      // Sus ítems siempre van a preguntar la línea.
      estilosSinLinea:
        conLinea.size === 0
          ? []
          : estilos
              .filter((e) => !conLinea.has(e.idEstilo))
              .map((e) => e.nombre),
    };
  }

  /** Bultos en una estación de líneas, o recién salidos de Supermercado hacia ella. */
  private async enEstacionesDeLinea(): Promise<Prisma.BultoWhereInput> {
    const estaciones = await this.prisma.estacion.findMany();
    const mapa = new Map(estaciones.map((e) => [e.idEstacion, e]));
    const ids = estaciones
      .map((e) => e.idEstacion)
      .filter((id) => {
        const b = banderasDe(id, mapa);
        return b.usaLinea || b.asignaLinea;
      });
    return { estado: { in: EN_PLANTA }, idEstacion: { in: ids } };
  }

  async crearLinea(actor: Actor) {
    const { _max } = await this.prisma.lineaPlanta.aggregate({
      _max: { numero: true },
    });
    const numero = (_max.numero ?? 0) + 1;
    const l = await this.prisma.lineaPlanta
      .create({ data: { numero } })
      .catch(repetido(`Ya existe la línea ${numero}`));
    await this.anotar(
      actor,
      'produccion.linea_planta',
      l.idLineaPlanta,
      'CREATE',
      `agregó la línea ${numero}`,
    );
    return { idLineaPlanta: l.idLineaPlanta, numero };
  }

  async editarLinea(id: number, dto: EditarLineaPlantaDto, actor: Actor) {
    const linea = await this.prisma.lineaPlanta.findUnique({
      where: { idLineaPlanta: id },
      include: { estilos: { include: { estilo: true } } },
    });
    if (!linea) throw new NotFoundException('No existe esa línea');
    if (dto.activa === false && linea.activa)
      await this.exigirLibre(id, linea.numero);

    const cambios: string[] = [];
    if (dto.nombre !== undefined && dto.nombre !== linea.nombre)
      cambios.push(`nombre: ${linea.nombre ?? '—'} → ${dto.nombre ?? '—'}`);
    if (dto.activa !== undefined && dto.activa !== linea.activa)
      cambios.push(dto.activa ? 'reactivada' : 'retirada');
    let estilos: number[] | undefined;
    if (dto.estilos !== undefined) {
      const pedidos = [...new Set(dto.estilos)];
      const nombres = await this.prisma.estilo.findMany({
        where: { idEstilo: { in: pedidos } },
        select: { nombre: true },
        orderBy: { nombre: 'asc' },
      });
      if (nombres.length !== pedidos.length)
        throw new BadRequestException('Alguno de los estilos no existe');
      const antes = linea.estilos
        .map((e) => e.estilo.nombre)
        .sort()
        .join(', ');
      const despues = nombres.map((n) => n.nombre).join(', ');
      if (antes !== despues) {
        estilos = pedidos;
        cambios.push(
          `estilos: ${antes || 'ninguno'} → ${despues || 'ninguno'}`,
        );
      }
    }
    if (cambios.length === 0) return { modificado: false };

    await this.prisma.$transaction(async (tx) => {
      await tx.lineaPlanta.update({
        where: { idLineaPlanta: id },
        data: {
          ...(dto.nombre === undefined ? {} : { nombre: dto.nombre }),
          ...(dto.activa === undefined ? {} : { activa: dto.activa }),
        },
      });
      if (estilos) {
        await tx.lineaPlantaEstilo.deleteMany({
          where: { idLineaPlanta: id },
        });
        await tx.lineaPlantaEstilo.createMany({
          data: estilos.map((idEstilo) => ({ idLineaPlanta: id, idEstilo })),
        });
      }
    });
    await this.anotar(
      actor,
      'produccion.linea_planta',
      id,
      'UPDATE',
      `cambió la línea ${linea.numero}`,
      cambios.join(' · '),
    );
    return { modificado: true };
  }

  private async exigirLibre(id: number, numero: number) {
    const bultos = await this.prisma.bulto.findMany({
      where: { ...(await this.enEstacionesDeLinea()), idLineaPlanta: id },
      select: {
        linea: { select: { ordenProduccion: { select: { codigo: true } } } },
      },
    });
    if (bultos.length === 0) return;
    const ops = [
      ...new Set(bultos.map((b) => b.linea.ordenProduccion.codigo)),
    ].sort();
    throw new ConflictException(
      `La línea ${numero} tiene ${bultos.length} bulto(s) en proceso (${ops.slice(0, 5).join(', ')}${ops.length > 5 ? '…' : ''}). Pasalos a otra línea antes de quitarla.`,
    );
  }

  /** Borra la que nunca se usó; la que tiene historia se retira. */
  async quitarLinea(id: number, actor: Actor) {
    const linea = await this.prisma.lineaPlanta.findUnique({
      where: { idLineaPlanta: id },
      include: {
        _count: { select: { bultos: true, movimientos: true, antes: true } },
      },
    });
    if (!linea) throw new NotFoundException('No existe esa línea');
    await this.exigirLibre(id, linea.numero);
    const usada =
      linea._count.bultos + linea._count.movimientos + linea._count.antes > 0;
    if (usada)
      await this.prisma.lineaPlanta.update({
        where: { idLineaPlanta: id },
        data: { activa: false },
      });
    else await this.prisma.lineaPlanta.delete({ where: { idLineaPlanta: id } });
    await this.anotar(
      actor,
      'produccion.linea_planta',
      id,
      usada ? 'UPDATE' : 'DELETE',
      `${usada ? 'retiró' : 'eliminó'} la línea ${linea.numero}`,
    );
    return { eliminada: !usada };
  }

  // ── Racks y niveles ───────────────────────────────────────────────────────

  async contenedores() {
    const [racks, contenedores, estaciones] = await Promise.all([
      this.prisma.rack.findMany({
        orderBy: { codigo: 'asc' },
        include: {
          estacion: { select: { nombre: true } },
          niveles: {
            orderBy: { numero: 'asc' },
            include: {
              contenedores: {
                orderBy: { numero: 'asc' },
                select: { numero: true },
              },
            },
          },
        },
      }),
      this.prisma.contenedor.findMany({
        orderBy: [{ tipo: 'asc' }, { numero: 'asc' }],
        include: {
          nivel: { include: { rack: { select: { codigo: true } } } },
          contenido: { where: { hasta: null }, select: { idBulto: true } },
          _count: { select: { contenido: true } },
        },
      }),
      this.prisma.estacion.findMany({
        where: { activa: true, usaTote: true },
        orderBy: { orden: 'asc' },
        select: { idEstacion: true, nombre: true },
      }),
    ]);
    return {
      estaciones,
      racks: racks.map((r) => ({
        idRack: r.idRack,
        codigo: r.codigo,
        nombre: r.nombre,
        idEstacion: r.idEstacion,
        estacion: r.estacion.nombre,
        niveles: r.niveles.map((n) => ({
          idRackNivel: n.idRackNivel,
          numero: n.numero,
          codigo: codigoNivel(r.codigo, n.numero),
          totes: n.contenedores.map((c) => c.numero),
        })),
      })),
      contenedores: contenedores.map((c) => ({
        idContenedor: c.idContenedor,
        tipo: c.tipo,
        numero: c.numero,
        codigo: codigoContenedor(c.tipo, c.numero),
        activo: c.activo,
        ubicacion: c.nivel
          ? { rack: c.nivel.rack.codigo, nivel: c.nivel.numero }
          : null,
        bultos: c.contenido.length,
        usado: c._count.contenido > 0,
      })),
    };
  }

  async crearRack(dto: CrearRackDto, actor: Actor) {
    const estacion = await this.prisma.estacion.findFirst({
      where: { idEstacion: dto.idEstacion, activa: true, usaTote: true },
    });
    if (!estacion)
      throw new BadRequestException('En esa estación no se usan racks');
    const rack = await this.prisma.rack
      .create({
        data: {
          codigo: dto.codigo,
          nombre: dto.nombre ?? null,
          idEstacion: dto.idEstacion,
          niveles: {
            create: Array.from({ length: dto.niveles }, (_, i) => ({
              numero: i + 1,
            })),
          },
        },
      })
      .catch(repetido(`Ya existe el rack ${dto.codigo}`));
    await this.anotar(
      actor,
      'produccion.rack',
      rack.idRack,
      'CREATE',
      `agregó el rack ${dto.codigo} en ${estacion.nombre} con ${dto.niveles} nivel(es)`,
    );
    return { idRack: rack.idRack };
  }

  async editarRack(id: number, dto: EditarRackDto, actor: Actor) {
    const rack = await this.prisma.rack.findUnique({ where: { idRack: id } });
    if (!rack) throw new NotFoundException('No existe ese rack');
    const nombre = dto.nombre ?? null;
    if (nombre === rack.nombre) return { modificado: false };
    await this.prisma.rack.update({ where: { idRack: id }, data: { nombre } });
    await this.anotar(
      actor,
      'produccion.rack',
      id,
      'UPDATE',
      `cambió el nombre del rack ${rack.codigo}`,
      `${rack.nombre ?? '—'} → ${nombre ?? '—'}`,
    );
    return { modificado: true };
  }

  async quitarRack(id: number, actor: Actor) {
    const rack = await this.prisma.rack.findUnique({
      where: { idRack: id },
      include: { niveles: { include: { contenedores: true } } },
    });
    if (!rack) throw new NotFoundException('No existe ese rack');
    const totes = rack.niveles.flatMap((n) => n.contenedores);
    if (totes.length > 0)
      throw new ConflictException(
        `El rack ${rack.codigo} tiene ${totes.length} tote(s). Sacalos antes de quitarlo.`,
      );
    await this.prisma.rack.delete({ where: { idRack: id } });
    await this.anotar(
      actor,
      'produccion.rack',
      id,
      'DELETE',
      `eliminó el rack ${rack.codigo}`,
    );
    return { eliminado: true };
  }

  async agregarNiveles(id: number, dto: AgregarNivelesDto, actor: Actor) {
    const rack = await this.prisma.rack.findUnique({
      where: { idRack: id },
      include: { niveles: { select: { numero: true } } },
    });
    if (!rack) throw new NotFoundException('No existe ese rack');
    const desde = Math.max(0, ...rack.niveles.map((n) => n.numero));
    if (desde + dto.cantidad > 99)
      throw new BadRequestException('Un rack llega hasta el nivel 99');
    await this.prisma.rackNivel.createMany({
      data: Array.from({ length: dto.cantidad }, (_, i) => ({
        idRack: id,
        numero: desde + i + 1,
      })),
    });
    await this.anotar(
      actor,
      'produccion.rack',
      id,
      'UPDATE',
      `agregó ${dto.cantidad} nivel(es) al rack ${rack.codigo}`,
    );
    return { agregados: dto.cantidad };
  }

  async quitarNivel(id: number, actor: Actor) {
    const nivel = await this.prisma.rackNivel.findUnique({
      where: { idRackNivel: id },
      include: { rack: true, contenedores: { select: { numero: true } } },
    });
    if (!nivel) throw new NotFoundException('No existe ese nivel');
    if (nivel.contenedores.length > 0)
      throw new ConflictException(
        `El nivel ${nivel.numero} tiene ${nivel.contenedores.length} tote(s). Sacalos antes de quitarlo.`,
      );
    await this.prisma.rackNivel.delete({ where: { idRackNivel: id } });
    await this.anotar(
      actor,
      'produccion.rack',
      nivel.idRack,
      'UPDATE',
      `quitó el nivel ${nivel.numero} del rack ${nivel.rack.codigo}`,
    );
    return { eliminado: true };
  }

  // ── Totes y unipacks ──────────────────────────────────────────────────────

  async crearContenedores(dto: CrearContenedoresDto, actor: Actor) {
    const { _max } = await this.prisma.contenedor.aggregate({
      where: { tipo: dto.tipo },
      _max: { numero: true },
    });
    const desde = (_max.numero ?? 0) + 1;
    const hasta = desde + dto.cantidad - 1;
    await this.prisma.contenedor
      .createMany({
        data: Array.from({ length: dto.cantidad }, (_, i) => ({
          tipo: dto.tipo,
          numero: desde + i,
        })),
      })
      .catch(repetido('Alguien más los está creando: volvé a intentar'));
    await this.anotar(
      actor,
      'produccion.contenedor',
      desde,
      'CREATE',
      dto.cantidad === 1
        ? `agregó el ${nombreContenedor(dto.tipo, desde).toLowerCase()}`
        : `agregó ${dto.cantidad} ${dto.tipo === 'TOTE' ? 'totes' : 'unipacks'} (del ${desde} al ${hasta})`,
    );
    return { desde, hasta };
  }

  private async contenedor(id: number) {
    const c = await this.prisma.contenedor.findUnique({
      where: { idContenedor: id },
      include: { _count: { select: { contenido: true } } },
    });
    if (!c) throw new NotFoundException('No existe ese tote o unipack');
    const dentro = await this.prisma.contenedorBulto.count({
      where: { idContenedor: id, hasta: null },
    });
    return { ...c, nombre: nombreContenedor(c.tipo, c.numero), dentro };
  }

  async editarContenedor(id: number, activo: boolean, actor: Actor) {
    const c = await this.contenedor(id);
    if (c.activo === activo) return { modificado: false };
    if (!activo && c.dentro > 0)
      throw new ConflictException(
        `${c.nombre} tiene ${c.dentro} bulto(s) dentro`,
      );
    await this.prisma.contenedor.update({
      where: { idContenedor: id },
      data: { activo, ...(activo ? {} : { idRackNivel: null }) },
    });
    await this.anotar(
      actor,
      'produccion.contenedor',
      id,
      'UPDATE',
      `${activo ? 'reactivó' : 'retiró'} el ${c.nombre.toLowerCase()}`,
    );
    return { modificado: true };
  }

  async quitarContenedor(id: number, actor: Actor) {
    const c = await this.contenedor(id);
    if (c.dentro > 0)
      throw new ConflictException(
        `${c.nombre} tiene ${c.dentro} bulto(s) dentro`,
      );
    const usado = c._count.contenido > 0;
    if (usado) await this.editarContenedor(id, false, actor);
    else {
      await this.prisma.contenedor.delete({ where: { idContenedor: id } });
      await this.anotar(
        actor,
        'produccion.contenedor',
        id,
        'DELETE',
        `eliminó el ${c.nombre.toLowerCase()}`,
      );
    }
    return { eliminado: !usado };
  }

  /** Dónde está un tote. Es operación de planta, no queda en la bitácora. */
  async ubicar(id: number, idRackNivel: number | null) {
    const c = await this.contenedor(id);
    if (c.tipo !== 'TOTE' || !c.activo)
      throw new BadRequestException('Solo un tote activo va en un rack');
    let donde: string | null = null;
    if (idRackNivel !== null) {
      const nivel = await this.prisma.rackNivel.findFirst({
        where: { idRackNivel, activo: true, rack: { activo: true } },
        include: { rack: true },
      });
      if (!nivel) throw new NotFoundException('No existe ese nivel de rack');
      donde = `Rack ${nivel.rack.codigo}, nivel ${nivel.numero}`;
    }
    await this.prisma.contenedor.update({
      where: { idContenedor: id },
      data: { idRackNivel },
    });
    return { nombre: c.nombre, ubicacion: donde, bultos: c.dentro };
  }
}

function repetido(mensaje: string) {
  return (e: unknown): never => {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw new ConflictException(mensaje);
    throw e;
  };
}
