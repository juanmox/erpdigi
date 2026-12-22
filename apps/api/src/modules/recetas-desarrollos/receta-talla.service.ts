import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TALLA_YARDAS } from '../../common/enguiamiento';
import {
  desvioPapel,
  evaluarLiberacion,
  tallaDeEtiqueta,
} from '../../common/receta-talla';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  asegurarCorrido,
  cargarCatalogo,
  cargarRecetas,
  Catalogo,
  clave,
  costoDeTalla,
  Db,
  esLiberada,
  liberadas,
  Linea,
  papelDeTalla,
  prellenable,
  Receta,
  sugeridosDeLinea,
  valorDe,
  ValorNuevo,
} from './receta-talla.datos';
import { mensajeLiberadas } from './receta-talla.bloqueo';
import { ValorTallaDto } from './dto/receta-talla.dto';

export interface FiltroPendientes {
  q?: string;
  soloPendientes?: boolean;
}

export interface FilaPendiente {
  idDesarrollo: number;
  codigo: string;
  descripcion: string;
  producto: string | null;
  tallaBase: string | null;
  piezas: number;
  tallas: number;
  porLlenar: number;
  porRevisar: number;
  liberadas: number;
  tienePapel: boolean;
}

/** Ventana del volumen con el que se ordenan los pendientes. */
const DIAS_VOLUMEN = 90;

@Injectable()
export class RecetaTallaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // ---------- Lectura ----------

  private async una(db: Db, idDesarrollo: number) {
    const catalogo = await cargarCatalogo(db);
    const [receta] = await cargarRecetas(db, catalogo, [idDesarrollo]);
    if (!receta) throw new NotFoundException('Desarrollo no encontrado');
    return { catalogo, receta };
  }

  private nombre(catalogo: Catalogo, idTalla: number) {
    return catalogo.tallas.get(idTalla)?.nombre ?? String(idTalla);
  }

  private evaluar(catalogo: Catalogo, r: Receta, idTalla: number) {
    const esBase = idTalla === r.idTallaBase;
    const papel = r.lineas.filter((l) => l.esPapelRollo);
    return evaluarLiberacion({
      talla: this.nombre(catalogo, idTalla),
      enCorrido: r.corrido.includes(idTalla),
      esBase,
      sugeridos: r.lineas.filter(
        (l) => valorDe(r, l, idTalla).valor?.estado === 'SUGERIDO',
      ).length,
      sinValor: r.lineas.filter((l) => valorDe(r, l, idTalla).falta).length,
      lineasPapel: papel.length,
      papelSinYardas: papel.filter((l) => l.unidad.toUpperCase() !== 'YARDAS')
        .length,
      papelSinVariar: papel.filter(
        (l) => !l.varia || valorDe(r, l, idTalla).consumo === l.consumoBase,
      ).length,
      ydPapel: papelDeTalla(r, idTalla),
      ydEstandar: r.estandar.get(idTalla) ?? null,
    });
  }

  async matriz(idDesarrollo: number) {
    const { catalogo, receta: r } = await this.una(this.prisma, idDesarrollo);
    const autores = [...r.guardado.values()]
      .map((g) => g.liberadaPor)
      .filter((x): x is number => x != null);
    const usuarios = autores.length
      ? await this.prisma.usuario.findMany({
          where: { idUsuario: { in: autores } },
          select: { idUsuario: true, username: true },
        })
      : [];
    const autor = new Map(usuarios.map((u) => [u.idUsuario, u.username]));

    return {
      idDesarrollo: r.idDesarrollo,
      codigo: r.codigo,
      descripcion: r.descripcion,
      producto: r.producto,
      idTallaBase: r.idTallaBase,
      corridoGuardado: r.guardado.size > 0,
      tallas: r.corrido.map((idTalla) => {
        const g = r.guardado.get(idTalla);
        const liberada = esLiberada(r, idTalla);
        const ydPapel = papelDeTalla(r, idTalla);
        const ydEstandar = r.estandar.get(idTalla) ?? null;
        const { bloqueos, advertencias } = this.evaluar(catalogo, r, idTalla);
        return {
          idTalla,
          nombre: this.nombre(catalogo, idTalla),
          esBase: idTalla === r.idTallaBase,
          estado: liberada
            ? ('LIBERADA' as const)
            : g?.reabiertaEn
              ? ('REABIERTA' as const)
              : ('PENDIENTE' as const),
          sugeridos: r.lineas.filter(
            (l) => valorDe(r, l, idTalla).valor?.estado === 'SUGERIDO',
          ).length,
          sinValor: r.lineas.filter((l) => valorDe(r, l, idTalla).falta).length,
          liberadaEn: g?.liberadaEn ?? null,
          liberadaPor: g?.liberadaPor
            ? (autor.get(g.liberadaPor) ?? null)
            : null,
          motivoLiberacion: g?.motivoLiberacion ?? null,
          motivoReapertura: liberada ? null : (g?.motivoReapertura ?? null),
          ydPapel,
          ydLiberada: liberada ? (g?.ydPapel ?? null) : null,
          ydEstandar,
          desvio: desvioPapel(ydPapel, ydEstandar),
          costo: +costoDeTalla(r, idTalla).toFixed(4),
          bloqueos,
          advertencias,
        };
      }),
      lineas: r.lineas.map((l) => ({
        idLinea: l.idLinea,
        codigo: l.codigo,
        descripcion: l.descripcion,
        categoria: l.categoria,
        unidad: l.unidad,
        area: l.area,
        consumoBase: l.consumoBase,
        varia: l.varia,
        esPapelRollo: l.esPapelRollo,
        valores: Object.fromEntries(
          r.corrido
            .filter((t) => t !== r.idTallaBase)
            .map((t) => [t, r.valores.get(clave(l.idLinea, t)) ?? null]),
        ),
      })),
      catalogoTallas: [...catalogo.tallas.values()]
        .filter((t) => t.nombre !== TALLA_YARDAS)
        .sort((a, b) => a.orden - b.orden),
    };
  }

  /**
   * Lista de recetas por completar, primero las que más se producen: así el
   * trabajo de llenar empieza donde más pesa.
   */
  async pendientes(filtro: FiltroPendientes = {}): Promise<FilaPendiente[]> {
    const catalogo = await cargarCatalogo(this.prisma);
    const recetas = await cargarRecetas(this.prisma, catalogo);
    const volumen = await this.prisma.$queryRaw<
      { id_producto: number; piezas: bigint }[]
    >`
      SELECT lp.id_producto, sum(lpt.cantidad)::bigint AS piezas
      FROM costeo.linea_produccion lp
      JOIN costeo.linea_produccion_talla lpt
        ON lpt.id_linea_produccion = lp.id_linea_produccion
      JOIN recetas.tallas t ON t.id_talla = lpt.id_talla
      WHERE t.nombre <> ${TALLA_YARDAS}
        AND coalesce(lp.fecha_cliente, lp.creado_en::date)
            >= current_date - ${DIAS_VOLUMEN}::int
      GROUP BY lp.id_producto
    `;
    const piezas = new Map(
      volumen.map((v) => [v.id_producto, Number(v.piezas)]),
    );
    const q = filtro.q?.trim().toLowerCase();

    return recetas
      .filter((r) => r.activo)
      .map((r) => {
        const otras = r.corrido.filter((t) => t !== r.idTallaBase);
        let porLlenar = 0;
        let porRevisar = 0;
        for (const l of r.lineas) {
          for (const t of otras) {
            if (r.valores.get(clave(l.idLinea, t))?.estado === 'SUGERIDO')
              porRevisar++;
            const falta = l.varia ? valorDe(r, l, t).falta : prellenable(r, l);
            if (falta) porLlenar++;
          }
        }
        return {
          idDesarrollo: r.idDesarrollo,
          codigo: r.codigo,
          descripcion: r.descripcion,
          producto: r.producto,
          tallaBase: r.idTallaBase
            ? this.nombre(catalogo, r.idTallaBase)
            : null,
          piezas: r.idProducto ? (piezas.get(r.idProducto) ?? 0) : 0,
          tallas: r.corrido.length,
          porLlenar,
          porRevisar,
          liberadas: liberadas(r).length,
          tienePapel: r.lineas.some((l) => l.esPapelRollo),
        };
      })
      .filter(
        (f) =>
          !q ||
          f.codigo.toLowerCase().includes(q) ||
          f.descripcion.toLowerCase().includes(q) ||
          (f.producto ?? '').toLowerCase().includes(q),
      )
      .filter(
        (f) =>
          !filtro.soloPendientes ||
          f.porLlenar > 0 ||
          f.porRevisar > 0 ||
          f.liberadas < f.tallas,
      )
      .sort((a, b) => b.piezas - a.piezas || a.codigo.localeCompare(b.codigo));
  }

  // ---------- Prellenado en lote ----------

  private planPrellenado(
    recetas: Receta[],
    catalogo: Catalogo,
    idUsuario: number,
  ) {
    const nuevos: ValorNuevo[] = [];
    const lineas: number[] = [];
    const conCambios: Receta[] = [];
    let valores = 0;
    let sinReferencia = 0;
    const sinTallaBase: string[] = [];
    const sinCorrido: string[] = [];
    for (const r of recetas) {
      if (!r.activo) continue;
      const candidatas = r.lineas.filter((l) => prellenable(r, l));
      if (candidatas.length === 0) continue;
      if (r.idTallaBase === null) {
        sinTallaBase.push(r.codigo);
        continue;
      }
      if (r.corrido.length <= 1) {
        sinCorrido.push(r.codigo);
        continue;
      }
      let cambio = false;
      for (const l of candidatas) {
        const s = sugeridosDeLinea(r, l, catalogo, idUsuario);
        sinReferencia += s.sinReferencia;
        // Sin nada que proponer no se prende "varía": la línea queda como está.
        if (s.sugeridos === 0) continue;
        nuevos.push(...s.nuevos);
        valores += s.sugeridos;
        lineas.push(l.idLinea);
        cambio = true;
      }
      if (cambio) conCambios.push(r);
    }
    return {
      nuevos,
      lineas,
      conCambios,
      resumen: {
        recetas: conCambios.length,
        lineas: lineas.length,
        valores,
        sinReferencia,
        sinTallaBase,
        sinCorrido,
      },
    };
  }

  async previewPrellenar(idUsuario: number) {
    const catalogo = await cargarCatalogo(this.prisma);
    const recetas = await cargarRecetas(this.prisma, catalogo);
    return this.planPrellenado(recetas, catalogo, idUsuario).resumen;
  }

  /**
   * Llena como SUGERIDO las tallas que faltan de telas y papel. No cambia el
   * consumo base de nada (los costos de hoy quedan iguales), no pisa ningún
   * valor y no libera ninguna talla.
   */
  async prellenar(idUsuario: number) {
    const resumen = await this.prisma.$transaction(
      async (tx) => {
        const catalogo = await cargarCatalogo(tx);
        const recetas = await cargarRecetas(tx, catalogo);
        const plan = this.planPrellenado(recetas, catalogo, idUsuario);
        await tx.desarrolloTalla.createMany({
          data: plan.conCambios.flatMap((r) =>
            r.corrido.map((idTalla) => ({
              idDesarrollo: r.idDesarrollo,
              idTalla,
            })),
          ),
          skipDuplicates: true,
        });
        await tx.desarrolloInsumo.updateMany({
          where: { idDesarrolloInsumo: { in: plan.lineas } },
          data: { variaPorTalla: true },
        });
        await tx.desarrolloInsumoTalla.createMany({
          data: plan.nuevos,
          skipDuplicates: true,
        });
        return plan.resumen;
      },
      { timeout: 120_000 },
    );
    await this.auditoria.registrar({
      idUsuario,
      entidad: 'recetas.desarrollo_talla',
      idEntidad: 'lote',
      accion: 'CREATE',
      datosNuevos: {
        operacion: 'prellenar en lote',
        recetas: resumen.recetas,
        valores: resumen.valores,
      },
    });
    return resumen;
  }

  // ---------- Escrituras sobre una receta ----------

  /** Transacción con la receta bloqueada: dos personas no la editan a la vez. */
  private async conReceta<T>(
    idDesarrollo: number,
    fn: (
      tx: Prisma.TransactionClient,
      r: Receta,
      catalogo: Catalogo,
    ) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`
          SELECT 1 FROM recetas.desarrollos
          WHERE id_desarrollo = ${idDesarrollo} FOR UPDATE
        `;
        const { receta, catalogo } = await this.una(tx, idDesarrollo);
        return fn(tx, receta, catalogo);
      },
      { timeout: 60_000 },
    );
  }

  private async registrar(
    idUsuario: number,
    idDesarrollo: number,
    datos: Record<string, unknown>,
  ) {
    // El código, para que la bitácora diga de qué receta se trata.
    const des = await this.prisma.desarrollo.findUnique({
      where: { idDesarrollo },
      select: { codigo: true },
    });
    await this.auditoria.registrar({
      idUsuario,
      entidad: 'recetas.desarrollo_talla',
      idEntidad: String(idDesarrollo),
      accion: 'UPDATE',
      datosNuevos: { ...datos, desarrollo: des?.codigo },
    });
  }

  private linea(r: Receta, idLinea: number): Linea {
    const l = r.lineas.find((x) => x.idLinea === idLinea);
    if (!l) throw new NotFoundException('Línea de receta no encontrada');
    return l;
  }

  private exigirSinLiberadas(
    catalogo: Catalogo,
    r: Receta,
    que: (nombres: string[]) => string = mensajeLiberadas,
  ) {
    const l = liberadas(r);
    if (l.length)
      throw new ConflictException(que(l.map((t) => this.nombre(catalogo, t))));
  }

  async guardarCorrido(
    idDesarrollo: number,
    idsTalla: number[],
    idUsuario: number,
  ) {
    const nombres = await this.conReceta(
      idDesarrollo,
      async (tx, r, catalogo) => {
        const pedidas = new Set(idsTalla);
        if (r.idTallaBase) pedidas.add(r.idTallaBase);
        for (const t of pedidas) {
          const talla = catalogo.tallas.get(t);
          if (!talla) throw new BadRequestException('Talla no reconocida');
          if (talla.nombre === TALLA_YARDAS)
            throw new BadRequestException(
              'YARDAS no es una talla de la receta: los servicios usan Consumo Estándar',
            );
        }
        const quitaLiberada = liberadas(r).filter((t) => !pedidas.has(t));
        if (quitaLiberada.length)
          throw new ConflictException(
            `No se puede quitar una talla liberada (${quitaLiberada
              .map((t) => this.nombre(catalogo, t))
              .join(', ')}): reabrila primero.`,
          );
        const nuevas = [...pedidas].filter((t) => !r.corrido.includes(t));
        await tx.desarrolloTalla.deleteMany({
          where: { idDesarrollo, idTalla: { notIn: [...pedidas] } },
        });
        await tx.desarrolloTalla.createMany({
          data: [...pedidas].map((idTalla) => ({ idDesarrollo, idTalla })),
          skipDuplicates: true,
        });
        // Las líneas que ya varían reciben sugerido en las tallas nuevas.
        if (nuevas.length) {
          const ahora = { ...r, corrido: nuevas };
          await tx.desarrolloInsumoTalla.createMany({
            data: r.lineas
              .filter((l) => l.varia)
              .flatMap(
                (l) => sugeridosDeLinea(ahora, l, catalogo, idUsuario).nuevos,
              ),
            skipDuplicates: true,
          });
        }
        return [...pedidas].map((t) => this.nombre(catalogo, t));
      },
    );
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: 'cambiar las tallas de la receta',
      tallas: nombres,
    });
    return { guardado: true };
  }

  async cambiarVaria(
    idDesarrollo: number,
    idLinea: number,
    varia: boolean,
    idUsuario: number,
  ) {
    const insumo = await this.conReceta(
      idDesarrollo,
      async (tx, r, catalogo) => {
        const l = this.linea(r, idLinea);
        if (!varia) {
          this.exigirSinLiberadas(
            catalogo,
            r,
            (n) =>
              `Hay tallas liberadas (${n.join(', ')}): reabrilas antes de volver esta línea "igual en todas".`,
          );
          await tx.desarrolloInsumoTalla.deleteMany({
            where: { idDesarrolloInsumo: idLinea },
          });
        } else {
          if (l.esPapelRollo) this.exigirSinLiberadas(catalogo, r);
          if (r.idTallaBase === null)
            throw new BadRequestException(
              'El desarrollo no tiene talla base: asignala en Editar antes de llenar por talla',
            );
          await asegurarCorrido(tx, r);
          await tx.desarrolloInsumoTalla.createMany({
            data: sugeridosDeLinea(r, l, catalogo, idUsuario).nuevos,
            skipDuplicates: true,
          });
        }
        await tx.desarrolloInsumo.update({
          where: { idDesarrolloInsumo: idLinea },
          data: { variaPorTalla: varia, tallaDecidida: true },
        });
        return l.codigo;
      },
    );
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: varia ? 'línea varía por talla' : 'línea igual en todas',
      insumo,
    });
    return { guardado: true };
  }

  async guardarValores(
    idDesarrollo: number,
    valores: ValorTallaDto[],
    idUsuario: number,
  ) {
    await this.conReceta(idDesarrollo, async (tx, r, catalogo) => {
      await asegurarCorrido(tx, r);
      for (const v of valores) {
        const l = this.linea(r, v.idLinea);
        if (v.idTalla === r.idTallaBase)
          throw new BadRequestException(
            'El consumo de la talla base se edita en la pestaña Receta',
          );
        if (!r.corrido.includes(v.idTalla))
          throw new BadRequestException(
            `La talla ${this.nombre(catalogo, v.idTalla)} no está en las tallas de la receta`,
          );
        if (esLiberada(r, v.idTalla))
          throw new ConflictException(
            `La talla ${this.nombre(catalogo, v.idTalla)} está liberada: reabrila para cambiarla`,
          );
        if (!l.varia)
          await tx.desarrolloInsumo.update({
            where: { idDesarrolloInsumo: l.idLinea },
            data: { variaPorTalla: true, tallaDecidida: true },
          });
        await this.escribirValor(tx, r, {
          idDesarrolloInsumo: l.idLinea,
          idDesarrollo,
          idTalla: v.idTalla,
          consumo: v.consumo,
          estado: 'VALIDADO',
          origen: 'MANUAL',
          actualizadoPor: idUsuario,
        });
      }
    });
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: 'guardar valores por talla',
      valores: valores.length,
    });
    return { guardados: valores.length };
  }

  private async escribirValor(db: Db, r: Receta, v: ValorNuevo) {
    const { idDesarrolloInsumo, idTalla, consumo, estado, origen } = v;
    await db.desarrolloInsumoTalla.upsert({
      where: { idDesarrolloInsumo_idTalla: { idDesarrolloInsumo, idTalla } },
      create: v,
      update: {
        consumo,
        estado,
        origen,
        actualizadoPor: v.actualizadoPor,
        actualizadoEn: new Date(),
      },
    });
  }

  async validar(
    idDesarrollo: number,
    idTalla: number | undefined,
    idUsuario: number,
  ) {
    const r = await this.conReceta(idDesarrollo, async (tx, receta) => {
      const { count } = await tx.desarrolloInsumoTalla.updateMany({
        where: {
          idDesarrollo,
          estado: 'SUGERIDO',
          ...(idTalla
            ? { idTalla }
            : { idTalla: { notIn: liberadas(receta) } }),
        },
        data: {
          estado: 'VALIDADO',
          actualizadoPor: idUsuario,
          actualizadoEn: new Date(),
        },
      });
      return count;
    });
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: 'dar por revisados los sugeridos',
      valores: r,
    });
    return { validados: r };
  }

  /**
   * Agrega a la receta los insumos del origen que le faltan (con área y consumo
   * de la talla base) y suma sus tallas. Nunca toca una línea que ya exista.
   */
  private async traerInsumos(
    tx: Db,
    catalogo: Catalogo,
    r: Receta,
    o: Receta,
  ): Promise<{ agregados: string[]; avisos: string[] }> {
    const agregados: string[] = [];
    const avisos: string[] = [];

    await asegurarCorrido(tx, r);
    await asegurarCorrido(tx, { ...o, idDesarrollo: r.idDesarrollo });

    const faltan = o.lineas.filter(
      (f) =>
        !r.lineas.some(
          (l) => l.idInsumo === f.idInsumo && l.idArea === f.idArea,
        ),
    );
    const activos = new Set(
      (
        await tx.insumo.findMany({
          where: {
            idInsumo: { in: faltan.map((f) => f.idInsumo) },
            activo: true,
          },
          select: { idInsumo: true },
        })
      ).map((i) => i.idInsumo),
    );
    const conLiberadas = liberadas(r).map((t) => this.nombre(catalogo, t));

    for (const f of faltan) {
      // En otra área se sumaría dos veces el mismo insumo.
      if (r.lineas.some((l) => l.idInsumo === f.idInsumo)) {
        avisos.push(
          `${f.codigo} no se agregó: ya está en la receta con otra área.`,
        );
        continue;
      }
      if (!activos.has(f.idInsumo)) {
        avisos.push(`${f.codigo} no se agregó: el insumo está inactivo.`);
        continue;
      }
      if (f.esPapelRollo && conLiberadas.length) {
        avisos.push(
          `${f.codigo} no se agregó. ${mensajeLiberadas(conLiberadas)}`,
        );
        continue;
      }
      const enBase =
        r.idTallaBase !== null && o.corrido.includes(r.idTallaBase)
          ? valorDe(o, f, r.idTallaBase)
          : null;
      await tx.desarrolloInsumo.create({
        data: {
          idDesarrollo: r.idDesarrollo,
          idInsumo: f.idInsumo,
          idArea: f.idArea,
          consumo: enBase && !enBase.falta ? enBase.consumo : f.consumoBase,
          tallaDecidida: f.decidida,
        },
      });
      agregados.push(f.codigo);
    }
    if (agregados.length && o.idTallaBase !== r.idTallaBase)
      avisos.push(
        'Las dos recetas tienen talla base distinta: revisá los consumos de la base.',
      );
    return { agregados, avisos };
  }

  /** Por qué no se copió nada, en palabras. */
  private porQueNada(r: Receta, o: Receta): string {
    if (r.lineas.length === 0)
      return 'La receta no tiene insumos: marcá "Agregar también los insumos que falten".';
    if (o.lineas.length === 0)
      return 'El desarrollo de origen no tiene insumos.';
    const comunes = o.lineas.filter((f) =>
      r.lineas.some((l) => l.idInsumo === f.idInsumo && l.idArea === f.idArea),
    );
    if (comunes.length === 0) return 'Ningún insumo coincide en código y área.';
    if (!comunes.some((f) => f.varia))
      return 'Los insumos que coinciden están "igual en todas" en el origen: no hay valores por talla que copiar.';
    if (!r.corrido.some((t) => t !== r.idTallaBase && o.corrido.includes(t)))
      return 'No hay tallas en común además de la base: marcalas en "Tallas de la receta".';
    return 'Las tallas que coinciden ya estaban revisadas o liberadas.';
  }

  /**
   * Copia las tallas de otra receta (variantes A/Y/W). Casa por insumo y área;
   * nunca pisa un valor ya revisado y todo lo copiado por talla queda como
   * sugerido. Con `completa` agrega además los insumos que faltan.
   */
  async copiar(
    idDesarrollo: number,
    codigoOrigen: string,
    completa: boolean,
    idUsuario: number,
  ) {
    const origen = await this.prisma.desarrollo.findUnique({
      where: { codigo: codigoOrigen.trim() },
      select: { idDesarrollo: true },
    });
    if (!origen)
      throw new NotFoundException(`No existe el desarrollo "${codigoOrigen}"`);
    if (origen.idDesarrollo === idDesarrollo)
      throw new BadRequestException('Elegí otro desarrollo, no el mismo');

    const resultado = await this.conReceta(
      idDesarrollo,
      async (tx, inicial, catalogo) => {
        const [o] = await cargarRecetas(tx, catalogo, [origen.idDesarrollo]);
        let r = inicial;
        let agregados: string[] = [];
        let avisos: string[] = [];
        if (completa) {
          ({ agregados, avisos } = await this.traerInsumos(tx, catalogo, r, o));
          // Con las líneas y tallas nuevas ya puestas.
          [r] = await cargarRecetas(tx, catalogo, [idDesarrollo]);
          if (!r) return { copiados: 0, lineas: 0, agregados: 0, avisos };
        }
        await asegurarCorrido(tx, r);
        if (r.idTallaBase === null)
          avisos.push(
            'El desarrollo no tiene talla base: no se copiaron valores por talla.',
          );
        let copiados = 0;
        let lineas = 0;
        for (const l of r.idTallaBase === null ? [] : r.lineas) {
          const fuente = o.lineas.find(
            (x) => x.idInsumo === l.idInsumo && x.idArea === l.idArea,
          );
          if (!fuente?.varia) continue;
          if (l.esPapelRollo && liberadas(r).length) continue;
          let algo = false;
          for (const t of r.corrido) {
            if (t === r.idTallaBase || esLiberada(r, t)) continue;
            if (!o.corrido.includes(t)) continue;
            if (valorDe(o, fuente, t).falta) continue;
            if (r.valores.get(clave(l.idLinea, t))?.estado === 'VALIDADO')
              continue;
            await this.escribirValor(tx, r, {
              idDesarrolloInsumo: l.idLinea,
              idDesarrollo,
              idTalla: t,
              consumo: valorDe(o, fuente, t).consumo,
              estado: 'SUGERIDO',
              origen: 'COPIA',
              actualizadoPor: idUsuario,
            });
            copiados++;
            algo = true;
          }
          if (!algo) continue;
          lineas++;
          // Las liberadas conservan el valor base si la línea recién empieza a variar.
          if (!l.varia)
            for (const t of liberadas(r))
              if (t !== r.idTallaBase)
                await this.escribirValor(tx, r, {
                  idDesarrolloInsumo: l.idLinea,
                  idDesarrollo,
                  idTalla: t,
                  consumo: l.consumoBase,
                  estado: 'VALIDADO',
                  origen: 'MANUAL',
                  actualizadoPor: idUsuario,
                });
          await tx.desarrolloInsumo.update({
            where: { idDesarrolloInsumo: l.idLinea },
            data: { variaPorTalla: true, tallaDecidida: true },
          });
        }
        if (
          !copiados &&
          !agregados.length &&
          !avisos.length &&
          r.idTallaBase !== null
        )
          avisos.push(this.porQueNada(r, o));
        return { copiados, lineas, agregados: agregados.length, avisos };
      },
    );
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: 'copiar tallas de otro desarrollo',
      origen: codigoOrigen.trim(),
      copiados: resultado.copiados,
      lineas: resultado.lineas,
      agregados: resultado.agregados,
    });
    return resultado;
  }

  // ---------- Etiquetas por talla (Fase 1b) ----------

  private planEtiquetas(catalogo: Catalogo, r: Receta) {
    const nombres = new Set([...catalogo.tallas.values()].map((t) => t.nombre));
    const familias = new Map<string, { linea: Linea; talla: string }[]>();
    for (const l of r.lineas) {
      const e = tallaDeEtiqueta(l.descripcion, nombres);
      if (!e) continue;
      const lista = familias.get(e.familia) ?? [];
      lista.push({ linea: l, talla: e.talla });
      familias.set(e.familia, lista);
    }
    const base = r.idTallaBase ? this.nombre(catalogo, r.idTallaBase) : null;
    const otras = r.corrido.filter((t) => t !== r.idTallaBase);
    const grupos: {
      familia: string;
      tallas: string[];
      sinEtiqueta: string[];
      lineas: {
        linea: Linea;
        talla: string;
        base: number;
        porTalla: { idTalla: number; consumo: number }[];
      }[];
    }[] = [];
    const unicas: string[] = [];
    for (const [familia, lineas] of familias) {
      // Con una sola etiqueta en la receta no hay nada que repartir: es la
      // etiqueta de la prenda, sea la talla que sea.
      if (new Set(lineas.map((x) => x.talla)).size < 2) {
        unicas.push(familia);
        continue;
      }
      const cantidad = Math.max(...lineas.map((x) => x.linea.consumoBase));
      const cubiertas = new Set(lineas.map((x) => x.talla));
      grupos.push({
        familia,
        tallas: lineas.map((x) => x.talla),
        sinEtiqueta: r.corrido
          .map((t) => this.nombre(catalogo, t))
          .filter((n) => !cubiertas.has(n)),
        lineas: lineas.map((x) => ({
          linea: x.linea,
          talla: x.talla,
          base: x.talla === base ? cantidad : 0,
          porTalla: otras.map((idTalla) => ({
            idTalla,
            consumo: this.nombre(catalogo, idTalla) === x.talla ? cantidad : 0,
          })),
        })),
      });
    }
    // La receta como quedaría, para mostrar el costo antes y después.
    const despues: Receta = {
      ...r,
      lineas: r.lineas.map((l) => ({ ...l })),
      valores: new Map(r.valores),
    };
    for (const g of grupos)
      for (const x of g.lineas) {
        const l = despues.lineas.find((y) => y.idLinea === x.linea.idLinea)!;
        l.consumoBase = x.base;
        l.varia = true;
        for (const v of x.porTalla)
          despues.valores.set(clave(l.idLinea, v.idTalla), {
            consumo: v.consumo,
            estado: 'SUGERIDO',
            origen: 'ETIQUETA',
          });
      }
    return { grupos, unicas, despues };
  }

  private resumenEtiquetas(catalogo: Catalogo, r: Receta) {
    const plan = this.planEtiquetas(catalogo, r);
    return {
      familias: plan.grupos.map((g) => ({
        familia: g.familia,
        tallas: g.tallas,
        sinEtiqueta: g.sinEtiqueta,
      })),
      unaSola: plan.unicas,
      costos: r.corrido.map((idTalla) => ({
        talla: this.nombre(catalogo, idTalla),
        esBase: idTalla === r.idTallaBase,
        antes: +costoDeTalla(r, idTalla).toFixed(4),
        despues: +costoDeTalla(plan.despues, idTalla).toFixed(4),
      })),
      liberadas: liberadas(r).map((t) => this.nombre(catalogo, t)),
      sinTallaBase: r.idTallaBase === null,
    };
  }

  async previewEtiquetas(idDesarrollo: number) {
    const { catalogo, receta } = await this.una(this.prisma, idDesarrollo);
    return this.resumenEtiquetas(catalogo, receta);
  }

  async aplicarEtiquetas(idDesarrollo: number, idUsuario: number) {
    const familias = await this.conReceta(
      idDesarrollo,
      async (tx, r, catalogo) => {
        this.exigirSinLiberadas(
          catalogo,
          r,
          (n) =>
            `Hay tallas liberadas (${n.join(', ')}): reabrilas antes de repartir las etiquetas.`,
        );
        if (r.idTallaBase === null)
          throw new BadRequestException('El desarrollo no tiene talla base');
        const { grupos } = this.planEtiquetas(catalogo, r);
        if (grupos.length === 0)
          throw new BadRequestException(
            'No hay etiquetas de varias tallas para repartir en esta receta',
          );
        await asegurarCorrido(tx, r);
        for (const g of grupos)
          for (const x of g.lineas) {
            await tx.desarrolloInsumo.update({
              where: { idDesarrolloInsumo: x.linea.idLinea },
              data: {
                consumo: x.base,
                variaPorTalla: true,
                tallaDecidida: true,
              },
            });
            for (const v of x.porTalla)
              await this.escribirValor(tx, r, {
                idDesarrolloInsumo: x.linea.idLinea,
                idDesarrollo,
                idTalla: v.idTalla,
                consumo: v.consumo,
                estado: 'SUGERIDO',
                origen: 'ETIQUETA',
                actualizadoPor: idUsuario,
              });
          }
        return grupos.map((g) => g.familia);
      },
    );
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: 'repartir etiquetas por talla',
      familias,
    });
    return { familias };
  }

  // ---------- Liberar y reabrir ----------

  async liberar(
    idDesarrollo: number,
    idTalla: number,
    motivo: string | undefined,
    idUsuario: number,
  ) {
    const hecho = await this.conReceta(
      idDesarrollo,
      async (tx, r, catalogo) => {
        const talla = this.nombre(catalogo, idTalla);
        if (esLiberada(r, idTalla))
          throw new ConflictException(`La talla ${talla} ya está liberada`);
        const { bloqueos, advertencias } = this.evaluar(catalogo, r, idTalla);
        if (bloqueos.length)
          throw new BadRequestException(
            `No se puede liberar ${talla}: ${bloqueos.join(' ')}`,
          );
        const texto = motivo?.trim() || null;
        if (advertencias.length && !texto)
          throw new BadRequestException({
            message: `Para liberar ${talla} escribí el motivo: ${advertencias.join(' ')}`,
            motivo: 'MOTIVO_REQUERIDO',
          });
        await asegurarCorrido(tx, r);
        const ydPapel = papelDeTalla(r, idTalla);
        await tx.desarrolloTalla.update({
          where: { idDesarrollo_idTalla: { idDesarrollo, idTalla } },
          data: {
            liberadaEn: new Date(),
            liberadaPor: idUsuario,
            motivoLiberacion: texto,
            ydPapel,
            reabiertaEn: null,
            reabiertaPor: null,
            motivoReapertura: null,
          },
        });
        return { talla, ydPapel, motivo: texto };
      },
    );
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: 'liberar talla',
      ...hecho,
    });
    return hecho;
  }

  async reabrir(
    idDesarrollo: number,
    idTalla: number,
    motivo: string,
    idUsuario: number,
  ) {
    const talla = await this.conReceta(
      idDesarrollo,
      async (tx, r, catalogo) => {
        if (!esLiberada(r, idTalla))
          throw new ConflictException('Esa talla no está liberada');
        await tx.desarrolloTalla.update({
          where: { idDesarrollo_idTalla: { idDesarrollo, idTalla } },
          data: {
            liberadaEn: null,
            liberadaPor: null,
            motivoLiberacion: null,
            ydPapel: null,
            reabiertaEn: new Date(),
            reabiertaPor: idUsuario,
            motivoReapertura: motivo.trim(),
          },
        });
        return this.nombre(catalogo, idTalla);
      },
    );
    await this.registrar(idUsuario, idDesarrollo, {
      operacion: 'reabrir talla',
      talla,
      motivo: motivo.trim(),
    });
    return { reabierta: talla };
  }
}
