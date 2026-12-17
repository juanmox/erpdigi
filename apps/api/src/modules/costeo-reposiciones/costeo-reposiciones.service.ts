import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { estilosDeOrden } from '../../common/estilos-orden';
import { etiquetaItem, resumirPrendas } from '../../common/prendas-texto';
import { parsearCodigoOp } from '../../common/op-codigo';
import { mensajeOpNoEncontrada } from '../../common/op-otra-empresa';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { nombreParaHistorial } from '../costeo-materiales/materiales-historial';
import {
  cabeceraDeConsumo,
  type ConsumoDeDefecto,
  consumoAsignado,
} from './consumo';
import { AnularReposicionDto } from './dto/anular-reposicion.dto';
import { CrearReposicionDto } from './dto/crear-reposicion.dto';
import { EditarDatosReposicionDto } from './dto/editar-datos-reposicion.dto';
import { CorregirReposicionDto } from './dto/flujo-reposicion.dto';
import { ReposicionesConfigService } from './reposiciones-config.service';
import { ReposicionesFlujoService } from './reposiciones-flujo.service';
import {
  type CambioReposicion,
  crearEventosReposicion,
  pasoActual,
  PERMISO_SIN_VALIDACION,
} from './flujo';
import { INCLUDE_REPOSICION } from './reposiciones-include';

type TxCliente = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/** ¿El defecto del formulario trae algún dato de consumo (impresora, tela o yardas)? */
const tieneConsumo = (d: {
  idImpresora?: number;
  idInsumoTela?: number;
  yardasPapel?: number;
  yardasTela?: number;
}) =>
  d.idImpresora != null ||
  d.idInsumoTela != null ||
  d.yardasPapel != null ||
  d.yardasTela != null;

/** Un defecto del formulario ya validado, con sus prendas resueltas a ítem+producto. */
interface DefectoValidado {
  idDefecto: number;
  idDepartamento: number;
  idEmpleado: number | null;
  prendas: {
    idLineaProduccion: number;
    idProducto: number;
    idTalla: number;
    idPieza: number;
    cantidad: number;
  }[];
}

/** Los datos del formulario ya validados contra la orden y los catálogos. */
interface DatosValidados {
  tipo: 'REIMPRESION' | 'MATERIALES';
  materiales: { idInsumo: number; cantidad: number }[];
  defectos: DefectoValidado[];
  items: ItemDisponible[];
  piezas: { idPieza: number; nombre: string }[];
}

type ReposicionCompleta = Awaited<
  ReturnType<CosteoReposicionesService['obtener']>
>;

/** Foto legible de lo editable, para registrar qué cambió al corregir. */
function fotoParaCambios(r: ReposicionCompleta): Record<string, string | null> {
  const n = (v: string | number | null | undefined) =>
    v == null || v === '' ? null : String(v);
  const prendasDe = (idDefecto: number) =>
    resumirPrendas(
      r.prendas
        .filter((p) => p.idReposicionDefecto === idDefecto)
        .map((p) => ({
          producto: etiquetaItem(
            p.producto.codigo,
            p.lineaProduccion?.codigoLine,
          ),
          talla: p.talla.nombre,
          pieza: p.pieza.nombre,
          cantidad: p.cantidad,
        })),
    );
  return {
    Fecha: r.fecha.toLocaleString('es-GT', {
      timeZone: 'America/Guatemala',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    Tipo: r.tipo,
    Área: n(r.area?.nombre),
    // Un renglón por defecto, con lo suyo adentro: así el "antes y después" de una
    // corrección dice QUÉ defecto cambió y no solo que algo cambió.
    Defectos: n(
      r.defectos
        .map(
          (d) =>
            `${d.defecto.nombre} (${d.departamento.nombre}${d.empleado ? `, ${d.empleado.nombres}` : ''})` +
            (d.insumoTela
              ? ` ${d.impresora?.codigo ?? 'sin impresora'} · ${d.insumoTela.codigo} · ${Number(d.yardasPapel)} yd papel · ${Number(d.yardasTela)} yd tela`
              : '') +
            (prendasDe(d.idReposicionDefecto)
              ? ` — ${prendasDe(d.idReposicionDefecto)}`
              : ''),
        )
        .join(' | '),
    ),
    'Bodega SAC': n(r.bodegaSac),
    Calandra: n(r.calandra?.codigo),
    'Yardas papel (total)': Number(r.yardasPapel).toString(),
    'Yardas tela (total)': Number(r.yardasTela).toString(),
    'Fecha de exportación': n(r.fechaExportacion?.toISOString().slice(0, 10)),
    'Prioridad de despacho': n(r.prioridadDespacho),
    Solicitante: n(r.solicitante),
    Comentario: n(r.comentario),
    Materiales: n(
      r.reposicionInsumos
        .map((m) => `${m.insumo.codigo} × ${Number(m.cantidad)}`)
        .join(' · '),
    ),
  };
}

/**
 * Un ÍTEM de la orden con su producto y sus tallas, tal como se ofrece al elegir
 * prendas. Va uno por ítem —NO uno por producto—: el mismo producto aparece en varios
 * ítems de una orden y lo que el operario ve en la OP impresa es el ítem.
 */
export interface ItemDisponible {
  idLineaProduccion: number;
  codigoLine: string;
  idProducto: number;
  codigo: string;
  descripcion: string | null;
  estilo: string | null;
  tallas: { idTalla: number; nombre: string; cantidadPedida: number }[];
}

@Injectable()
export class CosteoReposicionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly flujo: ReposicionesFlujoService,
    private readonly config: ReposicionesConfigService,
  ) {}

  listarDepartamentos() {
    return this.prisma.departamento.findMany({
      where: { activo: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /**
   * Las plantas que se pueden elegir al registrar (Digitexsa 1 / 2). Son de la EMPRESA: una
   * empresa sin áreas (Digitalpro) recibe una lista vacía y la pantalla no muestra el campo.
   */
  listarAreas(idEmpresa: number) {
    return this.prisma.areaReposicion.findMany({
      where: { idEmpresa, activo: true },
      select: {
        idArea: true,
        codigo: true,
        nombre: true,
        hojaSolicitudes: true,
      },
      orderBy: [{ orden: 'asc' }, { codigo: 'asc' }],
    });
  }

  /**
   * Resuelve el área de la reposición contra el catálogo de la empresa.
   *
   * - La empresa NO tiene áreas activas → `null`: el campo no aplica y se ignora lo que mande
   *   el cliente (no se guarda un área ajena).
   * - La empresa SÍ tiene → es OBLIGATORIA y tiene que ser una de las suyas. Sin esto el dato
   *   se llenaría a medias y la estadística por planta no serviría.
   *
   * La obligatoriedad vive acá y no en el DTO porque depende de la empresa. Una reposición
   * anterior a esto (sin área) que se corrija desde "devuelta" también debe elegirla: corregir
   * es volver a capturarla.
   */
  private async resolverArea(idArea: number | undefined, idEmpresa: number) {
    const areas = await this.listarAreas(idEmpresa);
    if (areas.length === 0) return null;
    if (idArea == null)
      throw new BadRequestException(
        `Elegí el área de la reposición (${areas.map((a) => a.codigo).join(' o ')}).`,
      );
    const area = areas.find((a) => a.idArea === idArea);
    if (!area)
      throw new BadRequestException(
        'El área elegida no existe, está retirada o no es de esta empresa.',
      );
    return area;
  }

  /**
   * Los datos que pide la hoja FR-RE-0002. En las plantas que la usan, la prioridad y quién
   * solicita son obligatorios y la fecha de exportación es opcional (hay órdenes sin fecha
   * asignada). Solo reimpresiones: las de materiales no van a la hoja; en el resto se ignoran.
   */
  private datosDeSolicitud(
    dto: Omit<CrearReposicionDto, 'codigoOp'>,
    area: { codigo: string; hojaSolicitudes: boolean } | null,
    tipo: 'REIMPRESION' | 'MATERIALES',
  ) {
    if (!area?.hojaSolicitudes || tipo === 'MATERIALES')
      return {
        fechaExportacion: null,
        prioridadDespacho: null,
        solicitante: null,
      };
    const solicitante = dto.solicitante?.trim() ?? '';
    const faltan = [
      dto.prioridadDespacho ? null : 'la prioridad de despacho',
      solicitante ? null : 'quién la solicita',
    ].filter((x) => x !== null);
    const fecha = dto.fechaExportacion
      ? new Date(`${dto.fechaExportacion}T00:00:00Z`)
      : null;
    if (fecha && Number.isNaN(fecha.getTime()))
      throw new BadRequestException('La fecha de exportación no es válida.');
    if (faltan.length > 0)
      throw new BadRequestException(
        `Las reposiciones de ${area.codigo} necesitan ${faltan.join(', ')}.`,
      );
    return {
      fechaExportacion: fecha,
      prioridadDespacho: dto.prioridadDespacho!,
      solicitante,
    };
  }

  listarDefectos() {
    return this.prisma.defecto.findMany({
      where: { activo: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /**
   * Las telas que se pueden elegir al asignar el consumo. Va acá, sin costos, para que
   * quien asigna no necesite permiso sobre el catálogo de Inventario.
   */
  listarTelas() {
    return this.prisma.insumo.findMany({
      where: { activo: true, categoria: { nombre: 'Telas' } },
      select: { idInsumo: true, codigo: true, descripcion: true },
      orderBy: { codigo: 'asc' },
    });
  }

  /** Las piezas que se pueden elegir al registrar (las retiradas no se ofrecen). */
  listarPiezas() {
    return this.prisma.pieza.findMany({
      where: { activo: true },
      select: { idPieza: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
  }

  listarCalandras() {
    return this.prisma.calandra.findMany({
      where: { activo: true },
      orderBy: { codigo: 'asc' },
    });
  }

  private async resolverOrden(
    codigoOp: string,
    idEmpresa: number,
    idUsuario: number,
  ) {
    const parsed = parsearCodigoOp(codigoOp);
    if (!parsed)
      throw new BadRequestException(
        'Código de OP inválido (formato esperado: 26OP014154)',
      );
    const orden = await this.prisma.ordenProduccion.findUnique({
      where: {
        idEmpresa_anio_correlativo: {
          idEmpresa,
          anio: parsed.anio,
          correlativo: parsed.correlativo,
        },
      },
      include: { cliente: true, estilo: { select: { nombre: true } } },
    });
    if (!orden)
      throw new NotFoundException(
        await mensajeOpNoEncontrada(this.prisma, {
          codigo: codigoOp,
          anio: parsed.anio,
          correlativo: parsed.correlativo,
          idUsuario,
          idEmpresaActual: idEmpresa,
        }),
      );
    return orden;
  }

  /**
   * Los ÍTEMS de la orden con su producto y sus tallas: es lo único que se puede
   * elegir como prenda repuesta.
   *
   * Uno por ítem y NO agrupado por producto (antes se unificaban): la misma prenda
   * pedida dos veces —por ejemplo con otra configuración— entra como dos ítems y
   * cada uno tiene sus propias cantidades. Sin esto era imposible saber de qué ítem
   * salió una prenda repuesta.
   */
  private async itemsDisponiblesDeOrden(
    idOrdenProduccion: number,
  ): Promise<ItemDisponible[]> {
    const lineas = await this.prisma.lineaProduccion.findMany({
      where: { idOrdenProduccion },
      orderBy: { idLineaProduccion: 'asc' },
      select: {
        idLineaProduccion: true,
        codigoLine: true,
        producto: {
          select: {
            idProducto: true,
            codigo: true,
            descripcion: true,
            estilo: { select: { nombre: true } },
          },
        },
        tallas: {
          select: {
            cantidad: true,
            talla: { select: { idTalla: true, nombre: true, orden: true } },
          },
        },
      },
    });
    return lineas.map((l) => ({
      idLineaProduccion: l.idLineaProduccion,
      codigoLine: l.codigoLine,
      idProducto: l.producto.idProducto,
      codigo: l.producto.codigo,
      descripcion: l.producto.descripcion,
      estilo: l.producto.estilo?.nombre ?? null,
      tallas: l.tallas
        .filter((t) => t.cantidad > 0)
        .sort((x, y) => x.talla.orden - y.talla.orden)
        .map((t) => ({
          idTalla: t.talla.idTalla,
          nombre: t.talla.nombre,
          cantidadPedida: t.cantidad,
        })),
    }));
  }

  async siguienteNumero(
    codigoOp: string,
    idEmpresa: number,
    idUsuario: number,
  ) {
    const orden = await this.resolverOrden(codigoOp, idEmpresa, idUsuario);
    const itemsDisponibles = await this.itemsDisponiblesDeOrden(
      orden.idOrdenProduccion,
    );
    const agg = await this.prisma.reposicion.aggregate({
      where: { idOrdenProduccion: orden.idOrdenProduccion },
      _max: { numeroRepo: true },
    });
    return {
      siguienteNumero: (agg._max.numeroRepo ?? 0) + 1,
      cliente: orden.cliente?.nombre ?? null,
      estilos: await estilosDeOrden(
        this.prisma,
        orden.idOrdenProduccion,
        orden.estilo?.nombre,
      ),
      // Lo que la pantalla ofrece como prendas, UNO POR ÍTEM. Va acá y no en el
      // endpoint de órdenes: aquél pide `costeo.orden.ver`, que el operario de
      // reposiciones no necesariamente tiene.
      tieneItems: itemsDisponibles.length > 0,
      itemsDisponibles,
    };
  }

  listar(idEmpresa: number, idOrdenProduccion?: number) {
    return this.prisma.reposicion.findMany({
      // Sin `idOrdenProduccion` esto listaba TODAS las reposiciones, de las dos
      // empresas. El filtro va por la OP porque la reposición no lleva empresa
      // propia: la hereda de su orden.
      where: { idOrdenProduccion, ordenProduccion: { idEmpresa } },
      include: INCLUDE_REPOSICION,
      orderBy: { fecha: 'desc' },
    });
  }

  async obtener(idReposicion: number, idEmpresa: number) {
    // findFirst y no findUnique: una reposición de otra empresa debe verse
    // como inexistente, no como existente-pero-prohibida.
    const reposicion = await this.prisma.reposicion.findFirst({
      where: { idReposicion, ordenProduccion: { idEmpresa } },
      include: INCLUDE_REPOSICION,
    });
    if (!reposicion) throw new NotFoundException('Reposición no encontrada');
    return reposicion;
  }

  /**
   * Valida el formulario contra la orden y los catálogos. La usan la creación y la
   * corrección: las dos tienen que exigir exactamente lo mismo.
   */
  private async validarDatos(
    dto: Omit<CrearReposicionDto, 'codigoOp'>,
    idOrdenProduccion: number,
  ): Promise<DatosValidados> {
    const tipo = dto.tipo ?? 'REIMPRESION';
    const materiales = dto.materiales ?? [];
    const defectos = dto.defectos ?? [];

    // ── Coherencia ───────────────────────────────────────────────────
    // Las reglas se verifican contra LO QUE LLEGO, no contra el tipo que
    // manda el cliente: si no, se esquivarian cambiando el tipo. El CHECK de
    // la base las respalda, pero aca el mensaje puede decir que falta.
    // La tela y las yardas no se piden acá: las asigna el equipo de impresión.
    if (tipo === 'MATERIALES' && materiales.length === 0)
      throw new BadRequestException(
        'No se puede registrar: una reposición de materiales necesita al menos un material.',
      );
    if (tipo !== 'MATERIALES' && materiales.length > 0)
      throw new BadRequestException(
        'No se puede registrar: una reimpresión no lleva materiales: son excluyentes.',
      );

    // Defectos y departamentos: uno retirado del catálogo no se ofrece, pero lo que
    // llega pasa por el navegador y puede venir viejo.
    const idsDefecto = [...new Set(defectos.map((d) => d.idDefecto))];
    const idsDepto = [...new Set(defectos.map((d) => d.idDepartamento))];
    const [defectosCat, deptosCat] = await Promise.all([
      this.prisma.defecto.findMany({
        where: { idDefecto: { in: idsDefecto } },
        select: { idDefecto: true, nombre: true, activo: true },
      }),
      this.prisma.departamento.findMany({
        where: { idDepartamento: { in: idsDepto } },
        select: { idDepartamento: true, nombre: true, activo: true },
      }),
    ]);
    defectos.forEach((d, i) => {
      const def = defectosCat.find((x) => x.idDefecto === d.idDefecto);
      if (!def || !def.activo)
        throw new BadRequestException(
          `Defecto ${i + 1}: ese defecto ya no existe o está retirado del catálogo.`,
        );
      const dep = deptosCat.find((x) => x.idDepartamento === d.idDepartamento);
      if (!dep || !dep.activo)
        throw new BadRequestException(
          `Defecto ${i + 1}: ese departamento ya no existe o está retirado.`,
        );
    });

    // Los materiales se resuelven contra el catalogo: un insumo inexistente o
    // inactivo se rechaza aca con un mensaje legible, en vez de dejar que
    // reviente la FK.
    if (materiales.length > 0) {
      const ids = [...new Set(materiales.map((m) => m.idInsumo))];
      if (ids.length !== materiales.length)
        throw new BadRequestException(
          'Hay un material repetido en la lista: sumá las cantidades en una sola línea.',
        );
      const encontrados = await this.prisma.insumo.findMany({
        where: { idInsumo: { in: ids } },
        select: { idInsumo: true, codigo: true, activo: true },
      });
      const faltantes = ids.filter(
        (id) => !encontrados.some((e) => e.idInsumo === id),
      );
      if (faltantes.length > 0)
        throw new BadRequestException(
          `Hay ${faltantes.length} material(es) que ya no existen en el catálogo.`,
        );
      const inactivos = encontrados.filter((e) => !e.activo);
      if (inactivos.length > 0)
        throw new BadRequestException(
          `Material(es) retirado(s) del catálogo: ${inactivos.map((i) => i.codigo).join(', ')}.`,
        );
    }

    // ── Prendas, por defecto ─────────────────────────────────────────
    // Qué se repuso: ÍTEM + talla + pieza + cantidad, dentro del defecto que la causó.
    // En REIMPRESION es obligatorio si la orden tiene ítems; en MATERIALES es
    // OPCIONAL (reponer una etiqueta no implica reemplazar la prenda). Las órdenes
    // migradas del legacy no tienen ítems y se registran sin prendas. Se valida
    // contra los ÍTEMS de la orden —no contra el catálogo— porque lo que llega pasa
    // por el navegador.
    const items = await this.itemsDisponiblesDeOrden(idOrdenProduccion);
    const idsPieza = [
      ...new Set(
        defectos.flatMap((d) => (d.prendas ?? []).map((p) => p.idPieza)),
      ),
    ];
    const piezas = await this.prisma.pieza.findMany({
      where: { idPieza: { in: idsPieza } },
      select: { idPieza: true, nombre: true, activo: true },
    });
    if (piezas.length !== idsPieza.length)
      throw new BadRequestException(
        'Una de las piezas ya no existe en el catálogo.',
      );
    const retiradas = piezas.filter((p) => !p.activo);
    if (retiradas.length > 0)
      throw new BadRequestException(
        `Pieza(s) retirada(s) del catálogo: ${retiradas.map((p) => p.nombre).join(', ')}.`,
      );

    const validados: DefectoValidado[] = defectos.map((d, i) => {
      const prendas = d.prendas ?? [];
      if (items.length > 0 && tipo === 'REIMPRESION' && prendas.length === 0)
        throw new BadRequestException(
          `Defecto ${i + 1}: indicá qué prendas se repusieron (ítem, talla y pieza): la orden tiene ítems cargados.`,
        );
      if (items.length === 0 && prendas.length > 0)
        throw new BadRequestException(
          'Esta orden no tiene ítems cargados, así que no se pueden indicar prendas.',
        );
      const vistas = new Set<string>();
      const resueltas = prendas.map((pr) => {
        const item = items.find(
          (it) => it.idLineaProduccion === pr.idLineaProduccion,
        );
        if (!item)
          throw new BadRequestException(
            `Defecto ${i + 1}: uno de los ítems no es de esta orden.`,
          );
        if (!item.tallas.some((t) => t.idTalla === pr.idTalla))
          throw new BadRequestException(
            `Defecto ${i + 1}: el ítem ${item.codigoLine} no tiene esa talla.`,
          );
        // Repetir ítem+talla+pieza DENTRO de un defecto no tiene sentido; entre
        // defectos distintos sí (la misma talla puede tener dos defectos).
        const clave = `${pr.idLineaProduccion}:${pr.idTalla}:${pr.idPieza}`;
        if (vistas.has(clave))
          throw new BadRequestException(
            `Defecto ${i + 1}: hay una prenda repetida (mismo ítem, talla y pieza): sumá las piezas en una sola línea.`,
          );
        vistas.add(clave);
        return {
          idLineaProduccion: pr.idLineaProduccion,
          idProducto: item.idProducto,
          idTalla: pr.idTalla,
          idPieza: pr.idPieza,
          cantidad: pr.cantidad,
        };
      });
      return {
        idDefecto: d.idDefecto,
        idDepartamento: d.idDepartamento,
        idEmpleado: d.idEmpleado ?? null,
        prendas: resueltas,
      };
    });

    return { tipo, materiales, defectos: validados, items, piezas };
  }

  /**
   * Los campos de la reposición que salen del formulario (crear y corregir). Los datos
   * del defecto 1 quedan como los "principales" (departamento, responsable, defecto).
   *
   * ⚠️ NO escribe consumo (yardas, tela, impresora): eso lo asigna el equipo de
   * impresión y se resuelve aparte.
   */
  private camposFormulario(
    dto: Omit<CrearReposicionDto, 'codigoOp'>,
    v: DatosValidados,
    area: { idArea: number; codigo: string; hojaSolicitudes: boolean } | null,
  ) {
    const principal = v.defectos[0];
    return {
      fecha: new Date(dto.fecha),
      // Planta de origen, ya resuelta contra el catálogo de la empresa (`resolverArea`).
      idArea: area?.idArea ?? null,
      idDepartamento: principal.idDepartamento,
      idEmpleado: principal.idEmpleado,
      idDefecto: principal.idDefecto,
      bodegaSac: dto.bodegaSac?.trim() || null,
      idCalandra: v.tipo === 'MATERIALES' ? null : (dto.idCalandra ?? null),
      tipo: v.tipo,
      comentario: dto.comentario?.trim() || null,
      ...this.datosDeSolicitud(dto, area, v.tipo),
    };
  }

  /**
   * `consumos[i]` es lo que el defecto i conserva al corregir (null = sin consumo).
   */
  private async escribirLineas(
    tx: TxCliente,
    idReposicion: number,
    v: DatosValidados,
    consumos: (ConsumoDeDefecto | null)[] = [],
  ) {
    if (v.materiales.length > 0)
      await tx.reposicionInsumo.createMany({
        data: v.materiales.map((m) => ({
          idReposicion,
          idInsumo: m.idInsumo,
          cantidad: m.cantidad,
        })),
      });
    for (const [i, d] of v.defectos.entries()) {
      const creado = await tx.reposicionDefecto.create({
        data: {
          idReposicion,
          orden: i + 1,
          idDefecto: d.idDefecto,
          idDepartamento: d.idDepartamento,
          idEmpleado: d.idEmpleado,
          ...(consumos[i] ?? {}),
        },
      });
      if (d.prendas.length > 0)
        await tx.reposicionPrenda.createMany({
          data: d.prendas.map((pr) => ({
            idReposicion,
            idReposicionDefecto: creado.idReposicionDefecto,
            idLineaProduccion: pr.idLineaProduccion,
            idProducto: pr.idProducto,
            idTalla: pr.idTalla,
            idPieza: pr.idPieza,
            cantidad: pr.cantidad,
          })),
        });
    }
  }

  /**
   * Registra una reposición y la deja esperando el paso 2 del flujo.
   *
   * Desde el flujo de validaciones (2026-11-17) crear NO descuenta papel ni
   * escribe en Google Sheets: eso pasa al autorizar (paso 6), cuando se resuelve
   * el rollo montado en ese momento. Por eso tampoco se exige acá que la
   * impresora tenga rollo.
   *
   * EXCEPCIÓN — modo transitorio sin validaciones (2026-11-24): si la empresa lo
   * tiene prendido, la reposición se autoriza en el mismo acto, como antes del
   * flujo: se descuenta el papel del rollo, queda `HISTORICA` (se imprime con el
   * formato de siempre) y se espeja a Sheets. Es un interruptor para la
   * capacitación de quienes validan, no un reemplazo del flujo.
   *
   * RUTA ELEGIDA POR REPOSICIÓN (2026-12-08): quien tenga `costeo.reposicion.sin_validacion`
   * decide, en cada una, si va con o sin validaciones (`dto.sinValidacion`; no hay regla fija).
   * Sin permiso pidiendo `true` es 403. Sin el campo (pestaña de la versión anterior) queda lo
   * de antes: el permiso implica sin validaciones.
   *
   * SIN validaciones y con el campo explícito, una reimpresión captura el consumo de cada defecto
   * (impresora, tela, yardas) en el formulario y se autoriza descontando el papel del rollo
   * montado AHORA, todo en una transacción: si una impresora no tiene rollo (409) no se registra
   * nada. Recién confirmada se copia a Sheets. CON validaciones el consumo lo asigna impresión y
   * el papel sale al autorizar (paso 6), nunca antes.
   *
   * Las que sí entran al flujo se asignan, ya mismo, a su CORTE (el primer horario
   * configurado posterior a este instante). Queda congelado: cambiar los horarios
   * después no mueve lo ya creado, y corregir una devuelta tampoco lo cambia.
   */
  async crear(
    dto: CrearReposicionDto,
    idUsuarioActor: number,
    idEmpresa: number,
    permisos: string[] = [],
  ) {
    const modoEmpresa = await this.flujo.modoSinValidacion(idEmpresa);
    const tienePermiso = permisos.includes(PERMISO_SIN_VALIDACION);
    if (dto.sinValidacion === true && !modoEmpresa && !tienePermiso)
      throw new ForbiddenException(
        'No tenés permiso para registrar sin validaciones.',
      );
    // La ruta: el modo transitorio de la empresa manda; si no, la que eligió la persona.
    // Sin elección (pestaña con la versión anterior) queda lo de antes: quien tiene el
    // permiso registra sin validaciones.
    const sinValidacion = modoEmpresa || (dto.sinValidacion ?? tienePermiso);
    const orden = await this.resolverOrden(
      dto.codigoOp,
      idEmpresa,
      idUsuarioActor,
    );
    const area = await this.resolverArea(dto.idArea, idEmpresa);
    const v = await this.validarDatos(dto, orden.idOrdenProduccion);
    const usuarioNombre = await nombreParaHistorial(
      this.prisma,
      idUsuarioActor,
    );

    // Sin validaciones y con la ruta elegida en el formulario, quien registra captura
    // también el consumo de cada defecto y el papel sale del rollo EN ESTE ACTO. Con
    // validaciones el consumo lo asigna impresión, y el papel sale al autorizar (paso 6).
    const capturaConsumos =
      sinValidacion && dto.sinValidacion === true && v.tipo === 'REIMPRESION';
    if (!capturaConsumos && dto.defectos.some(tieneConsumo))
      throw new BadRequestException(
        'Los consumos solo se capturan al registrar una reimpresión sin validaciones; con validaciones los asigna el equipo de impresión.',
      );
    if (capturaConsumos)
      dto.defectos.forEach((d, i) => {
        const falta = [
          d.idInsumoTela == null && 'la tela',
          d.yardasPapel == null && 'las yardas de papel',
          d.yardasTela == null && 'las yardas de tela',
        ].filter((x): x is string => !!x);
        if (falta.length > 0)
          throw new BadRequestException(
            `Defecto ${i + 1}: falta ${falta.join(', ')}.`,
          );
      });

    // Todo en UNA transacción: si falta rollo o un consumo no cuadra, no se registra nada.
    const { idReposicion, descontada } = await this.prisma.$transaction(
      async (tx) => {
        // MAX+1 calculado dentro de la misma transacción — el UNIQUE
        // (id_orden_produccion, numero_repo) es la garantía real ante
        // concurrencia, esto solo evita colisiones en el caso común.
        const agg = await tx.reposicion.aggregate({
          where: { idOrdenProduccion: orden.idOrdenProduccion },
          _max: { numeroRepo: true },
        });
        const numeroRepo = (agg._max.numeroRepo ?? 0) + 1;
        const ahora = new Date();
        // Sin validaciones nace HISTORICA: no pasa por cortes.
        const corteEn = sinValidacion
          ? null
          : await this.config.corteParaCreacion(idEmpresa, ahora, tx);

        const reposicion = await tx.reposicion.create({
          data: {
            ...this.camposFormulario(dto, v, area),
            idOrdenProduccion: orden.idOrdenProduccion,
            numeroRepo,
            creadoPor: idUsuarioActor,
            creadoEn: ahora,
            estado: 'EN_VALIDACION',
            pasoPendiente: 2,
            estadoDesde: ahora,
            corteEn,
          },
        });
        await this.escribirLineas(tx, reposicion.idReposicion, v);
        await crearEventosReposicion(tx, [
          {
            idEmpresa,
            idReposicion: reposicion.idReposicion,
            accion: 'CREAR',
            paso: 1,
            desde: ahora,
            ahora,
            idUsuario: idUsuarioActor,
            usuarioNombre,
          },
        ]);
        let descontada = false;
        if (sinValidacion) {
          // Con los consumos capturados en el formulario: se escriben, se marca el consumo
          // como asignado y se autoriza descontando el papel YA. Sin ellos (pestaña
          // anterior, o materiales) se autoriza igual y el papel queda pendiente hasta que
          // impresión asigne el consumo.
          let actual = reposicion;
          const cambios: CambioReposicion[] = [];
          if (capturaConsumos) {
            const creados = await tx.reposicionDefecto.findMany({
              where: { idReposicion: reposicion.idReposicion },
              orderBy: { orden: 'asc' },
              select: { idReposicionDefecto: true },
            });
            const c = await this.flujo.escribirConsumos(
              tx,
              reposicion.idReposicion,
              creados.map((x, i) => ({
                idReposicionDefecto: x.idReposicionDefecto,
                idImpresora: dto.defectos[i].idImpresora,
                idInsumoTela: dto.defectos[i].idInsumoTela!,
                yardasPapel: dto.defectos[i].yardasPapel!,
                yardasTela: dto.defectos[i].yardasTela!,
              })),
            );
            cambios.push(...c.cambios);
            actual = await tx.reposicion.update({
              where: { idReposicion: reposicion.idReposicion },
              data: {
                ...c.cabecera,
                consumoAsignadoEn: ahora,
                consumoAsignadoPor: idUsuarioActor,
              },
            });
          }
          const aut = await this.flujo.autorizarEnTx(tx, actual, {
            idUsuario: idUsuarioActor,
            ahora,
            estadoFinal: 'HISTORICA',
            // Si una impresora no tiene rollo montado no se deja registrar.
            exigirRollo: capturaConsumos,
          });
          descontada = aut.descontada;
          await crearEventosReposicion(tx, [
            {
              idEmpresa,
              idReposicion: reposicion.idReposicion,
              accion: 'SIN_VALIDACION',
              paso: 6,
              desde: ahora,
              ahora,
              motivo: modoEmpresa
                ? 'Registrada sin validaciones (modo transitorio)'
                : dto.sinValidacion === true
                  ? 'Registrada sin validaciones (ruta elegida al registrar)'
                  : 'Registrada sin validaciones (excepción por persona)',
              cambios: [...cambios, ...aut.cambios],
              idUsuario: idUsuarioActor,
              usuarioNombre,
            },
          ]);
        }
        return { idReposicion: reposicion.idReposicion, descontada };
      },
      { timeout: 20_000 },
    );

    // El papel ya salió del rollo: recién ahora se copia a los Sheets (y a FR-RE-0002).
    // Nunca bloquea ni lanza; lo que falle queda en el log.
    if (descontada) void this.flujo.espejar([idReposicion], idEmpresa);

    await this.auditoria.registrar({
      idUsuario: idUsuarioActor,
      entidad: 'costeo.reposicion',
      idEntidad: String(idReposicion),
      accion: 'CREATE',
      datosNuevos: {
        codigoOp: dto.codigoOp,
        idArea: area?.idArea ?? null,
        defectos: v.defectos.length,
        // Resumen legible por defecto: "BSNS-VB-0003W (7013425919-4) S×6 MANGA IZQ".
        prendas: v.defectos.flatMap((d) =>
          d.prendas.map((pr) => {
            const item = v.items.find(
              (it) => it.idLineaProduccion === pr.idLineaProduccion,
            );
            const talla = item?.tallas.find((t) => t.idTalla === pr.idTalla);
            const pieza = v.piezas.find((x) => x.idPieza === pr.idPieza);
            return `${item?.codigo ?? pr.idProducto} (${item?.codigoLine ?? '?'}) ${talla?.nombre ?? pr.idTalla}×${pr.cantidad} ${pieza?.nombre ?? pr.idPieza}`;
          }),
        ),
      },
    });

    return this.obtener(idReposicion, idEmpresa);
  }

  /**
   * Lo configurable del flujo, para la pantalla: el modo transitorio sin validaciones,
   * los cortes y los minutos del semáforo. Lo lee cualquiera con `ver` porque la
   * pantalla pinta los colores con esos minutos; cambiarlo exige `configurar`.
   */
  async obtenerConfiguracion(idEmpresa: number) {
    const [sinValidacion, cortes] = await Promise.all([
      this.flujo.modoSinValidacion(idEmpresa),
      this.config.obtener(idEmpresa),
    ]);
    return { sinValidacion, ...cortes };
  }

  /**
   * Prende o apaga el modo transitorio sin validaciones. Apagarlo no toca lo ya
   * registrado: las reposiciones autorizadas en ese modo quedan como están.
   */
  async configurar(
    sinValidacion: boolean,
    idUsuarioActor: number,
    idEmpresa: number,
  ) {
    const antes = await this.flujo.modoSinValidacion(idEmpresa);
    await this.prisma.empresa.update({
      where: { idEmpresa },
      data: { reposicionesConValidacion: !sinValidacion },
    });
    if (antes !== sinValidacion)
      await this.auditoria.registrar({
        idUsuario: idUsuarioActor,
        entidad: 'core.empresas',
        idEntidad: String(idEmpresa),
        accion: 'UPDATE',
        datosAnteriores: { reposicionesSinValidacion: antes },
        datosNuevos: { reposicionesSinValidacion: sinValidacion },
      });
    return { sinValidacion };
  }

  /**
   * Corrige una reposición DEVUELTA (o que todavía nadie validó) y la reenvía al
   * paso 2. Las validaciones previas dejan de contar: los datos cambiaron.
   *
   * La puede corregir cualquiera con `costeo.reposicion.crear`, no solo quien la
   * creó, para que el equipo cubra ausencias; queda en la línea de tiempo quién fue.
   */
  async corregir(
    idReposicion: number,
    dto: CorregirReposicionDto,
    idUsuarioActor: number,
    idEmpresa: number,
  ) {
    const actual = await this.obtener(idReposicion, idEmpresa);
    if (actual.anuladoEn)
      throw new ConflictException('La reposición está anulada.');
    const corregible =
      actual.estado === 'DEVUELTA' ||
      (actual.estado === 'EN_VALIDACION' && actual.pasoPendiente === 2);
    if (!corregible)
      throw new ConflictException(
        'Solo se corrige una reposición devuelta, o una que todavía nadie validó.',
      );

    const area = await this.resolverArea(dto.idArea, idEmpresa);
    const v = await this.validarDatos(dto, actual.idOrdenProduccion);
    const usuarioNombre = await nombreParaHistorial(
      this.prisma,
      idUsuarioActor,
    );

    // El CONSUMO (impresora, tela y yardas) también lo corrige quien corrige la reposición:
    // si la devolvieron por un consumo mal puesto, es justo lo que tiene que poder cambiar.
    // Un defecto que trae consumo lo trae COMPLETO; el que no lo trae conserva el de antes
    // solo si no cambió (abajo). Las validaciones son las mismas que usa impresión.
    if (v.tipo === 'MATERIALES' && dto.defectos.some(tieneConsumo))
      throw new BadRequestException(
        'Una reposición de materiales no lleva papel ni tela.',
      );
    const indicesConConsumo = dto.defectos.flatMap((d, i) =>
      tieneConsumo(d) ? [i] : [],
    );
    for (const i of indicesConConsumo) {
      const d = dto.defectos[i];
      const falta = [
        d.idInsumoTela == null && 'la tela',
        d.yardasPapel == null && 'las yardas de papel',
        d.yardasTela == null && 'las yardas de tela',
      ].filter((x): x is string => !!x);
      if (falta.length > 0)
        throw new BadRequestException(
          `Defecto ${i + 1}: falta ${falta.join(', ')}.`,
        );
    }
    const resueltos = await this.flujo.resolverConsumos(
      this.prisma,
      indicesConConsumo.map((i) => ({
        idImpresora: dto.defectos[i].idImpresora,
        idInsumoTela: dto.defectos[i].idInsumoTela!,
        yardasPapel: dto.defectos[i].yardasPapel!,
        yardasTela: dto.defectos[i].yardasTela!,
      })),
      indicesConConsumo.map((i) => i + 1),
    );
    const explicitos = new Map<number, ConsumoDeDefecto>(
      indicesConConsumo.map((i, k) => [
        i,
        {
          idInsumoTela: resueltos[k].idInsumoTela,
          idImpresora: resueltos[k].idImpresora,
          yardasPapel: resueltos[k].yardasPapel,
          yardasTela: resueltos[k].yardasTela,
        },
      ]),
    );

    // Sin lo que mande el formulario, el consumo asignado sobrevive SOLO en los defectos que
    // no cambiaron (mismo defecto y departamento en la misma posición). Si todos sobreviven,
    // la asignación sigue valiendo; si no, impresión tiene que revisarla.
    const consumos = v.defectos.map((d, i): ConsumoDeDefecto | null => {
      const explicito = explicitos.get(i);
      if (explicito) return explicito;
      const antes = actual.defectos[i];
      return v.tipo !== 'MATERIALES' &&
        antes?.insumoTela &&
        antes.idDefecto === d.idDefecto &&
        antes.idDepartamento === d.idDepartamento
        ? {
            idInsumoTela: antes.idInsumoTela,
            idImpresora: antes.idImpresora,
            yardasPapel: Number(antes.yardasPapel),
            yardasTela: Number(antes.yardasTela),
          }
        : null;
    });
    const completos = consumos.filter((c) => c !== null);
    const todosCompletos =
      v.defectos.length > 0 && completos.length === v.defectos.length;
    if (
      todosCompletos &&
      explicitos.size > 0 &&
      cabeceraDeConsumo(completos).yardasPapel <= 0
    )
      throw new BadRequestException(
        'Faltan las yardas de papel: al menos un defecto tiene que haber gastado.',
      );
    // ¿Lo que mandó el formulario es lo mismo que ya estaba asignado? Entonces no se
    // vuelve a firmar la asignación (queda quien la hizo, no quien corrigió).
    const mismoQueAntes = (i: number, c: ConsumoDeDefecto) => {
      const a = actual.defectos[i];
      return (
        !!a &&
        a.idInsumoTela === c.idInsumoTela &&
        a.idImpresora === c.idImpresora &&
        Number(a.yardasPapel) === c.yardasPapel &&
        Number(a.yardasTela) === c.yardasTela
      );
    };
    const sigueAsignado =
      consumoAsignado(actual) &&
      todosCompletos &&
      v.defectos.length === actual.defectos.length &&
      [...explicitos].every(([i, c]) => mismoQueAntes(i, c));
    const asignadoPorQuienCorrige =
      todosCompletos && explicitos.size > 0 && !sigueAsignado;
    const instante = new Date();
    // Las yardas de la cabecera son siempre la suma de sus defectos, también a medias;
    // la impresora y la tela quedan vacías hasta que el consumo esté completo.
    const consumoCabecera = sigueAsignado
      ? cabeceraDeConsumo(completos)
      : asignadoPorQuienCorrige
        ? {
            ...cabeceraDeConsumo(completos),
            consumoAsignadoEn: instante,
            consumoAsignadoPor: idUsuarioActor,
          }
        : {
            ...cabeceraDeConsumo(completos),
            idInsumoTela: null,
            idImpresora: null,
            consumoAsignadoEn: null,
            consumoAsignadoPor: null,
          };

    await this.prisma.$transaction(async (tx) => {
      // Bloqueo de la fila: un validador que actúa al mismo tiempo no puede
      // validar algo que se está corrigiendo.
      await tx.$queryRaw`SELECT 1 FROM costeo.reposicion WHERE id_reposicion = ${idReposicion} FOR UPDATE`;
      const fila = await tx.reposicion.findUniqueOrThrow({
        where: { idReposicion },
        select: {
          estado: true,
          pasoPendiente: true,
          estadoDesde: true,
          anuladoEn: true,
        },
      });
      const sigue =
        !fila.anuladoEn &&
        (fila.estado === 'DEVUELTA' ||
          (fila.estado === 'EN_VALIDACION' && fila.pasoPendiente === 2));
      if (!sigue)
        throw new ConflictException(
          'La reposición cambió mientras se corregía: recargá y volvé a intentar.',
        );

      const ahora = new Date();
      await tx.reposicion.update({
        where: { idReposicion },
        data: {
          ...this.camposFormulario(dto, v, area),
          ...consumoCabecera,
          estado: 'EN_VALIDACION',
          pasoPendiente: 2,
          estadoDesde: ahora,
        },
      });
      await tx.reposicionInsumo.deleteMany({ where: { idReposicion } });
      await tx.reposicionPrenda.deleteMany({ where: { idReposicion } });
      await tx.reposicionDefecto.deleteMany({ where: { idReposicion } });
      await this.escribirLineas(tx, idReposicion, v, consumos);

      const despues = await tx.reposicion.findUniqueOrThrow({
        where: { idReposicion },
        include: INCLUDE_REPOSICION,
      });
      const a = fotoParaCambios(actual);
      const d = fotoParaCambios(despues);
      const cambios: CambioReposicion[] = Object.keys(d)
        .filter((k) => a[k] !== d[k])
        .map((k) => ({ campo: k, antes: a[k], despues: d[k] }));

      await crearEventosReposicion(tx, [
        {
          idEmpresa,
          idReposicion,
          accion: 'CORREGIR',
          paso: 1,
          // Cuánto tardó en corregir: desde que se la devolvieron (o desde que
          // la creó, si la corrige antes de que nadie la valide).
          desde: fila.estadoDesde ?? ahora,
          ahora,
          motivo: dto.nota,
          cambios,
          idUsuario: idUsuarioActor,
          usuarioNombre,
        },
      ]);
    });

    await this.auditoria.registrar({
      idUsuario: idUsuarioActor,
      entidad: 'costeo.reposicion',
      idEntidad: String(idReposicion),
      accion: 'UPDATE',
      datosNuevos: { corregida: true, reenviadaAlPaso: 2 },
    });

    return this.obtener(idReposicion, idEmpresa);
  }

  /**
   * Corrige datos de una reposición ya registrada sin mover papel ni tela: planta,
   * calandra, bodega SAC, comentario y el defecto/departamento de cada defecto. No
   * cambia el estado ni reinicia validaciones. ⚠️ Los Google Sheets solo agregan
   * filas: lo que ya se haya enviado allá no cambia.
   */
  async editarDatos(
    idReposicion: number,
    dto: EditarDatosReposicionDto,
    idUsuarioActor: number,
    idEmpresa: number,
  ) {
    const actual = await this.obtener(idReposicion, idEmpresa);
    if (actual.anuladoEn)
      throw new ConflictException('La reposición está anulada.');
    // Una anterior al campo puede seguir sin planta si solo se corrige otra cosa.
    const idArea =
      dto.idArea == null && actual.area == null
        ? null
        : ((await this.resolverArea(dto.idArea, idEmpresa))?.idArea ?? null);

    const propios = new Set(actual.defectos.map((d) => d.idReposicionDefecto));
    const pedidos = new Set(dto.defectos.map((d) => d.idReposicionDefecto));
    if (
      dto.defectos.length !== propios.size ||
      pedidos.size !== propios.size ||
      [...pedidos].some((id) => !propios.has(id))
    )
      throw new BadRequestException(
        'Los defectos no coinciden con los de la reposición: recargá y volvé a intentar.',
      );

    const idCalandra =
      actual.tipo === 'MATERIALES' ? null : (dto.idCalandra ?? null);
    const [defectos, departamentos, calandra] = await Promise.all([
      this.prisma.defecto.findMany({
        where: { idDefecto: { in: dto.defectos.map((d) => d.idDefecto) } },
        select: { idDefecto: true },
      }),
      this.prisma.departamento.findMany({
        where: {
          idDepartamento: { in: dto.defectos.map((d) => d.idDepartamento) },
        },
        select: { idDepartamento: true },
      }),
      idCalandra == null
        ? null
        : this.prisma.calandra.findUnique({ where: { idCalandra } }),
    ]);
    if (
      dto.defectos.some(
        (d) => !defectos.some((x) => x.idDefecto === d.idDefecto),
      )
    )
      throw new BadRequestException('Uno de los defectos no existe.');
    if (
      dto.defectos.some(
        (d) =>
          !departamentos.some((x) => x.idDepartamento === d.idDepartamento),
      )
    )
      throw new BadRequestException('Uno de los departamentos no existe.');
    if (idCalandra != null && !calandra)
      throw new BadRequestException('Esa calandra no existe.');

    const usuarioNombre = await nombreParaHistorial(
      this.prisma,
      idUsuarioActor,
    );
    const cambios = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM costeo.reposicion WHERE id_reposicion = ${idReposicion} FOR UPDATE`;
      const fila = await tx.reposicion.findUniqueOrThrow({
        where: { idReposicion },
        include: INCLUDE_REPOSICION,
      });
      if (fila.anuladoEn)
        throw new ConflictException('La reposición está anulada.');

      for (const d of dto.defectos)
        await tx.reposicionDefecto.update({
          where: { idReposicionDefecto: d.idReposicionDefecto },
          data: { idDefecto: d.idDefecto, idDepartamento: d.idDepartamento },
        });
      // La cabecera repite el defecto principal (el primero).
      const principal = dto.defectos.find(
        (d) => d.idReposicionDefecto === fila.defectos[0]?.idReposicionDefecto,
      );
      await tx.reposicion.update({
        where: { idReposicion },
        data: {
          idArea,
          idCalandra,
          bodegaSac: dto.bodegaSac?.trim() || null,
          comentario: dto.comentario?.trim() || null,
          ...(principal
            ? {
                idDefecto: principal.idDefecto,
                idDepartamento: principal.idDepartamento,
              }
            : {}),
        },
      });

      const despues = await tx.reposicion.findUniqueOrThrow({
        where: { idReposicion },
        include: INCLUDE_REPOSICION,
      });
      const a = fotoParaCambios(fila);
      const d = fotoParaCambios(despues);
      const lista: CambioReposicion[] = Object.keys(d)
        .filter((k) => a[k] !== d[k])
        .map((k) => ({ campo: k, antes: a[k], despues: d[k] }));
      if (lista.length === 0)
        throw new BadRequestException('No cambiaste ningún dato.');

      const ahora = new Date();
      await crearEventosReposicion(tx, [
        {
          idEmpresa,
          idReposicion,
          accion: 'EDITAR',
          paso: pasoActual(fila.estado, fila.pasoPendiente),
          desde: ahora,
          ahora,
          motivo: dto.motivo,
          cambios: lista,
          idUsuario: idUsuarioActor,
          usuarioNombre,
        },
      ]);
      return lista;
    });

    await this.auditoria.registrar({
      idUsuario: idUsuarioActor,
      entidad: 'costeo.reposicion',
      idEntidad: String(idReposicion),
      accion: 'UPDATE',
      datosNuevos: {
        motivo: dto.motivo,
        cambios: cambios
          .map((c) => `${c.campo}: ${c.antes ?? '—'} → ${c.despues ?? '—'}`)
          .join(' · '),
      },
    });

    return this.obtener(idReposicion, idEmpresa);
  }

  async anular(
    idReposicion: number,
    dto: AnularReposicionDto,
    idUsuarioActor: number,
    idEmpresa: number,
  ) {
    const reposicion = await this.prisma.reposicion.findFirst({
      where: { idReposicion, ordenProduccion: { idEmpresa } },
    });
    if (!reposicion) throw new NotFoundException('Reposición no encontrada');
    if (reposicion.anuladoEn)
      throw new ConflictException('Esta reposición ya fue anulada');
    // Lo despachado ya salió de bodega: anularlo dejaría los materiales sin
    // explicación. Las HISTORICA sí se pueden anular, como siempre (son las
    // anteriores al flujo y la salida para corregir datos migrados).
    if (reposicion.estado === 'DESPACHADA')
      throw new ConflictException(
        'Los materiales de esta reposición ya se despacharon: no se puede anular.',
      );
    const usuarioNombre = await nombreParaHistorial(
      this.prisma,
      idUsuarioActor,
    );

    const ahora = new Date();
    await this.prisma.$transaction(async (tx) => {
      // `anuladoEn: null` en el where: dos anulaciones simultáneas no pasan las dos.
      const r = await tx.reposicion.updateMany({
        where: { idReposicion, anuladoEn: null },
        data: {
          anuladoEn: ahora,
          anuladoPor: idUsuarioActor,
          motivoAnulacion: dto.motivo,
        },
      });
      if (r.count === 0)
        throw new ConflictException('Esta reposición ya fue anulada');
      // El consumo de papel asociado también se anula — si no, seguiría
      // restando del rollo aunque la reposición que lo originó ya no cuente.
      // Solo existe si ya se había autorizado (o si es HISTORICA).
      await tx.consumoPapel.updateMany({
        where: { idReposicion, anuladoEn: null },
        data: {
          anuladoEn: ahora,
          anuladoPor: idUsuarioActor,
          motivoAnulacion: dto.motivo,
        },
      });
      await crearEventosReposicion(tx, [
        {
          idEmpresa,
          idReposicion,
          accion: 'ANULAR',
          paso: pasoActual(reposicion.estado, reposicion.pasoPendiente),
          desde: reposicion.estadoDesde ?? reposicion.creadoEn,
          ahora,
          motivo: dto.motivo,
          idUsuario: idUsuarioActor,
          usuarioNombre,
        },
      ]);
    });

    await this.auditoria.registrar({
      idUsuario: idUsuarioActor,
      entidad: 'costeo.reposicion',
      idEntidad: String(idReposicion),
      accion: 'UPDATE',
      datosNuevos: { anuladoEn: ahora, motivo: dto.motivo },
    });

    return this.obtener(idReposicion, idEmpresa);
  }
}
