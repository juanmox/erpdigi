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
import { banderasDe, etiquetasDeReglas } from '../../common/mes-planta';
import { COLORES_SEMANA } from '../../common/mes-semana';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  AgregarNivelesDto,
  CrearContenedoresDto,
  CrearRackDto,
  EditarLineaPlantaDto,
  EditarRackDto,
  ReglaLineaDto,
} from './dto/configuracion.dto';

interface Actor {
  idUsuario: number;
  idEmpresa: number;
}

/** Lo que todavía está en planta. */
const EN_PLANTA = ['EN_PROCESO', 'TERMINADO'];

const INCLUDE_REGLAS = {
  include: {
    estilo: { select: { nombre: true } },
    deporte: { select: { nombre: true } },
  },
} as const;

const reglaTexto = (r: {
  estilo: { nombre: string };
  deporte: { nombre: string } | null;
}) => ({ estilo: r.estilo.nombre, deporte: r.deporte?.nombre ?? null });

/**
 * Líneas de producción, racks, totes y unipacks. Son de la planta, que comparten
 * las dos empresas, igual que las estaciones. "Quitar" borra lo que nunca se usó
 * y retira (activo = false) lo que ya tiene historia.
 */
const PLURAL: Record<string, string> = {
  TOTE: 'totes',
  UNIPACK: 'unipacks',
  ROLLO: 'rollos',
};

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

  // ── Escanear solo en las estaciones asignadas ─────────────────────────────

  /** El interruptor, las estaciones y las personas que escanean con lo que tienen asignado. */
  async acceso(idEmpresa: number) {
    const [config, estaciones, filas, asignaciones] = await Promise.all([
      this.prisma.configuracionMes.findFirst({
        select: { escaneoPorEstacion: true },
      }),
      this.prisma.estacion.findMany({
        where: { activa: true },
        orderBy: [{ orden: 'asc' }, { idEstacion: 'asc' }],
        select: {
          idEstacion: true,
          codigo: true,
          nombre: true,
          idEstacionPadre: true,
        },
      }),
      // Quienes pueden escanear en esta empresa (por cualquiera de sus roles activos).
      this.prisma.$queryRaw<
        {
          id_usuario: number;
          username: string;
          nombre: string;
          activo: boolean;
          todas: boolean;
        }[]
      >`
        SELECT u.id_usuario, u.username, u.nombre_completo AS nombre, u.activo,
               bool_or(p.codigo = 'produccion.estacion.todas') AS todas
          FROM core.usuarios u
          JOIN core.usuario_empresa_rol uer ON uer.id_usuario = u.id_usuario
           AND uer.id_empresa = ${idEmpresa} AND uer.activo
          JOIN core.rol_permisos rp ON rp.id_rol = uer.id_rol
          JOIN core.permisos p ON p.id_permiso = rp.id_permiso
         WHERE u.id_usuario IN (
                 SELECT uer2.id_usuario
                   FROM core.usuario_empresa_rol uer2
                   JOIN core.rol_permisos rp2 ON rp2.id_rol = uer2.id_rol
                   JOIN core.permisos p2 ON p2.id_permiso = rp2.id_permiso
                  WHERE uer2.id_empresa = ${idEmpresa} AND uer2.activo
                    AND p2.codigo = 'produccion.movimiento.capturar')
           AND p.codigo IN ('produccion.estacion.todas', 'produccion.movimiento.capturar')
         GROUP BY u.id_usuario, u.username, u.nombre_completo, u.activo
         ORDER BY u.username`,
      this.prisma.usuarioEstacion.findMany({
        select: { idUsuario: true, idEstacion: true },
      }),
    ]);
    const de = new Map<number, number[]>();
    for (const a of asignaciones)
      de.set(a.idUsuario, [...(de.get(a.idUsuario) ?? []), a.idEstacion]);
    return {
      activo: config?.escaneoPorEstacion ?? false,
      estaciones,
      usuarios: filas.map((u) => ({
        idUsuario: u.id_usuario,
        username: u.username,
        nombre: u.nombre,
        activo: u.activo,
        todas: u.todas,
        idEstaciones: de.get(u.id_usuario) ?? [],
      })),
    };
  }

  async editarInterruptor(activo: boolean, actor: Actor) {
    const antes = await this.prisma.configuracionMes.findFirst({
      select: { escaneoPorEstacion: true },
    });
    if ((antes?.escaneoPorEstacion ?? false) === activo)
      return { modificado: false };
    await this.prisma.configuracionMes.upsert({
      where: { idConfiguracion: 1 },
      update: { escaneoPorEstacion: activo },
      create: { idConfiguracion: 1, escaneoPorEstacion: activo },
    });
    await this.anotar(
      actor,
      'produccion.configuracion',
      1,
      'UPDATE',
      activo
        ? 'prendió el escaneo solo en las estaciones asignadas'
        : 'apagó el escaneo por estación: todos escanean en todas',
    );
    return { modificado: true };
  }

  /** Reemplaza las estaciones de una persona por el conjunto recibido. */
  async asignarEstaciones(
    idUsuario: number,
    idEstaciones: number[],
    actor: Actor,
  ) {
    const usuario = await this.prisma.$queryRaw<
      { username: string; nombre: string }[]
    >`SELECT username, nombre_completo AS nombre FROM core.usuarios WHERE id_usuario = ${idUsuario}`;
    if (usuario.length === 0)
      throw new NotFoundException('No existe esa persona');
    const ids = [...new Set(idEstaciones)];
    const validas = await this.prisma.estacion.findMany({
      where: { idEstacion: { in: ids }, activa: true },
      select: { idEstacion: true, nombre: true },
    });
    if (validas.length !== ids.length)
      throw new BadRequestException(
        'Alguna estación no existe o está retirada',
      );
    const antes = await this.prisma.usuarioEstacion.findMany({
      where: { idUsuario },
      include: { estacion: { select: { nombre: true } } },
    });
    const igual =
      antes.length === ids.length &&
      antes.every((a) => ids.includes(a.idEstacion));
    if (igual) return { modificado: false };
    await this.prisma.$transaction([
      this.prisma.usuarioEstacion.deleteMany({ where: { idUsuario } }),
      this.prisma.usuarioEstacion.createMany({
        data: ids.map((idEstacion) => ({
          idUsuario,
          idEstacion,
          creadoPor: actor.idUsuario,
        })),
      }),
    ]);
    const lista = (nombres: string[]) =>
      nombres.length > 0 ? nombres.sort().join(', ') : 'ninguna';
    await this.anotar(
      actor,
      'produccion.acceso',
      idUsuario,
      'UPDATE',
      `cambió las estaciones donde escanea ${usuario[0].username}`,
      `Antes: ${lista(antes.map((a) => a.estacion.nombre))} · Ahora: ${lista(validas.map((v) => v.nombre))}`,
    );
    return { modificado: true };
  }

  // ── Rutas: nombre que se ve en pantalla (alias) ───────────────────────────

  async rutas() {
    const rutas = await this.prisma.ruta.findMany({
      where: { activa: true },
      orderBy: { numero: 'asc' },
      include: {
        estaciones: {
          orderBy: { secuencia: 'asc' },
          include: { estacion: { select: { nombre: true } } },
        },
      },
    });
    return rutas.map((r) => ({
      idRuta: r.idRuta,
      numero: r.numero,
      nombre: r.nombre,
      alias: r.alias,
      estaciones: r.estaciones.map((e) => e.estacion.nombre),
    }));
  }

  async editarAlias(id: number, alias: string | null, actor: Actor) {
    const ruta = await this.prisma.ruta.findUnique({ where: { idRuta: id } });
    if (!ruta) throw new NotFoundException('No existe esa ruta');
    const nuevo = alias?.replace(/\s+/g, ' ').trim() || null;
    if ((ruta.alias ?? null) === nuevo) return { modificado: false };
    await this.prisma.ruta.update({
      where: { idRuta: id },
      data: { alias: nuevo },
    });
    const vista = (a: string | null) => (a ? `«${a}»` : 'el nombre oficial');
    await this.anotar(
      actor,
      'produccion.ruta',
      id,
      'UPDATE',
      `cambió el alias de la ruta ${ruta.numero} (${ruta.nombre}) a ${vista(nuevo)}`,
      `Antes: ${vista(ruta.alias)}`,
    );
    return { modificado: true };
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
    const [lineas, estilos, deportes, enProceso] = await Promise.all([
      this.prisma.lineaPlanta.findMany({
        orderBy: { numero: 'asc' },
        include: {
          estilos: INCLUDE_REGLAS,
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
      this.deportesEnUso(),
      this.prisma.bulto.groupBy({
        by: ['idLineaPlanta'],
        where: await this.enEstacionesDeLinea(),
        _count: true,
      }),
    ]);
    const bultos = new Map(enProceso.map((g) => [g.idLineaPlanta, g._count]));
    // Por estilo: null si alguna línea lo hace de cualquier deporte; si no, los
    // deportes cubiertos.
    const cubierto = new Map<number, Set<string> | null>();
    for (const l of lineas.filter((x) => x.activa))
      for (const e of l.estilos) {
        if (!e.deporte) cubierto.set(e.idEstilo, null);
        else if (cubierto.get(e.idEstilo) !== null)
          cubierto.set(
            e.idEstilo,
            (cubierto.get(e.idEstilo) ?? new Set()).add(e.deporte.nombre),
          );
      }
    return {
      lineas: lineas.map((l) => ({
        idLineaPlanta: l.idLineaPlanta,
        numero: l.numero,
        nombre: l.nombre,
        activa: l.activa,
        reglas: l.estilos.map((e) => ({
          idEstilo: e.idEstilo,
          idDeporte: e.idDeporte,
        })),
        etiquetas: etiquetasDeReglas(l.estilos.map(reglaTexto)),
        enProceso: bultos.get(l.idLineaPlanta) ?? 0,
        usada: l._count.bultos + l._count.movimientos + l._count.antes > 0,
      })),
      estilos,
      deportes,
      // Sus ítems siempre van a preguntar la línea.
      estilosSinLinea:
        cubierto.size === 0
          ? []
          : estilos
              .filter((e) => !cubierto.has(e.idEstilo))
              .map((e) => e.nombre),
      // Lo mismo, pero solo para los deportes que no están en la lista.
      estilosParciales: estilos.flatMap((e) => {
        const suyos = cubierto.get(e.idEstilo);
        return suyos
          ? [`${e.nombre} (solo ${[...suyos].sort().join(', ')})`]
          : [];
      }),
    };
  }

  /** Los deportes que algún producto usa (más los que ya estén puestos). */
  private async deportesEnUso() {
    const [todos, deProductos] = await Promise.all([
      this.prisma.deporte.findMany({
        orderBy: { nombre: 'asc' },
        include: { _count: { select: { lineasPlanta: true } } },
      }),
      this.prisma.producto.findMany({
        where: { deporte: { not: null } },
        distinct: ['deporte'],
        select: { deporte: true },
      }),
    ]);
    const usados = new Set(
      deProductos.map((p) => p.deporte!.trim().toLowerCase()),
    );
    return todos
      .filter(
        (d) =>
          d._count.lineasPlanta > 0 ||
          usados.has(d.nombre.trim().toLowerCase()),
      )
      .map((d) => ({ idDeporte: d.idDeporte, nombre: d.nombre }));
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
      include: { estilos: INCLUDE_REGLAS },
    });
    if (!linea) throw new NotFoundException('No existe esa línea');
    if (dto.activa === false && linea.activa)
      await this.exigirLibre(id, linea.numero);

    const cambios: string[] = [];
    if (dto.nombre !== undefined && dto.nombre !== linea.nombre)
      cambios.push(`nombre: ${linea.nombre ?? '—'} → ${dto.nombre ?? '—'}`);
    if (dto.activa !== undefined && dto.activa !== linea.activa)
      cambios.push(dto.activa ? 'reactivada' : 'retirada');
    let reglas: { idEstilo: number; idDeporte: number | null }[] | undefined;
    if (dto.reglas !== undefined) {
      const pedidas = await this.reglasValidas(dto.reglas);
      const antes = etiquetasDeReglas(linea.estilos.map(reglaTexto)).join(
        ' · ',
      );
      const despues = etiquetasDeReglas(pedidas.map(reglaTexto)).join(' · ');
      if (antes !== despues) {
        reglas = pedidas.map(({ idEstilo, idDeporte }) => ({
          idEstilo,
          idDeporte,
        }));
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
      if (reglas) {
        await tx.lineaPlantaEstilo.deleteMany({
          where: { idLineaPlanta: id },
        });
        await tx.lineaPlantaEstilo.createMany({
          data: reglas.map((r) => ({ idLineaPlanta: id, ...r })),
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

  /** Sin repetidas; un estilo "de cualquier deporte" absorbe los sueltos. */
  private async reglasValidas(pedidas: ReglaLineaDto[]) {
    const [estilos, deportes] = await Promise.all([
      this.prisma.estilo.findMany({
        where: { idEstilo: { in: pedidas.map((r) => r.idEstilo) } },
      }),
      this.prisma.deporte.findMany(),
    ]);
    const deEstilo = new Map(estilos.map((e) => [e.idEstilo, e]));
    const deDeporte = new Map(deportes.map((d) => [d.idDeporte, d]));
    const sinDeporte = new Set(
      pedidas.filter((r) => r.idDeporte == null).map((r) => r.idEstilo),
    );
    const unicas = new Map<
      string,
      {
        idEstilo: number;
        idDeporte: number | null;
        estilo: { nombre: string };
        deporte: { nombre: string } | null;
      }
    >();
    for (const r of pedidas) {
      const idDeporte = sinDeporte.has(r.idEstilo)
        ? null
        : (r.idDeporte ?? null);
      const estilo = deEstilo.get(r.idEstilo);
      const deporte = idDeporte === null ? null : deDeporte.get(idDeporte);
      if (!estilo || deporte === undefined)
        throw new BadRequestException(
          'Alguno de los estilos o deportes no existe',
        );
      unicas.set(`${r.idEstilo}|${idDeporte}`, {
        idEstilo: r.idEstilo,
        idDeporte,
        estilo,
        deporte,
      });
    }
    return [...unicas.values()];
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
        : `agregó ${dto.cantidad} ${PLURAL[dto.tipo] ?? 'contenedores'} (del ${desde} al ${hasta})`,
    );
    return { desde, hasta };
  }

  private async contenedor(id: number) {
    const c = await this.prisma.contenedor.findUnique({
      where: { idContenedor: id },
      include: { _count: { select: { contenido: true } } },
    });
    if (!c) throw new NotFoundException('No existe ese tote, unipack o rollo');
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
