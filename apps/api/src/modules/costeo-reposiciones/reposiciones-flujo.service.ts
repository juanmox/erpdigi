import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GoogleSheetsService } from '../../common/google-sheets/google-sheets.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { nombreParaHistorial } from '../costeo-materiales/materiales-historial';
import { cabeceraDeConsumo, consumoAsignado, redondear4 } from './consumo';
import {
  AsignarConsumoDto,
  ConsumoDefectoDto,
  DevolverReposicionesDto,
  EntregarRequisicionesDto,
  PasarSinValidacionDto,
  ValidarReposicionesDto,
} from './dto/flujo-reposicion.dto';
import {
  type CambioReposicion,
  crearEventosReposicion,
  ESTADOS_AUTORIZADOS,
  eventosDelCiclo,
  motivoNoPuedeValidar,
  NOMBRE_PASO,
  PASO_ASIGNACION,
  PASO_AUTORIZACION,
  PASO_ENTREGA,
  PASO_IMPRESION,
  PASO_PREPARACION,
  pasoActual,
  PERMISO_ASIGNAR_IMPRESORA,
  PERMISO_CORREGIR_CONSUMO,
  PERMISO_SIN_VALIDACION,
  permisoDelPaso,
} from './flujo';
import { espejarReposicionEnSheets } from './reposiciones-espejo';
import { INCLUDE_REPOSICION } from './reposiciones-include';
import { ReposicionesSolicitudService } from './reposiciones-solicitud.service';

type TxCliente = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

export interface FallaLote {
  idReposicion: number;
  codigo: string | null;
  motivo: string;
  /** La impresora no tiene rollo montado ahora: se puede reintentar con otra. */
  sinRollo?: boolean;
}

/** El consumo de un defecto en una línea, para la línea de tiempo. */
function textoConsumo(
  impresora: string | undefined,
  tela: string | undefined,
  papel: number,
  yardasTela: number,
): string | null {
  return tela
    ? `${impresora ?? 'sin impresora'} · ${tela} · ${papel} yd papel · ${yardasTela} yd tela`
    : null;
}

/** Texto de un error para el resumen del lote. */
function mensajeDe(e: unknown): string {
  if (e instanceof HttpException) {
    const r = e.getResponse();
    if (typeof r === 'string') return r;
    const m = (r as { message?: unknown }).message;
    return Array.isArray(m)
      ? m.join('; ')
      : typeof m === 'string'
        ? m
        : e.message;
  }
  return e instanceof Error ? e.message : String(e);
}

const esSinRollo = (e: unknown) =>
  e instanceof HttpException &&
  (e.getResponse() as { motivo?: string })?.motivo === 'SIN_ROLLO_MONTADO';

/**
 * El flujo de validaciones de una reposición: validar, devolver, imprimir la
 * requisición y despachar.
 *
 * Todo va POR LOTE y con UNA TRANSACCIÓN POR REPOSICIÓN (igual que el envío masivo
 * de Impresión de OPs): se cargan 100-200 reposiciones por día, y si 3 de 50
 * fallan —una impresora sin rollo, otro validador que se adelantó— no tiene
 * sentido perder las otras 47.
 */
@Injectable()
export class ReposicionesFlujoService {
  private readonly logger = new Logger(ReposicionesFlujoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly googleSheets: GoogleSheetsService,
    private readonly solicitudes: ReposicionesSolicitudService,
  ) {}

  /** Bloquea la fila y la devuelve, solo si es de la empresa. */
  private async bloquear(
    tx: TxCliente,
    idReposicion: number,
    idEmpresa: number,
  ) {
    const filas = await tx.$queryRaw<{ id_reposicion: number }[]>`
      SELECT r.id_reposicion
      FROM costeo.reposicion r
      JOIN costeo.orden_produccion op ON op.id_orden_produccion = r.id_orden_produccion
      WHERE r.id_reposicion = ${idReposicion} AND op.id_empresa = ${idEmpresa}
      FOR UPDATE OF r`;
    if (filas.length === 0)
      throw new NotFoundException('Reposición no encontrada');
    return tx.reposicion.findUniqueOrThrow({
      where: { idReposicion },
      include: {
        eventos: {
          select: { accion: true, paso: true, idUsuario: true, creadoEn: true },
        },
        ordenProduccion: { select: { codigo: true } },
      },
    });
  }

  private async codigos(ids: number[]) {
    const filas = await this.prisma.reposicion.findMany({
      where: { idReposicion: { in: ids } },
      select: {
        idReposicion: true,
        codigoRepo: true,
        ordenProduccion: { select: { codigo: true } },
      },
    });
    return new Map(
      filas.map((f) => [
        f.idReposicion,
        `${f.ordenProduccion.codigo}-${f.codigoRepo}`,
      ]),
    );
  }

  // ── Validar ───────────────────────────────────────────────────────────

  async validarLote(
    dto: ValidarReposicionesDto,
    usuario: { sub: number; permisos: string[] },
    idEmpresa: number,
  ) {
    const permiso = permisoDelPaso(dto.paso);
    if (!permiso || !usuario.permisos.includes(permiso))
      throw new ForbiddenException(
        `No tenés permiso para validar el paso ${dto.paso} (${NOMBRE_PASO[dto.paso] ?? ''}).`,
      );

    const usuarioNombre = await nombreParaHistorial(this.prisma, usuario.sub);
    const ids = [...new Set(dto.ids)];
    const codigos = await this.codigos(ids);
    const hechas: number[] = [];
    const autorizadas: number[] = [];
    const fallidas: FallaLote[] = [];

    for (const id of ids) {
      try {
        const r = await this.prisma.$transaction(
          (tx) =>
            this.validarUna(tx, id, dto, usuario, usuarioNombre, idEmpresa),
          { timeout: 20_000 },
        );
        hechas.push(id);
        // Solo se espeja lo que de verdad salió del rollo: una autorizada sin consumo
        // (o sin rollo) se espeja cuando el equipo de impresión lo asigne.
        if (r.autorizada && r.descontada) autorizadas.push(id);
      } catch (e) {
        fallidas.push({
          idReposicion: id,
          codigo: codigos.get(id) ?? null,
          motivo: mensajeDe(e),
          ...(esSinRollo(e) ? { sinRollo: true } : {}),
        });
      }
    }

    if (hechas.length > 0)
      await this.auditoria.registrar({
        idUsuario: usuario.sub,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: {
          validadas: hechas.length,
          paso: dto.paso,
          ...(dto.paso === PASO_AUTORIZACION
            ? { autorizadas: autorizadas.length }
            : {}),
        },
      });

    // Al autorizar sale el papel del rollo: recién ahí se espeja a los Sheets.
    if (autorizadas.length > 0) void this.espejar(autorizadas, idEmpresa);

    return { hechas: hechas.length, idsHechas: hechas, fallidas };
  }

  private async validarUna(
    tx: TxCliente,
    id: number,
    dto: ValidarReposicionesDto,
    usuario: { sub: number; permisos: string[] },
    usuarioNombre: string,
    idEmpresa: number,
  ): Promise<{ autorizada: boolean; descontada: boolean }> {
    const r = await this.bloquear(tx, id, idEmpresa);
    const motivo = motivoNoPuedeValidar(
      r,
      r.eventos,
      dto.paso,
      usuario.sub,
      usuario.permisos,
    );
    if (motivo) throw new ConflictException(motivo);

    const ahora = new Date();
    const desde = r.estadoDesde ?? r.creadoEn;
    const cambios: CambioReposicion[] = [];
    let descontada = false;

    if (dto.paso < PASO_AUTORIZACION) {
      await tx.reposicion.update({
        where: { idReposicion: id },
        data: { pasoPendiente: dto.paso + 1, estadoDesde: ahora },
      });
    } else {
      // ── Paso 6: autorización. El papel sale del rollo si el consumo ya está
      // asignado y hay rollo; si no, queda pendiente y NO frena la autorización:
      // lo resuelve el equipo de impresión al asignarlo. ──
      const aut = await this.autorizarEnTx(tx, r, {
        idUsuario: usuario.sub,
        ahora,
        estadoFinal: 'POR_IMPRIMIR',
      });
      descontada = aut.descontada;
      cambios.push(...aut.cambios);
    }

    await crearEventosReposicion(tx, [
      {
        idEmpresa,
        idReposicion: id,
        accion: 'VALIDAR',
        paso: dto.paso,
        desde,
        ahora,
        cambios,
        idUsuario: usuario.sub,
        usuarioNombre,
      },
    ]);
    return { autorizada: dto.paso === PASO_AUTORIZACION, descontada };
  }

  /**
   * Resuelve el rollo montado en cada impresora y descuenta el papel (un `consumo_papel`
   * por rollo, con la suma de los defectos que salieron de él). Es TODO O NADA: si una
   * impresora no tiene rollo, no se descuenta ninguna y se devuelve cuál fue.
   *
   * Nunca contra la fecha que se tecleó en la reposición. En el flujo se usa `ahora`:
   * se reimprime después de autorizar. En las que se autorizaron AL REGISTRAR (sin
   * validaciones) viene `registradaEn`: la asignación puede llegar horas más tarde, y
   * para entonces el rollo puede ser otro. Si en ese momento la impresora no tenía
   * ninguno, se usa el de ahora.
   */
  private async descontarEnTx(
    tx: TxCliente,
    r: {
      idReposicion: number;
      idOrdenProduccion: number;
      idImpresora: number | null;
    },
    o: { idUsuario: number; ahora: Date; registradaEn?: Date },
  ): Promise<
    | {
        ok: true;
        /** Rollos usados, en texto: el NRollo de los Sheets. */
        nrollo: string;
        /** Los del defecto principal, para la cabecera (null si no hubo papel). */
        idMontajeRollo: number | null;
        idTipoPapel: number | null;
        alRegistrar: boolean;
      }
    | { ok: false; idImpresora: number }
  > {
    const defectos = await tx.reposicionDefecto.findMany({
      where: { idReposicion: r.idReposicion, yardasPapel: { gt: 0 } },
      select: {
        idReposicionDefecto: true,
        idImpresora: true,
        yardasPapel: true,
      },
      orderBy: { orden: 'asc' },
    });
    const porImpresora = new Map<number, { ids: number[]; yardas: number }>();
    for (const d of defectos) {
      const id = (d.idImpresora ?? r.idImpresora)!;
      const g = porImpresora.get(id) ?? { ids: [], yardas: 0 };
      g.ids.push(d.idReposicionDefecto);
      g.yardas = redondear4(g.yardas + Number(d.yardasPapel));
      porImpresora.set(id, g);
    }

    const montadoEn = async (idImpresora: number, momento: Date) => {
      const res = await tx.$queryRaw<{ id_montaje: number | null }[]>`
        SELECT costeo.fn_rollo_en(${idImpresora}, ${momento}::timestamptz) AS id_montaje`;
      return res[0]?.id_montaje ?? null;
    };
    // Primero se resuelven TODOS los rollos: o salen todos o ninguno.
    const resueltos: {
      idImpresora: number;
      idMontajeRollo: number;
      momento: Date;
      ids: number[];
      yardas: number;
    }[] = [];
    for (const [idImpresora, g] of porImpresora) {
      let momento = o.registradaEn ?? o.ahora;
      let idMontajeRollo = await montadoEn(idImpresora, momento);
      if (idMontajeRollo == null && o.registradaEn) {
        momento = o.ahora;
        idMontajeRollo = await montadoEn(idImpresora, momento);
      }
      if (idMontajeRollo == null) return { ok: false, idImpresora };
      resueltos.push({ idImpresora, idMontajeRollo, momento, ...g });
    }

    const codigos: string[] = [];
    let principal: { idMontajeRollo: number; idTipoPapel: number } | null =
      null;
    for (const x of resueltos) {
      const montaje = await tx.montajeRollo.findUniqueOrThrow({
        where: { idMontajeRollo: x.idMontajeRollo },
        include: { rolloPapel: { include: { facturaPapel: true } } },
      });
      const idTipoPapel = montaje.rolloPapel.idTipoPapel;
      await tx.consumoPapel.create({
        data: {
          fecha: x.momento,
          origen: 'REPOSICION',
          idOrdenProduccion: r.idOrdenProduccion,
          idReposicion: r.idReposicion,
          idImpresora: x.idImpresora,
          idMontajeRollo: x.idMontajeRollo,
          idTipoPapel,
          consumoYd: x.yardas,
          creadoPor: o.idUsuario,
        },
      });
      await tx.reposicionDefecto.updateMany({
        where: { idReposicionDefecto: { in: x.ids } },
        data: {
          idImpresora: x.idImpresora,
          idMontajeRollo: x.idMontajeRollo,
          idTipoPapel,
        },
      });
      // `resueltos` va en el orden de los defectos: el primero es el principal.
      principal ??= { idMontajeRollo: x.idMontajeRollo, idTipoPapel };
      // Mismo formato que costeo.v_rollo_codigo.
      codigos.push(
        `${montaje.rolloPapel.facturaPapel.numeroFactura}-${montaje.rolloPapel.facturaPapel.totalRollos}-${montaje.rolloPapel.secuencia}`,
      );
    }
    return {
      ok: true,
      nrollo: codigos.join(', '),
      idMontajeRollo: principal?.idMontajeRollo ?? null,
      idTipoPapel: principal?.idTipoPapel ?? null,
      alRegistrar: resueltos.some((x) => x.momento !== o.ahora),
    };
  }

  private async errorSinRollo(tx: TxCliente, idImpresora: number) {
    const imp = await tx.impresora.findUnique({ where: { idImpresora } });
    return new ConflictException({
      message: `La ${imp?.codigo ?? 'impresora'} no tiene ningún rollo montado ahora: montá uno, o elegí otra impresora que sí lo tenga.`,
      motivo: 'SIN_ROLLO_MONTADO',
      idImpresora,
    });
  }

  /**
   * Deja una reposición autorizada y, si ya se puede, descuenta el papel del rollo. Lo
   * comparten el paso 6 del flujo (estado `POR_IMPRIMIR`) y el modo sin validaciones
   * (estado `HISTORICA`, que se imprime y se anula como siempre).
   *
   * ⚠️ AUTORIZAR NUNCA FALLA por el consumo: lo asigna el equipo de impresión y puede
   * tardar. Si todavía falta, o una impresora no tiene rollo montado, la reposición se
   * autoriza igual y queda con `descuentoPendiente`; el papel sale del rollo cuando se
   * asigne (ver `asignarConsumoLote`). Es lo que evita que impresión frene el flujo.
   */
  async autorizarEnTx(
    tx: TxCliente,
    r: {
      idReposicion: number;
      idOrdenProduccion: number;
      tipo: string;
      consumoAsignadoEn: Date | null;
      idImpresora: number | null;
    },
    o: {
      idUsuario: number;
      ahora: Date;
      estadoFinal: 'POR_IMPRIMIR' | 'HISTORICA';
      /**
       * Registrar sin validaciones con los consumos ya capturados: si una impresora no
       * tiene rollo montado se LANZA (`SIN_ROLLO_MONTADO`) en vez de dejar el papel
       * pendiente, y quien llama está en una transacción, así que no se registra nada.
       */
      exigirRollo?: boolean;
    },
  ): Promise<{
    descontada: boolean;
    cambios: CambioReposicion[];
  }> {
    const cambios: CambioReposicion[] = [];
    let descontada = false;
    const datos: Prisma.ReposicionUncheckedUpdateInput = {
      estado: o.estadoFinal,
      pasoPendiente: null,
      estadoDesde: o.ahora,
    };
    if (r.tipo === 'REIMPRESION') {
      if (!consumoAsignado(r)) {
        datos.descuentoPendiente = true;
        cambios.push({
          campo: 'Papel',
          antes: null,
          despues: 'Pendiente: falta que impresión asigne el consumo',
        });
      } else {
        const d = await this.descontarEnTx(tx, r, o);
        if (d.ok) {
          descontada = true;
          datos.idMontajeRollo = d.idMontajeRollo;
          datos.idTipoPapel = d.idTipoPapel;
          datos.descuentoPendiente = false;
          cambios.push({
            campo: 'Papel',
            antes: null,
            despues: `Descontado del rollo ${d.nrollo}`,
          });
        } else if (o.exigirRollo) {
          throw await this.errorSinRollo(tx, d.idImpresora);
        } else {
          datos.descuentoPendiente = true;
          const imp = await tx.impresora.findUnique({
            where: { idImpresora: d.idImpresora },
          });
          cambios.push({
            campo: 'Papel',
            antes: null,
            despues: `Pendiente: la ${imp?.codigo ?? 'impresora'} no tiene rollo montado`,
          });
        }
      }
    }
    await tx.reposicion.update({
      where: { idReposicion: r.idReposicion },
      data: datos,
    });
    return { descontada, cambios };
  }

  /** ¿La empresa tiene prendido el modo transitorio sin validaciones? */
  async modoSinValidacion(idEmpresa: number): Promise<boolean> {
    const e = await this.prisma.empresa.findUnique({
      where: { idEmpresa },
      select: { reposicionesConValidacion: true },
    });
    return e ? !e.reposicionesConValidacion : false;
  }

  /**
   * Autoriza de una vez lo que ya estaba esperando validación cuando se prendió el
   * modo sin validaciones (la reposición que se quedó a mitad de camino). Solo
   * funciona con el modo prendido, y es del mismo nivel de confianza que crear en
   * ese modo: el permiso es `costeo.reposicion.crear`.
   */
  async autorizarDirectoLote(
    ids: number[],
    usuario: { sub: number; permisos: string[] },
    idEmpresa: number,
  ) {
    if (!(await this.modoSinValidacion(idEmpresa)))
      throw new ConflictException(
        'El modo sin validaciones está apagado: las reposiciones siguen el flujo de validaciones.',
      );
    const usuarioNombre = await nombreParaHistorial(this.prisma, usuario.sub);
    const unicos = [...new Set(ids)];
    const codigos = await this.codigos(unicos);
    const hechas: number[] = [];
    const autorizadas: number[] = [];
    const fallidas: FallaLote[] = [];

    for (const id of unicos) {
      try {
        const res = await this.prisma.$transaction(
          async (tx) => {
            const r = await this.bloquear(tx, id, idEmpresa);
            if (r.anuladoEn)
              throw new ConflictException('La reposición está anulada.');
            if (r.estado === 'DEVUELTA')
              throw new ConflictException(
                'Está devuelta: corregila primero y después se autoriza.',
              );
            if (r.estado !== 'EN_VALIDACION')
              throw new ConflictException('Ya no está esperando validación.');
            const ahora = new Date();
            const aut = await this.autorizarEnTx(tx, r, {
              idUsuario: usuario.sub,
              ahora,
              estadoFinal: 'HISTORICA',
            });
            await crearEventosReposicion(tx, [
              {
                idEmpresa,
                idReposicion: id,
                accion: 'SIN_VALIDACION',
                paso: PASO_AUTORIZACION,
                desde: r.estadoDesde ?? r.creadoEn,
                ahora,
                motivo: 'Autorizada sin validaciones (modo transitorio)',
                cambios: aut.cambios,
                idUsuario: usuario.sub,
                usuarioNombre,
              },
            ]);
            return aut;
          },
          { timeout: 20_000 },
        );
        hechas.push(id);
        if (res.descontada) autorizadas.push(id);
      } catch (e) {
        fallidas.push({
          idReposicion: id,
          codigo: codigos.get(id) ?? null,
          motivo: mensajeDe(e),
          ...(esSinRollo(e) ? { sinRollo: true } : {}),
        });
      }
    }

    if (hechas.length > 0) {
      await this.auditoria.registrar({
        idUsuario: usuario.sub,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: { autorizadasSinValidacion: hechas.length },
      });
      if (autorizadas.length > 0) void this.espejar(autorizadas, idEmpresa);
    }
    return { hechas: hechas.length, idsHechas: hechas, fallidas };
  }

  /**
   * Pasa a SIN validaciones una reposición que se registró CON validaciones y todavía
   * está en el flujo (se eligió mal la ruta al registrarla). En vez de anularla y
   * capturarla de nuevo: se autoriza ya mismo, con los consumos que se indican, y el
   * papel sale del rollo y se copia a Sheets en ese acto.
   *
   * Es la mitad de "elegir la ruta" que sí se puede deshacer. El otro sentido (de sin
   * validaciones a con validaciones) NO existe: el papel ya salió del rollo y lo
   * escrito en Sheets no se puede retirar (las anulaciones no se reflejan allá).
   *
   * Lo pueden hacer quienes eligen la ruta (`costeo.reposicion.sin_validacion`) y los
   * administradores (`costeo.reposicion.editar`). Con motivo obligatorio. Si una
   * impresora no tiene rollo montado se rechaza y no cambia nada.
   */
  async pasarASinValidacion(
    id: number,
    dto: PasarSinValidacionDto,
    usuario: { sub: number; permisos: string[] },
    idEmpresa: number,
  ) {
    if (
      !usuario.permisos.includes(PERMISO_SIN_VALIDACION) &&
      !usuario.permisos.includes('costeo.reposicion.editar')
    )
      throw new ForbiddenException(
        'No tenés permiso para pasar una reposición a sin validaciones.',
      );
    const usuarioNombre = await nombreParaHistorial(this.prisma, usuario.sub);
    const motivo = dto.motivo.trim();

    const aut = await this.prisma.$transaction(
      async (tx) => {
        const r = await this.bloquear(tx, id, idEmpresa);
        if (r.anuladoEn)
          throw new ConflictException('La reposición está anulada.');
        if (r.estado === 'DEVUELTA')
          throw new ConflictException(
            'Está devuelta: corregila primero y después se pasa a sin validaciones.',
          );
        if (r.estado !== 'EN_VALIDACION')
          throw new ConflictException('Ya no está esperando validación.');

        const ahora = new Date();
        const cambios: CambioReposicion[] = [];
        let actual: typeof r = r;
        if (r.tipo === 'REIMPRESION') {
          if (!dto.defectos || dto.defectos.length === 0)
            throw new BadRequestException(
              'Faltan los consumos de cada defecto: impresora, tela y yardas.',
            );
          const c = await this.escribirConsumos(tx, id, dto.defectos);
          cambios.push(...c.cambios);
          actual = {
            ...r,
            ...(await tx.reposicion.update({
              where: { idReposicion: id },
              data: {
                ...c.cabecera,
                consumoAsignadoEn: ahora,
                consumoAsignadoPor: usuario.sub,
              },
            })),
          };
        } else if (dto.defectos && dto.defectos.length > 0) {
          throw new BadRequestException(
            'Una reposición de materiales no lleva papel ni tela.',
          );
        }

        const resultado = await this.autorizarEnTx(tx, actual, {
          idUsuario: usuario.sub,
          ahora,
          estadoFinal: 'HISTORICA',
          exigirRollo: true,
        });
        await crearEventosReposicion(tx, [
          {
            idEmpresa,
            idReposicion: id,
            accion: 'SIN_VALIDACION',
            paso: PASO_AUTORIZACION,
            desde: r.estadoDesde ?? r.creadoEn,
            ahora,
            motivo: `Pasada a sin validaciones: ${motivo}`,
            cambios: [...cambios, ...resultado.cambios],
            idUsuario: usuario.sub,
            usuarioNombre,
          },
        ]);
        return resultado;
      },
      { timeout: 20_000 },
    );

    await this.auditoria.registrar({
      idUsuario: usuario.sub,
      entidad: 'costeo.reposicion',
      idEntidad: String(id),
      accion: 'UPDATE',
      datosNuevos: { pasadaASinValidacion: true, motivo },
    });
    if (aut.descontada) void this.espejar([id], idEmpresa);
    return { idReposicion: id, descontada: aut.descontada };
  }

  // ── Asignar el consumo (equipo de impresión) ──────────────────────────

  /**
   * Asigna (o reasigna) el consumo de una o varias reposiciones: por cada defecto, la
   * impresora, la tela y las yardas de papel y tela. Lo hace el EQUIPO DE IMPRESIÓN
   * —no quien crea ni quien valida— y vale en cualquier estado salvo anulada, mientras
   * el papel todavía no haya salido del rollo.
   *
   * Si la reposición ya estaba autorizada con el descuento pendiente, descuenta en el
   * acto (contra qué rollo: ver `descontarEnTx`) y recién ahí se espeja a Sheets.
   * Si una impresora no tiene rollo montado se rechaza y NO se guarda nada: dejar el
   * consumo asignado sin poder descontarlo dejaría el dato a medias.
   *
   * Cambiar el consumo de una reposición ya descontada no se permite: movería el papel
   * de un rollo a otro, y Sheets quedaría con la fila vieja (el espejo solo agrega).
   */
  async asignarConsumoLote(
    dto: AsignarConsumoDto,
    usuario: { sub: number; permisos: string[] },
    idEmpresa: number,
  ) {
    const puedeAsignar = usuario.permisos.includes(PERMISO_ASIGNAR_IMPRESORA);
    const puedeCorregir = usuario.permisos.includes(PERMISO_CORREGIR_CONSUMO);
    if (!puedeAsignar && !puedeCorregir)
      throw new ForbiddenException(
        'No tenés permiso para asignar ni corregir consumos.',
      );
    // CORRECCIÓN (Auditoría y Administración): con motivo, solo sobre lo que ya tiene consumo
    // y sigue en validación. Sin permiso de asignar el motivo es obligatorio.
    const motivo = dto.motivo?.trim() || null;
    if (!puedeAsignar && !motivo)
      throw new BadRequestException('Escribí el motivo de la corrección.');
    const correccion = puedeCorregir ? motivo : null;
    const usuarioNombre = await nombreParaHistorial(this.prisma, usuario.sub);
    // Si una reposición viene dos veces, vale la última.
    const porId = new Map(dto.items.map((i) => [i.idReposicion, i.defectos]));
    const ids = [...porId.keys()];
    const codigos = await this.codigos(ids);
    const hechas: number[] = [];
    const espejables: number[] = [];
    const fallidas: FallaLote[] = [];

    for (const id of ids) {
      try {
        const descontada = await this.prisma.$transaction(
          (tx) =>
            this.asignarUna(
              tx,
              id,
              porId.get(id)!,
              usuario.sub,
              usuarioNombre,
              idEmpresa,
              correccion,
            ),
          { timeout: 20_000 },
        );
        hechas.push(id);
        if (descontada) espejables.push(id);
      } catch (e) {
        fallidas.push({
          idReposicion: id,
          codigo: codigos.get(id) ?? null,
          motivo: mensajeDe(e),
          ...(esSinRollo(e) ? { sinRollo: true } : {}),
        });
      }
    }

    if (hechas.length > 0)
      await this.auditoria.registrar({
        idUsuario: usuario.sub,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: correccion
          ? { consumoCorregido: hechas.length, motivo: correccion }
          : { consumoAsignado: hechas.length },
      });
    if (espejables.length > 0) void this.espejar(espejables, idEmpresa);

    return { hechas: hechas.length, idsHechas: hechas, fallidas };
  }

  /**
   * Valida el consumo de uno o varios defectos contra los catálogos (impresora activa,
   * tela activa de la categoría Telas, impresora obligatoria si gastó papel) y lo deja
   * normalizado. No escribe nada. `consumos[i]` es el defecto i del formulario o de la
   * reposición: los mensajes lo nombran como "Defecto i+1".
   *
   * Lo comparten la asignación de impresión, el registro sin validaciones y la
   * corrección de quien creó la reposición, para que las tres exijan exactamente lo mismo.
   */
  async resolverConsumos(
    tx: TxCliente,
    consumos: {
      idImpresora?: number | null;
      idInsumoTela: number;
      yardasPapel: number;
      yardasTela: number;
    }[],
    /** Número de defecto (1, 2…) de cada entrada para los mensajes; por defecto, su posición. */
    numeros: number[] = consumos.map((_, i) => i + 1),
  ): Promise<
    {
      idImpresora: number | null;
      idInsumoTela: number;
      yardasPapel: number;
      yardasTela: number;
      codigoImpresora: string | undefined;
      codigoTela: string;
    }[]
  > {
    const [impresoras, telas] = await Promise.all([
      tx.impresora.findMany({
        where: {
          idImpresora: { in: consumos.flatMap((c) => c.idImpresora ?? []) },
          activo: true,
        },
        select: { idImpresora: true, codigo: true },
      }),
      tx.insumo.findMany({
        where: {
          idInsumo: { in: consumos.map((c) => c.idInsumoTela) },
          activo: true,
          categoria: { nombre: 'Telas' },
        },
        select: { idInsumo: true, codigo: true },
      }),
    ]);
    return consumos.map((c, i) => {
      const yardasPapel = redondear4(c.yardasPapel);
      const impresora = impresoras.find((x) => x.idImpresora === c.idImpresora);
      const tela = telas.find((x) => x.idInsumo === c.idInsumoTela);
      const n = numeros[i];
      if (c.idImpresora != null && !impresora)
        throw new ConflictException(
          `Defecto ${n}: esa impresora no existe o está retirada.`,
        );
      if (yardasPapel > 0 && !impresora)
        throw new ConflictException(`Defecto ${n}: falta la impresora.`);
      if (!tela)
        throw new ConflictException(
          `Defecto ${n}: la tela no existe, está retirada o no es de la categoría Telas.`,
        );
      return {
        idImpresora: impresora?.idImpresora ?? null,
        idInsumoTela: tela.idInsumo,
        yardasPapel,
        yardasTela: redondear4(c.yardasTela),
        codigoImpresora: impresora?.codigo,
        codigoTela: tela.codigo,
      };
    });
  }

  /**
   * Valida y escribe el consumo de CADA defecto de una reposición: impresora, tela y
   * yardas. Lo comparten la asignación del equipo de impresión (`asignarUna`) y el
   * registro sin validaciones, donde la persona lo captura en el propio formulario.
   *
   * No toca la cabecera ni el estado: devuelve lo que la cabecera debe guardar y los
   * cambios para la línea de tiempo. Si algo no cuadra lanza, y quien llama está dentro
   * de una transacción, así que no queda nada a medias.
   */
  async escribirConsumos(
    tx: TxCliente,
    idReposicion: number,
    consumos: ConsumoDefectoDto[],
  ): Promise<{
    cabecera: ReturnType<typeof cabeceraDeConsumo>;
    cambios: CambioReposicion[];
  }> {
    const defectos = await tx.reposicionDefecto.findMany({
      where: { idReposicion },
      orderBy: { orden: 'asc' },
      include: {
        impresora: { select: { codigo: true } },
        insumoTela: { select: { codigo: true } },
      },
    });
    const porDefecto = new Map(consumos.map((c) => [c.idReposicionDefecto, c]));
    if (
      porDefecto.size !== defectos.length ||
      defectos.some((d) => !porDefecto.has(d.idReposicionDefecto))
    )
      throw new ConflictException(
        'Los defectos no coinciden con los de la reposición: recargá y volvé a intentar.',
      );

    const resueltos = await this.resolverConsumos(
      tx,
      defectos.map((d) => porDefecto.get(d.idReposicionDefecto)!),
    );

    const nuevos = defectos.map((d, i) => {
      const r = resueltos[i];
      return {
        idReposicionDefecto: d.idReposicionDefecto,
        idImpresora: r.idImpresora,
        idInsumoTela: r.idInsumoTela,
        yardasPapel: r.yardasPapel,
        yardasTela: r.yardasTela,
        antes: textoConsumo(
          d.impresora?.codigo,
          d.insumoTela?.codigo,
          Number(d.yardasPapel),
          Number(d.yardasTela),
        ),
        despues: textoConsumo(
          r.codigoImpresora,
          r.codigoTela,
          r.yardasPapel,
          r.yardasTela,
        ),
      };
    });
    const cabecera = cabeceraDeConsumo(nuevos);
    if (cabecera.yardasPapel <= 0)
      throw new ConflictException(
        'Faltan las yardas de papel: al menos un defecto tiene que haber gastado.',
      );

    for (const n of nuevos)
      await tx.reposicionDefecto.update({
        where: { idReposicionDefecto: n.idReposicionDefecto },
        data: {
          idImpresora: n.idImpresora,
          idInsumoTela: n.idInsumoTela,
          yardasPapel: n.yardasPapel,
          yardasTela: n.yardasTela,
        },
      });

    const cambios: CambioReposicion[] = nuevos.map((n, i) => ({
      campo: `Defecto ${i + 1}`,
      antes: n.antes,
      despues: n.despues,
    }));
    return { cabecera, cambios };
  }

  /** Devuelve true si además descontó el papel del rollo. */
  private async asignarUna(
    tx: TxCliente,
    id: number,
    consumos: ConsumoDefectoDto[],
    idUsuario: number,
    usuarioNombre: string,
    idEmpresa: number,
    /** Motivo de una CORRECCIÓN (Auditoría/Administración); null = asignación de impresión. */
    correccion: string | null = null,
  ): Promise<boolean> {
    const r = await this.bloquear(tx, id, idEmpresa);
    if (r.anuladoEn) throw new ConflictException('La reposición está anulada.');
    if (r.tipo !== 'REIMPRESION')
      throw new ConflictException(
        'Una reposición de materiales no lleva papel ni tela.',
      );
    const autorizada = (ESTADOS_AUTORIZADOS as string[]).includes(r.estado);
    if (r.idMontajeRollo != null || (autorizada && !r.descuentoPendiente))
      throw new ConflictException(
        'El papel de esta reposición ya salió del rollo: para cambiar el consumo hay que anularla y registrarla de nuevo.',
      );
    if (correccion != null) {
      // Corregir NO es asignar: solo vale sobre lo que ya tiene consumo y sigue esperando
      // validación. Una devuelta la corrige quien la creó; una sin consumo, impresión.
      if (r.estado !== 'EN_VALIDACION')
        throw new ConflictException(
          r.estado === 'DEVUELTA'
            ? 'Está devuelta: el consumo lo corrige quien la creó, al corregirla.'
            : 'Solo se corrige el consumo de una reposición que está esperando validación.',
        );
      if (!consumoAsignado(r))
        throw new ConflictException(
          'Todavía no tiene consumos: los asigna el equipo de impresión.',
        );
    }

    const { cabecera, cambios } = await this.escribirConsumos(tx, id, consumos);

    const ahora = new Date();
    const datos: Prisma.ReposicionUncheckedUpdateInput = {
      ...cabecera,
      consumoAsignadoEn: ahora,
      consumoAsignadoPor: idUsuario,
    };
    let descontada = false;
    if (autorizada && r.descuentoPendiente) {
      const alRegistrar = await tx.reposicionEvento.findFirst({
        where: { idReposicion: id, accion: 'SIN_VALIDACION' },
        orderBy: { creadoEn: 'desc' },
        select: { creadoEn: true },
      });
      const d = await this.descontarEnTx(
        tx,
        { ...r, idImpresora: cabecera.idImpresora },
        { idUsuario, ahora, registradaEn: alRegistrar?.creadoEn },
      );
      if (!d.ok) throw await this.errorSinRollo(tx, d.idImpresora);
      datos.idMontajeRollo = d.idMontajeRollo;
      datos.idTipoPapel = d.idTipoPapel;
      datos.descuentoPendiente = false;
      descontada = true;
      cambios.push({
        campo: 'Papel',
        antes: 'Pendiente de descontar',
        despues: `Descontado del rollo ${d.nrollo}${d.alRegistrar ? ' (el montado cuando se registró)' : ''}`,
      });
    }
    if (correccion != null) {
      // Una corrección que no cambia nada no se registra: sería ruido en la línea de tiempo.
      const reales = cambios.filter((c) => c.antes !== c.despues);
      if (reales.length === 0)
        throw new ConflictException(
          'No cambió ningún valor: el consumo es el mismo que ya tenía.',
        );
      await tx.reposicion.update({ where: { idReposicion: id }, data: datos });
      // Se queda en el mismo paso: las validaciones ya hechas siguen valiendo y quien
      // corrige no devuelve nada ni empieza de cero. El rastro es el evento y su motivo.
      await crearEventosReposicion(tx, [
        {
          idEmpresa,
          idReposicion: id,
          accion: 'EDITAR',
          paso: pasoActual(r.estado, r.pasoPendiente),
          desde: ahora,
          ahora,
          motivo: `Consumo corregido: ${correccion}`,
          cambios: reales,
          idUsuario,
          usuarioNombre,
        },
      ]);
      return false;
    }
    await tx.reposicion.update({ where: { idReposicion: id }, data: datos });
    await crearEventosReposicion(tx, [
      {
        idEmpresa,
        idReposicion: id,
        accion: 'ASIGNAR_IMPRESORA',
        paso: PASO_ASIGNACION,
        // Cuánto tardó el equipo de impresión: desde que se creó. Va en paralelo a la
        // secuencia, así que no cuenta para el semáforo de los cortes.
        desde: r.creadoEn,
        ahora,
        cambios,
        idUsuario,
        usuarioNombre,
      },
    ]);
    return descontada;
  }

  /** Copia a los Google Sheets lo que ya salió del rollo. Nunca lanza. */
  async espejar(ids: number[], idEmpresa: number) {
    try {
      const empresa = await this.prisma.empresa.findUnique({
        where: { idEmpresa },
        select: { espejaSheets: true },
      });
      if (!empresa?.espejaSheets) return;
      const detalles = await this.prisma.reposicion.findMany({
        where: { idReposicion: { in: ids } },
        include: INCLUDE_REPOSICION,
        orderBy: { idReposicion: 'asc' },
      });
      // ⚠️ Las de MATERIALES NO se espejan (decisión del usuario, 2026-10-19):
      // la hoja "Registro" no tiene columnas de material.
      for (const d of detalles.filter((x) => x.tipo !== 'MATERIALES'))
        await espejarReposicionEnSheets(this.prisma, this.googleSheets, d);
      await this.solicitudes.enviarPendientes(idEmpresa);
    } catch (e) {
      this.logger.error(`Espejo de reposiciones autorizadas: ${mensajeDe(e)}`);
    }
  }

  // ── Devolver ──────────────────────────────────────────────────────────

  async devolverLote(
    dto: DevolverReposicionesDto,
    usuario: { sub: number; permisos: string[] },
    idEmpresa: number,
  ) {
    const permiso = permisoDelPaso(dto.paso);
    if (!permiso || !usuario.permisos.includes(permiso))
      throw new ForbiddenException(
        `No tenés permiso para el paso ${dto.paso} (${NOMBRE_PASO[dto.paso] ?? ''}).`,
      );
    const usuarioNombre = await nombreParaHistorial(this.prisma, usuario.sub);
    const ids = [...new Set(dto.ids)];
    const codigos = await this.codigos(ids);
    const hechas: number[] = [];
    const fallidas: FallaLote[] = [];

    for (const id of ids) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const r = await this.bloquear(tx, id, idEmpresa);
          const motivo = motivoNoPuedeValidar(
            r,
            r.eventos,
            dto.paso,
            usuario.sub,
            usuario.permisos,
          );
          if (motivo) throw new ConflictException(motivo);
          const ahora = new Date();
          await tx.reposicion.update({
            where: { idReposicion: id },
            data: {
              estado: 'DEVUELTA',
              pasoPendiente: null,
              estadoDesde: ahora,
            },
          });
          await crearEventosReposicion(tx, [
            {
              idEmpresa,
              idReposicion: id,
              accion: 'DEVOLVER',
              paso: dto.paso,
              desde: r.estadoDesde ?? r.creadoEn,
              ahora,
              motivo: dto.motivo,
              idUsuario: usuario.sub,
              usuarioNombre,
            },
          ]);
        });
        hechas.push(id);
      } catch (e) {
        fallidas.push({
          idReposicion: id,
          codigo: codigos.get(id) ?? null,
          motivo: mensajeDe(e),
        });
      }
    }

    if (hechas.length > 0)
      await this.auditoria.registrar({
        idUsuario: usuario.sub,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: {
          devueltas: hechas.length,
          paso: dto.paso,
          motivo: dto.motivo,
        },
      });

    return { hechas: hechas.length, idsHechas: hechas, fallidas };
  }

  // ── Imprimir la requisición (paso 7) ─────────────────────────────────

  /**
   * La primera impresión le asigna a la requisición un número correlativo POR
   * EMPRESA pero la deja en "por imprimir" hasta que se confirme que salió
   * (`confirmarImpresion`); volver a mandarla antes de confirmar conserva su número
   * y no es copia. Después de confirmada, las siguientes son copias (se cuentan y el
   * impreso sale marcado COPIA). Devuelve lo necesario para imprimir.
   */
  async imprimirRequisiciones(
    ids: number[],
    idUsuario: number,
    idEmpresa: number,
    soloCopias = false,
    talonarios: { idReposicion: number; numeroTalonario: string }[] = [],
  ) {
    const usuarioNombre = await nombreParaHistorial(this.prisma, idUsuario);
    const unicos = [...new Set(ids)];
    const codigos = await this.codigos(unicos);
    const hechas: number[] = [];
    const fallidas: FallaLote[] = [];
    const talonarioDe = new Map(
      talonarios.map((t) => [t.idReposicion, t.numeroTalonario.trim() || null]),
    );

    for (const id of unicos) {
      // Dos personas imprimiendo a la vez pueden calcular el mismo número: el
      // UNIQUE (empresa, número) lo rechaza y se reintenta con el siguiente.
      for (let intento = 1; ; intento++) {
        try {
          await this.prisma.$transaction((tx) =>
            this.imprimirUna(
              tx,
              id,
              idUsuario,
              usuarioNombre,
              idEmpresa,
              soloCopias,
              talonarioDe.get(id) ?? null,
            ),
          );
          hechas.push(id);
          break;
        } catch (e) {
          const choque =
            e instanceof Prisma.PrismaClientKnownRequestError &&
            e.code === 'P2002';
          if (choque && intento < 4) continue;
          fallidas.push({
            idReposicion: id,
            codigo: codigos.get(id) ?? null,
            motivo: mensajeDe(e),
          });
          break;
        }
      }
    }

    if (hechas.length > 0)
      await this.auditoria.registrar({
        idUsuario,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: { requisicionesImpresas: hechas.length },
      });

    const reposiciones = await this.paraImprimir(hechas, idEmpresa);
    return { reposiciones, fallidas };
  }

  /**
   * Cierra el paso 7: quien imprimió confirma que las requisiciones SALIERON. Recién
   * entonces pasan a "por despachar" y el reloj de bodega empieza. Las que no se
   * confirman siguen en "Por imprimir" con su número, listas para volver a mandarse.
   * Confirmar una que ya estaba confirmada no hace nada (doble clic, dos pestañas).
   */
  async confirmarImpresion(
    ids: number[],
    idUsuario: number,
    idEmpresa: number,
  ) {
    const usuarioNombre = await nombreParaHistorial(this.prisma, idUsuario);
    const unicos = [...new Set(ids)];
    const codigos = await this.codigos(unicos);
    const hechas: number[] = [];
    const fallidas: FallaLote[] = [];

    for (const id of unicos) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const r = await this.bloquear(tx, id, idEmpresa);
          if (r.anuladoEn)
            throw new ConflictException('La reposición está anulada.');
          const req = await tx.requisicionReposicion.findUnique({
            where: { idReposicion: id },
          });
          if (!req)
            throw new ConflictException(
              'Todavía no se numeró su requisición: mandala a imprimir primero.',
            );
          if (r.estado !== 'POR_IMPRIMIR') return; // ya confirmada
          const ahora = new Date();
          await tx.requisicionReposicion.update({
            where: { idReposicion: id },
            data: { impresaEn: ahora, impresaPor: idUsuario },
          });
          await tx.reposicion.update({
            where: { idReposicion: id },
            data: { estado: 'POR_DESPACHAR', estadoDesde: ahora },
          });
          await crearEventosReposicion(tx, [
            {
              idEmpresa,
              idReposicion: id,
              accion: 'IMPRIMIR',
              paso: PASO_IMPRESION,
              desde: r.estadoDesde ?? r.creadoEn,
              ahora,
              cambios: req.numeroTalonario
                ? [
                    {
                      campo: 'Nº talonario',
                      antes: null,
                      despues: req.numeroTalonario,
                    },
                  ]
                : undefined,
              idUsuario,
              usuarioNombre,
            },
          ]);
        });
        hechas.push(id);
      } catch (e) {
        fallidas.push({
          idReposicion: id,
          codigo: codigos.get(id) ?? null,
          motivo: mensajeDe(e),
        });
      }
    }

    if (hechas.length > 0)
      await this.auditoria.registrar({
        idUsuario,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: { impresionConfirmada: hechas.length },
      });

    return { hechas: hechas.length, idsHechas: hechas, fallidas };
  }

  private async imprimirUna(
    tx: TxCliente,
    id: number,
    idUsuario: number,
    usuarioNombre: string,
    idEmpresa: number,
    soloCopias = false,
    talonario: string | null = null,
  ) {
    const r = await this.bloquear(tx, id, idEmpresa);
    if (r.anuladoEn) throw new ConflictException('La reposición está anulada.');
    const ahora = new Date();
    const req = await tx.requisicionReposicion.findUnique({
      where: { idReposicion: id },
    });

    if (!req) {
      if (soloCopias)
        throw new ConflictException(
          'Todavía no tiene número de requisición: la numera quien imprime.',
        );
      if (r.tipo === 'REIMPRESION' && !consumoAsignado(r))
        throw new ConflictException(
          'Falta que impresión asigne el consumo (impresora, tela y yardas): sin eso la requisición saldría sin materiales.',
        );
      if (r.estado !== 'POR_IMPRIMIR')
        throw new ConflictException(
          r.estado === 'HISTORICA'
            ? 'Es anterior al flujo de validaciones: no lleva requisición numerada.'
            : 'Todavía no está autorizada para despacho.',
        );
      const max = await tx.requisicionReposicion.aggregate({
        where: { idEmpresa },
        _max: { numero: true },
      });
      // Se numera pero NO avanza: el navegador no avisa si la persona imprimió o
      // cerró el diálogo de impresión, así que el paso 7 se cierra recién cuando
      // quien imprime lo confirma (`confirmarImpresion`). Mientras tanto la
      // requisición sigue en "Por imprimir", ya con su número.
      await tx.requisicionReposicion.create({
        data: {
          idEmpresa,
          numero: (max._max.numero ?? 0) + 1,
          idReposicion: id,
          impresaEn: ahora,
          impresaPor: idUsuario,
          ultimaImpresionEn: ahora,
          numeroTalonario: talonario,
        },
      });
      return;
    }

    // Ya numerada pero sin confirmar que salió impresa: volver a mandarla NO es una
    // copia (conserva su número y no suma impresiones); solo se actualiza el talonario
    // si lo corrigieron.
    if (r.estado === 'POR_IMPRIMIR') {
      if (soloCopias)
        throw new ConflictException(
          'Está numerada pero falta que quien imprime confirme que salió impresa.',
        );
      await tx.requisicionReposicion.update({
        where: { idReposicion: id },
        data: {
          ultimaImpresionEn: ahora,
          ...(talonario && talonario !== req.numeroTalonario
            ? { numeroTalonario: talonario }
            : {}),
        },
      });
      return;
    }

    // Copia: no mueve el estado ni el reloj.
    await tx.requisicionReposicion.update({
      where: { idReposicion: id },
      data: { impresiones: { increment: 1 }, ultimaImpresionEn: ahora },
    });
    await crearEventosReposicion(tx, [
      {
        idEmpresa,
        idReposicion: id,
        accion: 'REIMPRIMIR',
        paso: PASO_IMPRESION,
        desde: ahora,
        ahora,
        idUsuario,
        usuarioNombre,
      },
    ]);
  }

  /**
   * Anota (o corrige) el número del talonario físico de una requisición ya numerada.
   * Es el respaldo de quien cerró el modal de la impresión sin escribirlo: se puede
   * hacer en cualquier momento, incluso después de entregada.
   */
  async editarTalonario(
    id: number,
    numeroTalonario: string,
    idUsuario: number,
    idEmpresa: number,
  ) {
    const talonario = numeroTalonario.trim();
    if (!talonario)
      throw new BadRequestException('Escribí el número del talonario.');
    const usuarioNombre = await nombreParaHistorial(this.prisma, idUsuario);
    const cambio = await this.prisma.$transaction(async (tx) => {
      const r = await this.bloquear(tx, id, idEmpresa);
      if (r.anuladoEn)
        throw new ConflictException('La reposición está anulada.');
      const req = await tx.requisicionReposicion.findUnique({
        where: { idReposicion: id },
      });
      if (!req)
        throw new ConflictException(
          'Todavía no tiene requisición: el talonario se anota al imprimirla.',
        );
      if (req.numeroTalonario === talonario) return null;
      await tx.requisicionReposicion.update({
        where: { idReposicion: id },
        data: { numeroTalonario: talonario },
      });
      const ahora = new Date();
      await crearEventosReposicion(tx, [
        {
          idEmpresa,
          idReposicion: id,
          accion: 'EDITAR',
          paso: PASO_IMPRESION,
          desde: ahora,
          ahora,
          cambios: [
            {
              campo: 'Nº talonario',
              antes: req.numeroTalonario,
              despues: talonario,
            },
          ],
          idUsuario,
          usuarioNombre,
        },
      ]);
      return { antes: req.numeroTalonario, despues: talonario };
    });
    if (cambio)
      await this.auditoria.registrar({
        idUsuario,
        entidad: 'costeo.reposicion',
        idEntidad: String(id),
        accion: 'UPDATE',
        datosNuevos: {
          talonario: `${cambio.antes ?? '—'} → ${cambio.despues}`,
        },
      });
    return { numeroTalonario: talonario, modificado: cambio !== null };
  }

  /** Las reposiciones con su requisición y la cadena de validaciones, para imprimir. */
  async paraImprimir(ids: number[], idEmpresa: number) {
    if (ids.length === 0) return [];
    const filas = await this.prisma.reposicion.findMany({
      where: { idReposicion: { in: ids }, ordenProduccion: { idEmpresa } },
      include: {
        ...INCLUDE_REPOSICION,
        eventos: {
          select: {
            accion: true,
            paso: true,
            idUsuario: true,
            usuarioNombre: true,
            creadoEn: true,
          },
        },
      },
    });
    const orden = new Map(ids.map((id, i) => [id, i]));
    return filas
      .sort(
        (a, b) =>
          (orden.get(a.idReposicion) ?? 0) - (orden.get(b.idReposicion) ?? 0),
      )
      .map(({ eventos, ...r }) => ({
        ...r,
        creadoPorNombre:
          eventos.find((e) => e.accion === 'CREAR')?.usuarioNombre ?? null,
        validaciones: eventosDelCiclo(eventos)
          .filter((e) => e.accion === 'VALIDAR')
          .map((e) => ({
            paso: e.paso,
            nombrePaso: NOMBRE_PASO[e.paso],
            usuario: e.usuarioNombre,
            fecha: e.creadoEn,
          })),
      }));
  }

  // ── Preparar en bodega (paso 8) y entregar al solicitante (paso 9) ──────

  /**
   * Bodega deja lista la requisición y AVISA: quien la pidió y su encargado de área
   * reciben el aviso (ver `avisos()` del seguimiento). Acá termina el reloj de bodega:
   * de "lista" a la entrega la demora es del solicitante, no de bodega.
   */
  async prepararLote(ids: number[], idUsuario: number, idEmpresa: number) {
    const usuarioNombre = await nombreParaHistorial(this.prisma, idUsuario);
    const unicos = [...new Set(ids)];
    const codigos = await this.codigos(unicos);
    const hechas: number[] = [];
    const fallidas: FallaLote[] = [];

    for (const id of unicos) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const r = await this.bloquear(tx, id, idEmpresa);
          if (r.anuladoEn)
            throw new ConflictException('La reposición está anulada.');
          if (r.estado !== 'POR_DESPACHAR')
            throw new ConflictException(
              r.estado === 'POR_RECOGER' || r.estado === 'DESPACHADA'
                ? 'Ya estaba lista para recoger.'
                : 'Primero hay que imprimir su requisición.',
            );
          await this.dejarLista(tx, r, idUsuario, usuarioNombre, idEmpresa);
        });
        hechas.push(id);
      } catch (e) {
        fallidas.push({
          idReposicion: id,
          codigo: codigos.get(id) ?? null,
          motivo: mensajeDe(e),
        });
      }
    }

    if (hechas.length > 0)
      await this.auditoria.registrar({
        idUsuario,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: { listasParaRecoger: hechas.length },
      });

    return { hechas: hechas.length, idsHechas: hechas, fallidas };
  }

  /** POR_DESPACHAR → POR_RECOGER: fija quién y cuándo la dejó lista, y deja el evento. */
  private async dejarLista(
    tx: TxCliente,
    r: { idReposicion: number; estadoDesde: Date | null; creadoEn: Date },
    idUsuario: number,
    usuarioNombre: string,
    idEmpresa: number,
    ahora = new Date(),
  ) {
    await tx.requisicionReposicion.update({
      where: { idReposicion: r.idReposicion },
      data: { listaEn: ahora, listaPor: idUsuario },
    });
    await tx.reposicion.update({
      where: { idReposicion: r.idReposicion },
      data: { estado: 'POR_RECOGER', estadoDesde: ahora },
    });
    await crearEventosReposicion(tx, [
      {
        idEmpresa,
        idReposicion: r.idReposicion,
        accion: 'PREPARAR',
        paso: PASO_PREPARACION,
        desde: r.estadoDesde ?? r.creadoEn,
        ahora,
        idUsuario,
        usuarioNombre,
      },
    ]);
  }

  /**
   * El solicitante llegó a recoger: bodega marca la entrega. Si la requisición
   * todavía no estaba marcada "lista" (la persona ya estaba en bodega), se deja
   * lista y entregada en el mismo instante: no hubo espera que medir.
   */
  async entregarLote(
    dto: EntregarRequisicionesDto,
    idUsuario: number,
    idEmpresa: number,
  ) {
    const usuarioNombre = await nombreParaHistorial(this.prisma, idUsuario);
    const items = dto.items;
    const codigos = await this.codigos(items.map((i) => i.idReposicion));
    const hechas: number[] = [];
    const fallidas: FallaLote[] = [];

    for (const item of items) {
      const id = item.idReposicion;
      try {
        await this.prisma.$transaction(async (tx) => {
          const r = await this.bloquear(tx, id, idEmpresa);
          if (r.anuladoEn)
            throw new ConflictException('La reposición está anulada.');
          if (r.estado === 'DESPACHADA')
            throw new ConflictException('Ya estaba entregada.');
          if (r.estado !== 'POR_RECOGER' && r.estado !== 'POR_DESPACHAR')
            throw new ConflictException(
              'Primero hay que imprimir su requisición.',
            );

          const ahora = new Date();
          let desde = r.estadoDesde ?? r.creadoEn;
          if (r.estado === 'POR_DESPACHAR') {
            await this.dejarLista(
              tx,
              r,
              idUsuario,
              usuarioNombre,
              idEmpresa,
              ahora,
            );
            desde = ahora;
          }
          const recibidoPor = item.recibidoPor?.trim() || null;
          await tx.requisicionReposicion.update({
            where: { idReposicion: id },
            data: {
              despachadaEn: ahora,
              despachadaPor: idUsuario,
              recibidoPor,
            },
          });
          await tx.reposicion.update({
            where: { idReposicion: id },
            data: { estado: 'DESPACHADA', estadoDesde: ahora },
          });
          const cambios: CambioReposicion[] = [];
          if (recibidoPor)
            cambios.push({
              campo: 'Recibido por',
              antes: null,
              despues: recibidoPor,
            });
          await crearEventosReposicion(tx, [
            {
              idEmpresa,
              idReposicion: id,
              accion: 'DESPACHAR',
              paso: PASO_ENTREGA,
              // Desde que quedó lista: lo que tardó el solicitante en recoger.
              desde,
              ahora,
              motivo: item.comentario,
              cambios,
              idUsuario,
              usuarioNombre,
            },
          ]);
        });
        hechas.push(id);
      } catch (e) {
        fallidas.push({
          idReposicion: id,
          codigo: codigos.get(id) ?? null,
          motivo: mensajeDe(e),
        });
      }
    }

    if (hechas.length > 0)
      await this.auditoria.registrar({
        idUsuario,
        entidad: 'costeo.reposicion',
        idEntidad: hechas.join(','),
        accion: 'UPDATE',
        datosNuevos: { entregadas: hechas.length },
      });

    return { hechas: hechas.length, idsHechas: hechas, fallidas };
  }
}
