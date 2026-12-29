import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { contextoActual } from '../../common/contexto-peticion';
import { codigoBulto, nombreContenedor } from '../../common/mes-codigos';
import {
  asignarLinea,
  bajaDelContenedor,
  banderasDe,
  evaluarCarga,
  momentoDeAsignar,
} from '../../common/mes-planta';
import { recalcularExportacion } from '../../common/mes-exportacion';
import {
  corteSinTerminar,
  madreDe,
  Pista,
  PISTAS,
  pistaDeEstacion,
} from '../../common/mes-pistas';
import {
  Evaluacion,
  EstadoBulto,
  evaluarIngreso,
  pideConfirmacion,
  evaluarSalida,
} from '../../common/mes-secuencia';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { MesAccesoService } from './mes-acceso.service';
import {
  AjustarBultoDto,
  CambiarLineaDto,
  RegistrarLecturaDto,
  UnirBultosDto,
} from './dto/mes.dto';
import {
  BultoFila,
  bultosVivos,
  bultosVivosTodos,
  CatalogoSecuencia,
  cantidadDeLinea,
  cargarLineasPlanta,
  cargarSecuencia,
  INCLUDE_LINEA,
  LineaMes,
  rutaCompletaDeLinea,
  rutaDeLinea,
  tieneCorte,
} from './mes-datos';

type Tx = Prisma.TransactionClient;

interface Actor {
  idUsuario: number;
  idEmpresa: number;
  /** Tiene `produccion.estacion.todas`: escanea en cualquier estación. */
  estacionesTodas?: boolean;
}

/** Lo que se le va a hacer a un bulto (o a lo "por iniciar" de un ítem). */
interface Paso {
  /** La pista del ítem a la que pertenece este bulto. */
  pista: Pista;
  linea: LineaMes;
  /** null: todavía no existe en la base. */
  bulto: BultoFila | null;
  disponible: number;
  cantidad: number;
  evaluacion: Evaluacion;
  /** Ya está aquí: solo se mete en el tote o unipack. */
  soloCarga: boolean;
  /** La línea elegida desde la pantalla. */
  pedida: number | null;
  /** La línea con la que queda. */
  idLineaPlanta: number | null;
}

interface Contenedor {
  idContenedor: number;
  tipo: string;
  numero: number;
}

/** Estados de una reposición que todavía no salió de bodega. */
const REPOSICION_SIN_ENTREGAR = [
  'EN_VALIDACION',
  'DEVUELTA',
  'POR_IMPRIMIR',
  'POR_DESPACHAR',
  'POR_RECOGER',
];

@Injectable()
export class MesMovimientosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly acceso: MesAccesoService,
  ) {}

  // ── Ingreso y salida ───────────────────────────────────────────────────────

  async registrar(dto: RegistrarLecturaDto, actor: Actor) {
    try {
      const avisos = await this.prisma.$transaction(
        (tx) => this.registrarEnTx(tx, dto, actor),
        { timeout: 30_000 },
      );
      return this.resumen(dto.idLectura, actor, avisos);
    } catch (e) {
      // La misma lectura llegando dos veces a la vez: la primera ya quedó.
      if (esUnicidad(e)) return this.resumen(dto.idLectura, actor, []);
      throw e;
    }
  }

  private async registrarEnTx(
    tx: Tx,
    dto: RegistrarLecturaDto,
    actor: Actor,
  ): Promise<string[]> {
    // Con el interruptor prendido, solo en las estaciones asignadas.
    await this.acceso.exigir(dto.idEstacion, actor, tx);
    const estacion = await tx.estacion.findUnique({
      where: { idEstacion: dto.idEstacion },
    });
    if (!estacion || !estacion.activa)
      throw new BadRequestException('La estación no existe o está retirada');
    const idArea = await this.resolverArea(tx, dto.idArea, actor.idEmpresa);
    const motivo = dto.motivo?.trim() || null;
    if (estacion.requiereMotivo && !motivo)
      throw new BadRequestException(`${estacion.nombre} exige un motivo`);

    const idsLinea = [...new Set(dto.movimientos.map((m) => m.idLinea))];
    await this.bloquearLineas(tx, idsLinea, actor.idEmpresa);
    if (await this.yaRegistrada(tx, dto.idLectura, actor)) return [];

    let lineas = await this.cargarLineas(tx, idsLinea);
    for (const linea of lineas.values())
      for (const pista of PISTAS)
        await this.reconciliar(tx, linea, actor, pista);
    lineas = await this.cargarLineas(tx, idsLinea);

    const secuencia = await cargarSecuencia(tx);
    const destino = secuencia.estaciones.get(estacion.idEstacion)!;
    const contenedor =
      dto.idContenedor == null
        ? null
        : await this.contenedorUsable(
            tx,
            dto.idContenedor,
            estacion.idEstacion,
            secuencia,
          );
    const usados = new Set<string>();
    const pasos: Paso[] = dto.movimientos.map((m) => {
      const linea = lineas.get(m.idLinea)!;
      // Corte corre en paralelo: sus bultos son otra pista del mismo ítem.
      const pista = pistaDeEstacion(
        estacion.idEstacion,
        secuencia.estaciones,
        tieneCorte(linea),
      );
      const vivos = bultosVivos(linea.bultos, pista);
      let bulto: BultoFila | null = null;
      if (m.idBulto != null) {
        bulto = vivos.find((b) => b.idBulto === m.idBulto) ?? null;
        if (!bulto)
          throw new ConflictException(
            `${linea.codigoLine}: el bulto ${codigoBulto(m.idBulto)} ya cambió. Volvé a leer.`,
          );
      } else if (vivos.length > 0) {
        bulto = vivos.find((b) => b.estado === 'POR_INICIAR') ?? null;
        if (!bulto)
          throw new ConflictException(
            `${linea.codigoLine}: ya no tiene nada por iniciar. Volvé a leer.`,
          );
      }
      const clave = `${m.idLinea}:${bulto?.idBulto ?? 'nuevo'}`;
      if (usados.has(clave))
        throw new BadRequestException(
          `${linea.codigoLine}: el mismo bulto viene dos veces`,
        );
      usados.add(clave);
      const disponible = bulto
        ? bulto.cantidad
        : cantidadDeLinea(linea).cantidad;
      if (disponible === 0)
        throw new BadRequestException(
          `${linea.codigoLine}: el ítem no tiene cantidad`,
        );
      if (m.cantidad > disponible)
        throw new ConflictException(
          `${linea.codigoLine}: pedís mover ${m.cantidad} y el bulto tiene ${disponible}. Volvé a leer.`,
        );
      const actual = {
        estado: (bulto?.estado ?? 'POR_INICIAR') as EstadoBulto,
        idEstacion: bulto?.idEstacion ?? null,
        idEstacionRuta: bulto?.idEstacionRuta ?? null,
      };
      // Con un tote o unipack activo, lo que ya está aquí solo se carga en él.
      const carga = contenedor
        ? evaluarCarga(
            dto.accion,
            {
              ...actual,
              idContenedor: bulto?.contenedores[0]?.idContenedor ?? null,
            },
            estacion.idEstacion,
            {
              idContenedor: contenedor.idContenedor,
              nombre: nombreContenedor(contenedor.tipo, contenedor.numero),
            },
          )
        : null;
      const evaluacion =
        carga ??
        (dto.accion === 'SALIDA'
          ? evaluarSalida(actual, destino)
          : evaluarIngreso(
              actual,
              destino,
              rutaDeLinea(linea, secuencia.paralelas, pista),
              secuencia,
            ));
      return {
        pista,
        linea,
        bulto,
        disponible,
        cantidad: m.cantidad,
        evaluacion,
        soloCarga: carga !== null,
        pedida: m.idLineaPlanta ?? null,
        idLineaPlanta: bulto?.idLineaPlanta ?? null,
      };
    });

    const conNivel = (niveles: string[]) =>
      pasos
        .filter((p) => niveles.includes(p.evaluacion.nivel))
        .map((p) => `${p.linea.codigoLine}: ${p.evaluacion.mensaje}`);
    const bloqueos = conNivel(['BLOQUEADO']);
    if (bloqueos.length > 0)
      throw new ConflictException({
        message: bloqueos.join(' · '),
        motivo: 'BLOQUEADO',
      });
    const porConfirmar = pasos
      .filter((p) => pideConfirmacion(p.evaluacion))
      .map((p) => `${p.linea.codigoLine}: ${p.evaluacion.mensaje}`);
    if (porConfirmar.length > 0 && !dto.confirmar)
      throw new ConflictException({
        message: porConfirmar.join(' · '),
        motivo: 'REQUIERE_CONFIRMACION',
      });

    await this.ponerLineas(
      tx,
      pasos,
      dto.accion,
      estacion.idEstacion,
      secuencia,
    );

    const avisos = await this.avisosDeReposicion(
      tx,
      pasos,
      destino.codigo,
      dto,
    );
    if (dto.accion === 'INGRESO')
      for (const p of pasos) {
        if (p.pista !== 'PRINCIPAL' || !tieneCorte(p.linea)) continue;
        const cortes = bultosVivos(p.linea.bultos, 'CORTE');
        if (
          corteSinTerminar(
            madreDe(estacion.idEstacion, secuencia.estaciones),
            rutaCompletaDeLinea(p.linea)?.pasos ?? null,
            secuencia.paralelas,
            cortes.every((b) => b.estado === 'TERMINADO'),
          )
        )
          avisos.push(`${p.linea.codigoLine}: Corte aún no termina este ítem`);
      }

    await tx.lectura.create({
      data: {
        idLectura: dto.idLectura,
        idEmpresa: actor.idEmpresa,
        tipo: dto.accion,
        idEstacion: estacion.idEstacion,
        idArea,
        codigoLeido: dto.codigoLeido?.trim().toUpperCase() || null,
        origen: dto.origen,
        fechaEquipo: dto.fechaEquipo ? new Date(dto.fechaEquipo) : null,
        motivo,
        dispositivo: contextoActual().userAgent?.slice(0, 300) ?? null,
        creadoPor: actor.idUsuario,
      },
    });

    const estadoNuevo: EstadoBulto =
      dto.accion === 'SALIDA'
        ? 'TERMINADO'
        : estacion.marcaExportacion
          ? 'EXPORTADO'
          : 'EN_PROCESO';
    for (const p of pasos) {
      const idBulto = await this.aplicarPaso(tx, p, {
        idLectura: dto.idLectura,
        accion: dto.accion,
        idEstacion: estacion.idEstacion,
        estadoNuevo,
        actor,
        nota: contenedor
          ? `En ${nombreContenedor(contenedor.tipo, contenedor.numero)}`
          : null,
      });
      if (contenedor)
        await this.cargar(
          tx,
          contenedor,
          idBulto,
          estacion.idEstacion,
          dto.idLectura,
        );
      else if (dto.accion === 'INGRESO') {
        // El que se movió entero se baja si aquí no se trabaja con ese contenedor.
        const fila = p.bulto?.contenedores[0];
        if (
          fila &&
          p.bulto!.idBulto === idBulto &&
          bajaDelContenedor(
            fila.contenedor.tipo,
            estacion.idEstacion,
            fila.idEstacion,
            secuencia.estaciones,
          )
        )
          await this.descargar(tx, [fila], dto.idLectura);
      }
    }

    await this.verificarCantidades(tx, idsLinea);
    await recalcularExportacion(tx, idsLinea);
    return avisos;
  }

  private async aplicarPaso(
    tx: Tx,
    p: Paso,
    d: {
      idLectura: string;
      accion: 'INGRESO' | 'SALIDA';
      idEstacion: number;
      estadoNuevo: EstadoBulto;
      actor: Actor;
      /** "En Tote 12", si se está cargando. */
      nota: string | null;
    },
  ): Promise<number> {
    const parcial = p.cantidad < p.disponible;
    // Cargar no mueve: la parte que se separa sigue donde estaba el bulto.
    const destino = p.soloCarga
      ? {
          estado: p.bulto!.estado,
          idEstacion: p.bulto!.idEstacion,
          idEstacionRuta: p.bulto!.idEstacionRuta,
          desde: p.bulto!.desde,
          idLineaPlanta: p.idLineaPlanta,
        }
      : {
          estado: d.estadoNuevo,
          idEstacion: d.idEstacion,
          idEstacionRuta: p.evaluacion.idEstacionRuta,
          desde: new Date(),
          idLineaPlanta: p.idLineaPlanta,
        };
    const nota =
      [p.evaluacion.nivel === 'OK' ? null : p.evaluacion.mensaje, d.nota]
        .filter(Boolean)
        .join(' · ') || null;
    const base = {
      idEmpresa: d.actor.idEmpresa,
      idLineaProduccion: p.linea.idLineaProduccion,
      creadoPor: d.actor.idUsuario,
      pista: p.pista,
    };
    const movido = {
      idLectura: d.idLectura,
      tipo: p.soloCarga ? 'CARGA' : d.accion,
      cantidad: p.cantidad,
      fueraSecuencia: p.evaluacion.nivel !== 'OK',
      nota: nota?.slice(0, 200) ?? null,
      despuesCantidad: p.cantidad,
      despuesEstado: destino.estado,
      idLineaPlanta: p.idLineaPlanta,
    };

    if (!parcial) {
      if (p.bulto) {
        await tx.bulto.update({
          where: { idBulto: p.bulto.idBulto },
          data: destino,
        });
        await tx.movimiento.create({
          data: { ...movido, ...foto(p.bulto), idBulto: p.bulto.idBulto },
        });
        return p.bulto.idBulto;
      }
      const creado = await tx.bulto.create({
        data: { ...base, ...destino, cantidad: p.cantidad },
      });
      await tx.movimiento.create({
        data: { ...movido, idBulto: creado.idBulto },
      });
      return creado.idBulto;
    }

    // Parcial: el original se queda con el resto donde estaba y sale uno nuevo.
    const resto = p.disponible - p.cantidad;
    const origen = p.bulto
      ? await tx.bulto.update({
          where: { idBulto: p.bulto.idBulto },
          data: { cantidad: resto },
        })
      : await tx.bulto.create({
          data: { ...base, cantidad: resto, estado: 'POR_INICIAR' },
        });
    await tx.movimiento.create({
      data: {
        idLectura: d.idLectura,
        idBulto: origen.idBulto,
        tipo: 'SEPARACION',
        cantidad: p.cantidad,
        despuesCantidad: resto,
        despuesEstado: origen.estado,
        idLineaPlanta: origen.idLineaPlanta,
        ...(p.bulto ? foto(p.bulto) : {}),
      },
    });
    const nuevo = await tx.bulto.create({
      data: {
        ...base,
        ...destino,
        cantidad: p.cantidad,
        idBultoOrigen: origen.idBulto,
      },
    });
    await tx.movimiento.create({ data: { ...movido, idBulto: nuevo.idBulto } });
    return nuevo.idBulto;
  }

  // ── Líneas, totes y unipacks ───────────────────────────────────────────────

  /** Al salir de Supermercado (o al entrar a una estación de líneas) toca línea. */
  private async ponerLineas(
    tx: Tx,
    pasos: Paso[],
    accion: 'INGRESO' | 'SALIDA',
    idEstacion: number,
    secuencia: CatalogoSecuencia,
  ) {
    if (!momentoDeAsignar(accion, banderasDe(idEstacion, secuencia.estaciones)))
      return;
    const lineas = await cargarLineasPlanta(tx);
    const faltan: string[] = [];
    for (const p of pasos) {
      if (p.soloCarga) continue;
      if (p.pedida !== null) {
        if (!lineas.some((l) => l.idLineaPlanta === p.pedida && l.activa))
          throw new BadRequestException('Esa línea no existe o está retirada');
        p.idLineaPlanta = p.pedida;
        continue;
      }
      const a = asignarLinea(p.idLineaPlanta, p.linea.producto, lineas);
      if (a.tipo === 'AUTOMATICA') p.idLineaPlanta = a.idLineaPlanta;
      else if (a.tipo === 'PREGUNTAR')
        faltan.push(
          `${p.linea.codigoLine}: elegí la línea (${[p.linea.producto.estilo?.nombre ?? 'sin estilo', p.linea.producto.deporte].filter(Boolean).join(' ')})`,
        );
    }
    if (faltan.length > 0)
      throw new ConflictException({
        message: faltan.join(' · '),
        motivo: 'REQUIERE_LINEA',
      });
  }

  private async contenedorUsable(
    tx: Tx,
    idContenedor: number,
    idEstacion: number,
    secuencia: CatalogoSecuencia,
  ): Promise<Contenedor> {
    const c = await tx.contenedor.findUnique({ where: { idContenedor } });
    if (!c || !c.activo)
      throw new BadRequestException(
        'Ese tote, unipack o rollo no existe o está retirado',
      );
    const banderas = banderasDe(idEstacion, secuencia.estaciones);
    const aplica =
      c.tipo === 'TOTE'
        ? banderas.usaTote
        : c.tipo === 'ROLLO'
          ? banderas.usaRollo
          : banderas.usaUnipack;
    if (!aplica)
      throw new BadRequestException(
        `${nombreContenedor(c.tipo, c.numero)} no se usa en ${secuencia.estaciones.get(idEstacion)!.nombre}`,
      );
    // Dos equipos cargando el mismo a la vez.
    await tx.$queryRaw`SELECT 1 FROM produccion.contenedor WHERE id_contenedor = ${idContenedor} FOR UPDATE`;
    return c;
  }

  private async cargar(
    tx: Tx,
    contenedor: Contenedor,
    idBulto: number,
    idEstacion: number,
    idLectura: string,
  ) {
    const abierta = await tx.contenedorBulto.findFirst({
      where: { idBulto, hasta: null },
    });
    if (abierta?.idContenedor === contenedor.idContenedor) return;
    if (abierta) await this.descargar(tx, [abierta], idLectura);
    await tx.contenedorBulto.create({
      data: {
        idContenedor: contenedor.idContenedor,
        idBulto,
        idEstacion,
        idLecturaCarga: idLectura,
      },
    });
  }

  /** Cierra las filas; un tote que queda vacío ya no ocupa su nivel. */
  private async descargar(
    tx: Tx,
    filas: { idContenedorBulto: number; idContenedor: number }[],
    idLectura: string,
  ) {
    if (filas.length === 0) return;
    await tx.contenedorBulto.updateMany({
      where: {
        idContenedorBulto: { in: filas.map((f) => f.idContenedorBulto) },
      },
      data: { hasta: new Date(), idLecturaDescarga: idLectura },
    });
    await tx.contenedor.updateMany({
      where: {
        idContenedor: { in: filas.map((f) => f.idContenedor) },
        contenido: { none: { hasta: null } },
      },
      data: { idRackNivel: null },
    });
  }

  /** Cambiar de línea sin mover de estación: el bulto entero o una parte. */
  async cambiarLinea(idBulto: number, dto: CambiarLineaDto, actor: Actor) {
    const idLinea = await this.lineaDeBulto(idBulto, actor);
    await this.prisma.$transaction(async (tx) => {
      await this.bloquearLineas(tx, [idLinea], actor.idEmpresa);
      if (await this.yaRegistrada(tx, dto.idLectura, actor)) return;
      const linea = (await this.cargarLineas(tx, [idLinea])).get(idLinea)!;
      const bulto = bultosVivosTodos(linea.bultos).find(
        (b) => b.idBulto === idBulto,
      );
      if (!bulto) throw new ConflictException('Ese bulto ya no existe');
      await this.acceso.exigir(bulto.idEstacion, actor, tx);
      if (bulto.estado === 'EXPORTADO')
        throw new ConflictException('Ese bulto ya fue despachado');
      const nueva =
        dto.idLineaPlanta === null
          ? null
          : await tx.lineaPlanta.findFirst({
              where: { idLineaPlanta: dto.idLineaPlanta, activa: true },
            });
      if (dto.idLineaPlanta !== null && !nueva)
        throw new BadRequestException('Esa línea no existe o está retirada');
      if (bulto.idLineaPlanta === dto.idLineaPlanta)
        throw new ConflictException(
          nueva ? `Ya está en la línea ${nueva.numero}` : 'Ya está sin línea',
        );
      const cantidad = dto.cantidad ?? bulto.cantidad;
      if (cantidad > bulto.cantidad)
        throw new BadRequestException(
          `${codigoBulto(idBulto)} tiene ${bulto.cantidad}`,
        );

      await tx.lectura.create({
        data: {
          idLectura: dto.idLectura,
          idEmpresa: actor.idEmpresa,
          tipo: 'LINEA',
          idEstacion: bulto.idEstacion,
          origen: 'PANTALLA',
          dispositivo: contextoActual().userAgent?.slice(0, 300) ?? null,
          creadoPor: actor.idUsuario,
        },
      });
      const movimiento = {
        idLectura: dto.idLectura,
        tipo: 'LINEA',
        cantidad,
        nota: `${bulto.lineaPlanta ? `Línea ${bulto.lineaPlanta.numero}` : 'Sin línea'} → ${nueva ? `Línea ${nueva.numero}` : 'Sin línea'}`,
        despuesCantidad: cantidad,
        despuesEstado: bulto.estado,
        idLineaPlanta: dto.idLineaPlanta,
      };
      if (cantidad === bulto.cantidad) {
        await tx.bulto.update({
          where: { idBulto },
          data: { idLineaPlanta: dto.idLineaPlanta },
        });
        await tx.movimiento.create({
          data: { ...movimiento, ...foto(bulto), idBulto },
        });
        return;
      }
      await tx.bulto.update({
        where: { idBulto },
        data: { cantidad: bulto.cantidad - cantidad },
      });
      await tx.movimiento.create({
        data: {
          idLectura: dto.idLectura,
          idBulto,
          tipo: 'SEPARACION',
          cantidad,
          despuesCantidad: bulto.cantidad - cantidad,
          despuesEstado: bulto.estado,
          idLineaPlanta: bulto.idLineaPlanta,
          ...foto(bulto),
        },
      });
      const parte = await tx.bulto.create({
        data: {
          idEmpresa: actor.idEmpresa,
          idLineaProduccion: idLinea,
          cantidad,
          estado: bulto.estado,
          idEstacion: bulto.idEstacion,
          idEstacionRuta: bulto.idEstacionRuta,
          desde: bulto.desde,
          idLineaPlanta: dto.idLineaPlanta,
          idBultoOrigen: idBulto,
          pista: bulto.pista,
          creadoPor: actor.idUsuario,
        },
      });
      await tx.movimiento.create({
        data: { ...movimiento, idBulto: parte.idBulto },
      });
    });
    return this.resumen(dto.idLectura, actor, []);
  }

  /**
   * Si la cantidad del ítem cambió después de su primera lectura (D-12): lo que
   * subió entra "por iniciar" y lo que bajó se descuenta de lo "por iniciar". Si
   * no alcanza, alguien de supervisión tiene que decir de dónde sobra.
   */
  private async reconciliar(
    tx: Tx,
    linea: LineaMes,
    actor: Actor,
    pista: Pista,
  ) {
    const vivos = bultosVivos(linea.bultos, pista);
    if (vivos.length === 0) return;
    const { cantidad } = cantidadDeLinea(linea);
    let diferencia = cantidad - vivos.reduce((s, b) => s + b.cantidad, 0);
    if (diferencia === 0) return;

    const porIniciar = vivos
      .filter((b) => b.estado === 'POR_INICIAR')
      .sort((a, b) => b.idBulto - a.idBulto);
    if (
      diferencia < 0 &&
      porIniciar.reduce((s, b) => s + b.cantidad, 0) < -diferencia
    )
      throw new ConflictException({
        message: `${linea.codigoLine}: la cantidad del ítem bajó y en el MES sobran ${-diferencia} que ya están en proceso. Supervisión debe ajustar los bultos en el seguimiento de la OP.`,
        motivo: 'DESCUADRE',
      });

    const idLectura = randomUUID();
    await tx.lectura.create({
      data: {
        idLectura,
        idEmpresa: actor.idEmpresa,
        tipo: 'AJUSTE',
        origen: 'AUTOMATICO',
        motivo:
          diferencia > 0
            ? 'La cantidad del ítem aumentó'
            : 'La cantidad del ítem bajó',
        creadoPor: actor.idUsuario,
      },
    });

    if (diferencia > 0) {
      const destino = porIniciar[0];
      if (destino) {
        await tx.bulto.update({
          where: { idBulto: destino.idBulto },
          data: { cantidad: destino.cantidad + diferencia },
        });
        await tx.movimiento.create({
          data: {
            idLectura,
            idBulto: destino.idBulto,
            tipo: 'AJUSTE',
            cantidad: diferencia,
            despuesCantidad: destino.cantidad + diferencia,
            despuesEstado: 'POR_INICIAR',
            ...foto(destino),
          },
        });
      } else {
        const creado = await tx.bulto.create({
          data: {
            idEmpresa: actor.idEmpresa,
            idLineaProduccion: linea.idLineaProduccion,
            cantidad: diferencia,
            estado: 'POR_INICIAR',
            pista,
            creadoPor: actor.idUsuario,
          },
        });
        await tx.movimiento.create({
          data: {
            idLectura,
            idBulto: creado.idBulto,
            tipo: 'AJUSTE',
            cantidad: diferencia,
            despuesCantidad: diferencia,
            despuesEstado: 'POR_INICIAR',
          },
        });
      }
      return;
    }

    for (const b of porIniciar) {
      if (diferencia === 0) break;
      const quita = Math.min(b.cantidad, -diferencia);
      await this.reducir(tx, b, b.cantidad - quita, idLectura);
      diferencia += quita;
    }
  }

  private async reducir(
    tx: Tx,
    bulto: BultoFila,
    queda: number,
    idLectura: string,
  ) {
    const estado = queda === 0 ? 'ANULADO' : bulto.estado;
    await tx.bulto.update({
      where: { idBulto: bulto.idBulto },
      data: { cantidad: queda, estado },
    });
    if (queda === 0) await this.descargar(tx, bulto.contenedores, idLectura);
    await tx.movimiento.create({
      data: {
        idLectura,
        idBulto: bulto.idBulto,
        tipo: 'AJUSTE',
        cantidad: bulto.cantidad - queda,
        despuesCantidad: queda,
        despuesEstado: estado,
        ...foto(bulto),
      },
    });
  }

  /** Aviso, no bloqueo: sale de Reposiciones con reposiciones sin entregar. */
  private async avisosDeReposicion(
    tx: Tx,
    pasos: Paso[],
    codigoDestino: string,
    dto: RegistrarLecturaDto,
  ): Promise<string[]> {
    const reposiciones = await tx.estacion.findUnique({
      where: { codigo: 'REP' },
      select: { idEstacion: true },
    });
    if (!reposiciones) return [];
    const salen = pasos.filter((p) =>
      dto.accion === 'SALIDA'
        ? codigoDestino === 'REP'
        : p.bulto?.idEstacion === reposiciones.idEstacion,
    );
    if (salen.length === 0) return [];
    const pendientes = await tx.reposicionPrenda.findMany({
      where: {
        idLineaProduccion: {
          in: salen.map((p) => p.linea.idLineaProduccion),
        },
        reposicion: {
          anuladoEn: null,
          estado: { in: REPOSICION_SIN_ENTREGAR },
        },
      },
      select: {
        idLineaProduccion: true,
        reposicion: { select: { codigoRepo: true } },
      },
    });
    const porLinea = new Map<number, Set<string>>();
    for (const p of pendientes) {
      const set = porLinea.get(p.idLineaProduccion!) ?? new Set<string>();
      set.add(p.reposicion.codigoRepo);
      porLinea.set(p.idLineaProduccion!, set);
    }
    return salen.flatMap((p) => {
      const repos = porLinea.get(p.linea.idLineaProduccion);
      return repos
        ? [
            `${p.linea.codigoLine} salió de Reposiciones con ${[...repos].join(', ')} sin entregar`,
          ]
        : [];
    });
  }

  // ── Anular ────────────────────────────────────────────────────────────────

  async anular(
    idLectura: string,
    motivo: string,
    actor: Actor,
    puedeAjenas: boolean,
  ) {
    const lectura = await this.prisma.lectura.findFirst({
      where: { idLectura, idEmpresa: actor.idEmpresa },
      include: {
        estacion: { select: { nombre: true } },
        movimientos: {
          include: { bulto: { select: { idLineaProduccion: true } } },
        },
      },
    });
    if (!lectura) throw new NotFoundException('Esa lectura no existe');
    if (lectura.anuladaEn)
      throw new ConflictException('Esa lectura ya está anulada');
    if (lectura.origen === 'AUTOMATICO')
      throw new BadRequestException('Un ajuste automático no se anula');
    if (lectura.creadoPor !== actor.idUsuario && !puedeAjenas)
      throw new ForbiddenException(
        'La registró otra persona: pedile a supervisión que la anule',
      );
    const idsLinea = [
      ...new Set(lectura.movimientos.map((m) => m.bulto.idLineaProduccion)),
    ];

    await this.prisma.$transaction(async (tx) => {
      await this.bloquearLineas(tx, idsLinea, actor.idEmpresa);
      const vigente = await tx.lectura.findFirst({
        where: { idLectura, anuladaEn: null },
        select: { idLectura: true },
      });
      if (!vigente) throw new ConflictException('Esa lectura ya está anulada');
      // Solo lo último de cada bulto: deshacer en el medio dejaría su historia
      // contando prendas que ya están en otro lado.
      for (const m of lectura.movimientos) {
        const posterior = await tx.movimiento.findFirst({
          where: {
            idBulto: m.idBulto,
            idMovimiento: { gt: m.idMovimiento },
            idLectura: { not: idLectura },
            lectura: { anuladaEn: null },
          },
          select: { idMovimiento: true },
        });
        if (posterior)
          throw new ConflictException(
            `El bulto ${codigoBulto(m.idBulto)} tiene movimientos posteriores: anulá primero esos`,
          );
      }
      for (const m of lectura.movimientos)
        await tx.bulto.update({
          where: { idBulto: m.idBulto },
          data:
            m.antesEstado === null
              ? { cantidad: 0, estado: 'ANULADO' }
              : {
                  cantidad: m.antesCantidad!,
                  estado: m.antesEstado,
                  idEstacion: m.antesIdEstacion,
                  idEstacionRuta: m.antesIdEstacionRuta,
                  desde: m.antesDesde!,
                  idLineaPlanta: m.antesIdLineaPlanta,
                },
        });
      // Lo que esta lectura cargó se baja, y lo que bajó vuelve a su contenedor.
      await tx.contenedorBulto.updateMany({
        where: { idLecturaCarga: idLectura, hasta: null },
        data: { hasta: new Date(), idLecturaDescarga: idLectura },
      });
      await tx.contenedorBulto.updateMany({
        where: {
          idLecturaDescarga: idLectura,
          idLecturaCarga: { not: idLectura },
        },
        data: { hasta: null, idLecturaDescarga: null },
      });
      await tx.lectura.update({
        where: { idLectura },
        data: {
          anuladaEn: new Date(),
          anuladaPor: actor.idUsuario,
          motivoAnulacion: motivo.trim(),
        },
      });
      await recalcularExportacion(tx, idsLinea);
    });

    await this.auditoria.registrar({
      idUsuario: actor.idUsuario,
      idEmpresa: actor.idEmpresa,
      entidad: 'produccion.lectura',
      idEntidad: idLectura,
      accion: 'UPDATE',
      datosNuevos: {
        anulada: true,
        tipo: lectura.tipo,
        estacion: lectura.estacion?.nombre ?? null,
        bultos: lectura.movimientos.length,
        motivo: motivo.trim(),
      },
    });
    return { anulada: true };
  }

  // ── Unir ──────────────────────────────────────────────────────────────────

  async unir(dto: UnirBultosDto, actor: Actor) {
    const ids = [...new Set(dto.idBultos)].filter(
      (id) => id !== dto.idBultoDestino,
    );
    if (ids.length === 0)
      throw new BadRequestException('Elegí al menos otro bulto para unir');
    const idLinea = await this.lineaDeBulto(dto.idBultoDestino, actor);

    await this.prisma.$transaction(async (tx) => {
      await this.bloquearLineas(tx, [idLinea], actor.idEmpresa);
      if (await this.yaRegistrada(tx, dto.idLectura, actor)) return;
      const linea = (await this.cargarLineas(tx, [idLinea])).get(idLinea)!;
      const vivos = bultosVivosTodos(linea.bultos);
      const buscar = (id: number) => {
        const b = vivos.find((x) => x.idBulto === id);
        if (!b)
          throw new ConflictException(
            `El bulto ${codigoBulto(id)} no es de ese ítem o ya no existe`,
          );
        return b;
      };
      const destino = buscar(dto.idBultoDestino);
      await this.acceso.exigir(destino.idEstacion, actor, tx);
      const otros = ids.map(buscar);
      const distinto = otros.find(
        (b) =>
          b.pista !== destino.pista ||
          b.estado !== destino.estado ||
          b.idEstacion !== destino.idEstacion ||
          b.idLineaPlanta !== destino.idLineaPlanta ||
          b.contenedores[0]?.idContenedor !==
            destino.contenedores[0]?.idContenedor,
      );
      if (distinto)
        throw new ConflictException(
          `${codigoBulto(distinto.idBulto)} y ${codigoBulto(destino.idBulto)} no están en el mismo lugar: solo se unen bultos de la misma estación, estado, línea y contenedor`,
        );

      await tx.lectura.create({
        data: {
          idLectura: dto.idLectura,
          idEmpresa: actor.idEmpresa,
          tipo: 'UNION',
          idEstacion: destino.idEstacion,
          origen: 'PANTALLA',
          dispositivo: contextoActual().userAgent?.slice(0, 300) ?? null,
          creadoPor: actor.idUsuario,
        },
      });
      const suma = otros.reduce((s, b) => s + b.cantidad, 0);
      await tx.bulto.update({
        where: { idBulto: destino.idBulto },
        data: { cantidad: destino.cantidad + suma },
      });
      await tx.movimiento.create({
        data: {
          idLectura: dto.idLectura,
          idBulto: destino.idBulto,
          tipo: 'UNION',
          cantidad: suma,
          nota: `Se le unió ${otros.map((b) => codigoBulto(b.idBulto)).join(', ')}`.slice(
            0,
            200,
          ),
          despuesCantidad: destino.cantidad + suma,
          despuesEstado: destino.estado,
          idLineaPlanta: destino.idLineaPlanta,
          ...foto(destino),
        },
      });
      for (const b of otros) {
        await tx.bulto.update({
          where: { idBulto: b.idBulto },
          data: { cantidad: 0, estado: 'UNIDO' },
        });
        await this.descargar(tx, b.contenedores, dto.idLectura);
        await tx.movimiento.create({
          data: {
            idLectura: dto.idLectura,
            idBulto: b.idBulto,
            tipo: 'UNION',
            cantidad: b.cantidad,
            nota: `Se unió a ${codigoBulto(destino.idBulto)}`,
            despuesCantidad: 0,
            despuesEstado: 'UNIDO',
            ...foto(b),
          },
        });
      }
      // Unir no cambia la suma, así que no hay nada que cuadrar (puede quedar un
      // descuadre previo, que se resuelve ajustando).
      await recalcularExportacion(tx, [idLinea]);
    });
    return this.resumen(dto.idLectura, actor, []);
  }

  // ── Ajustar (supervisión) ─────────────────────────────────────────────────

  async ajustar(idBulto: number, dto: AjustarBultoDto, actor: Actor) {
    const idLinea = await this.lineaDeBulto(idBulto, actor);
    let antes = 0;
    await this.prisma.$transaction(async (tx) => {
      await this.bloquearLineas(tx, [idLinea], actor.idEmpresa);
      if (await this.yaRegistrada(tx, dto.idLectura, actor)) return;
      const linea = (await this.cargarLineas(tx, [idLinea])).get(idLinea)!;
      const bulto = bultosVivosTodos(linea.bultos).find(
        (b) => b.idBulto === idBulto,
      );
      if (!bulto) throw new ConflictException('Ese bulto ya no existe');
      await this.acceso.exigir(bulto.idEstacion, actor, tx);
      const vivos = bultosVivos(linea.bultos, bulto.pista as Pista);
      const sobra =
        vivos.reduce((s, b) => s + b.cantidad, 0) -
        cantidadDeLinea(linea).cantidad;
      if (sobra <= 0)
        throw new ConflictException(
          'En este ítem no sobra nada: las cantidades ya cuadran',
        );
      const quita = bulto.cantidad - dto.cantidad;
      if (quita <= 0 || quita > sobra)
        throw new BadRequestException(
          `A ${codigoBulto(idBulto)} le podés quitar entre 1 y ${Math.min(sobra, bulto.cantidad)}`,
        );
      antes = bulto.cantidad;
      await tx.lectura.create({
        data: {
          idLectura: dto.idLectura,
          idEmpresa: actor.idEmpresa,
          tipo: 'AJUSTE',
          idEstacion: bulto.idEstacion,
          origen: 'PANTALLA',
          motivo: dto.motivo.trim(),
          dispositivo: contextoActual().userAgent?.slice(0, 300) ?? null,
          creadoPor: actor.idUsuario,
        },
      });
      await this.reducir(tx, bulto, dto.cantidad, dto.idLectura);
      await recalcularExportacion(tx, [idLinea]);
    });

    await this.auditoria.registrar({
      idUsuario: actor.idUsuario,
      idEmpresa: actor.idEmpresa,
      entidad: 'produccion.bulto',
      idEntidad: String(idBulto),
      accion: 'UPDATE',
      datosAnteriores: antes ? { cantidad: antes } : null,
      datosNuevos: { cantidad: dto.cantidad, motivo: dto.motivo.trim() },
    });
    return this.resumen(dto.idLectura, actor, []);
  }

  // ── Comunes ───────────────────────────────────────────────────────────────

  /** Qué quedó escrito: lo que la pantalla confirma y las etiquetas nuevas. */
  async resumen(idLectura: string, actor: Actor, avisos: string[]) {
    const lectura = await this.prisma.lectura.findFirst({
      where: { idLectura, idEmpresa: actor.idEmpresa },
      include: {
        estacion: { select: { nombre: true } },
        movimientos: {
          orderBy: { idMovimiento: 'asc' },
          include: {
            lineaPlanta: { select: { numero: true } },
            bulto: {
              select: {
                idBultoOrigen: true,
                linea: {
                  select: {
                    codigoLine: true,
                    tallas: INCLUDE_LINEA.tallas,
                    producto: { select: { codigo: true, descripcion: true } },
                    ruta: { select: { numero: true } },
                    tipoOrden: { select: { codigo: true, nombre: true } },
                    fechaCliente: true,
                    ordenProduccion: {
                      select: {
                        codigo: true,
                        cliente: { select: { nombre: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!lectura) throw new NotFoundException('Esa lectura no existe');
    return {
      idLectura,
      tipo: lectura.tipo,
      estacion: lectura.estacion?.nombre ?? null,
      anulada: lectura.anuladaEn !== null,
      avisos,
      movimientos: lectura.movimientos.map((m) => ({
        idBulto: m.idBulto,
        codigo: codigoBulto(m.idBulto),
        codigoLine: m.bulto.linea.codigoLine,
        tipo: m.tipo,
        cantidad: m.cantidad,
        unidad: cantidadDeLinea(m.bulto.linea).unidad,
        fueraSecuencia: m.fueraSecuencia,
        nota: m.nota,
        lineaPlanta: m.lineaPlanta?.numero ?? null,
      })),
      // Los que nacieron al separar: llevan etiqueta para pegarles.
      etiquetas: lectura.movimientos
        .filter((m) => m.antesEstado === null && m.bulto.idBultoOrigen !== null)
        .map((m) => ({
          codigo: codigoBulto(m.idBulto),
          cantidad: m.cantidad,
          unidad: cantidadDeLinea(m.bulto.linea).unidad,
          codigoOrigen: codigoBulto(m.bulto.idBultoOrigen!),
          op: m.bulto.linea.ordenProduccion.codigo,
          cliente: m.bulto.linea.ordenProduccion.cliente?.nombre ?? null,
          codigoLine: m.bulto.linea.codigoLine,
          producto: m.bulto.linea.producto.codigo,
          descripcion: m.bulto.linea.producto.descripcion,
          ruta: m.bulto.linea.ruta?.numero ?? null,
          tipoOrden: m.bulto.linea.tipoOrden.codigo,
          fechaCliente: m.bulto.linea.fechaCliente,
          estacion: lectura.estacion?.nombre ?? null,
          lineaPlanta: m.lineaPlanta?.numero ?? null,
        })),
    };
  }

  private async resolverArea(
    tx: Tx,
    idArea: number | null | undefined,
    idEmpresa: number,
  ): Promise<number | null> {
    const areas = await tx.areaReposicion.findMany({
      where: { idEmpresa, activo: true },
      select: { idArea: true },
    });
    if (areas.length === 0) return null;
    if (idArea == null) throw new BadRequestException('Elegí la planta');
    if (!areas.some((a) => a.idArea === idArea))
      throw new BadRequestException('Esa planta no existe en esta empresa');
    return idArea;
  }

  /**
   * Serializa todo lo que toca los bultos de un ítem: dos lecturas simultáneas
   * no pueden contar las mismas prendas dos veces. En orden de id, para que dos
   * lecturas de varias líneas no se traben entre sí.
   */
  private async bloquearLineas(tx: Tx, ids: number[], idEmpresa: number) {
    const filas = await tx.$queryRaw<unknown[]>`
      SELECT id_linea_produccion FROM costeo.linea_produccion
       WHERE id_linea_produccion = ANY(${ids}::int[]) AND id_empresa = ${idEmpresa}
       ORDER BY id_linea_produccion
         FOR UPDATE`;
    if (filas.length !== ids.length)
      throw new NotFoundException('Alguno de los ítems no existe');
  }

  private async cargarLineas(tx: Tx, ids: number[]) {
    const lineas = await tx.lineaProduccion.findMany({
      where: { idLineaProduccion: { in: ids } },
      include: INCLUDE_LINEA,
    });
    return new Map(lineas.map((l) => [l.idLineaProduccion, l]));
  }

  private async yaRegistrada(
    tx: Tx,
    idLectura: string,
    actor: Actor,
  ): Promise<boolean> {
    const previa = await tx.lectura.findUnique({
      where: { idLectura },
      select: { idEmpresa: true, creadoPor: true },
    });
    if (!previa) return false;
    if (
      previa.idEmpresa !== actor.idEmpresa ||
      previa.creadoPor !== actor.idUsuario
    )
      throw new ConflictException('Ese identificador de lectura ya se usó');
    return true;
  }

  private async lineaDeBulto(idBulto: number, actor: Actor) {
    const bulto = await this.prisma.bulto.findFirst({
      where: { idBulto, idEmpresa: actor.idEmpresa },
      select: { idLineaProduccion: true },
    });
    if (!bulto)
      throw new NotFoundException(`No existe el bulto ${codigoBulto(idBulto)}`);
    return bulto.idLineaProduccion;
  }

  /** La suma de los bultos de cada ítem movido es la cantidad del ítem. */
  private async verificarCantidades(tx: Tx, ids: number[]) {
    for (const linea of (await this.cargarLineas(tx, ids)).values()) {
      // Cada pista (la principal y, si la lleva, la de Corte) suma la cantidad del ítem.
      for (const pista of PISTAS) {
        const vivos = bultosVivos(linea.bultos, pista);
        if (pista === 'CORTE' && vivos.length === 0) continue;
        const suma = vivos.reduce((s, b) => s + b.cantidad, 0);
        if (suma !== cantidadDeLinea(linea).cantidad)
          throw new InternalServerErrorException(
            `${linea.codigoLine}: las cantidades no cuadran (${suma}). No se guardó nada.`,
          );
      }
    }
  }
}

/** La foto de un bulto antes de tocarlo. */
function foto(b: BultoFila) {
  return {
    antesCantidad: b.cantidad,
    antesEstado: b.estado,
    antesIdEstacion: b.idEstacion,
    antesIdEstacionRuta: b.idEstacionRuta,
    antesDesde: b.desde,
    antesIdLineaPlanta: b.idLineaPlanta,
  };
}

function esUnicidad(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    e.code === 'P2002' &&
    JSON.stringify(e.meta ?? {}).includes('id_lectura')
  );
}
