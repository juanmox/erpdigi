import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  ajusteDeIngreso,
  MOTIVO_AJUSTE_AUTOMATICO,
  MOTIVO_INGRESO_AUTOMATICO,
  paralelasDe,
  rutaPasaPorCorte,
} from '../../common/mes-pistas';
import { cantidadDeLinea } from './mes-datos';

type Tx = Prisma.TransactionClient;

const INCLUDE = {
  tallas: {
    select: {
      cantidad: true,
      talla: { select: { nombre: true, orden: true } },
    },
  },
  ruta: {
    select: {
      estaciones: {
        select: { idEstacion: true },
        orderBy: { secuencia: 'asc' as const },
      },
    },
  },
} satisfies Prisma.LineaProduccionInclude;

async function estacionesDeIngreso(tx: Tx) {
  const estaciones = await tx.estacion.findMany({
    where: { activa: true },
    select: { idEstacion: true, codigo: true, paralela: true },
  });
  const diseno = estaciones.find((e) => e.codigo === 'DIS') ?? null;
  const paralelas = paralelasDe(
    new Map(estaciones.map((e) => [e.idEstacion, e])),
  );
  return { diseno, corte: paralelas[0] ?? null, paralelas };
}

/**
 * Los ítems recién importados entran de una vez a Diseño (la ruta principal) y a
 * Corte (la tela, en paralelo si la ruta pasa por ahí o todavía no tiene). Una
 * lectura automática por estación, en la misma transacción del import: si algo
 * falla, no queda nada a medias. Los ítems que ya tienen bultos o no traen
 * cantidad no se tocan.
 */
export async function ingresarLineasNuevas(
  tx: Tx,
  idEmpresa: number,
  idUsuario: number,
  idsLinea: number[],
): Promise<{ diseno: number; corte: number }> {
  if (idsLinea.length === 0) return { diseno: 0, corte: 0 };
  const { diseno, corte, paralelas } = await estacionesDeIngreso(tx);
  if (!diseno) return { diseno: 0, corte: 0 };

  const lineas = await tx.lineaProduccion.findMany({
    where: { idLineaProduccion: { in: idsLinea }, bultos: { none: {} } },
    include: INCLUDE,
    orderBy: { idLineaProduccion: 'asc' },
  });
  const conCantidad = lineas
    .map((l) => ({
      id: l.idLineaProduccion,
      cantidad: cantidadDeLinea(l).cantidad,
      pasaPorCorte: rutaPasaPorCorte(
        l.ruta
          ? { numero: 0, pasos: l.ruta.estaciones.map((e) => e.idEstacion) }
          : null,
        paralelas,
      ),
    }))
    .filter((l) => l.cantidad > 0);
  if (conCantidad.length === 0) return { diseno: 0, corte: 0 };

  const entradas: { idEstacion: number; pista: 'PRINCIPAL' | 'CORTE' }[] = [
    { idEstacion: diseno.idEstacion, pista: 'PRINCIPAL' },
    ...(corte !== null ? [{ idEstacion: corte, pista: 'CORTE' as const }] : []),
  ];
  const resultado = { diseno: 0, corte: 0 };
  for (const e of entradas) {
    const destino = conCantidad.filter(
      (l) => e.pista === 'PRINCIPAL' || l.pasaPorCorte,
    );
    if (destino.length === 0) continue;
    const idLectura = randomUUID();
    await tx.lectura.create({
      data: {
        idLectura,
        idEmpresa,
        tipo: 'INGRESO',
        idEstacion: e.idEstacion,
        origen: 'AUTOMATICO',
        motivo: MOTIVO_INGRESO_AUTOMATICO,
        creadoPor: idUsuario,
      },
    });
    const bultos = await tx.bulto.createManyAndReturn({
      data: destino.map((l) => ({
        idEmpresa,
        idLineaProduccion: l.id,
        cantidad: l.cantidad,
        estado: 'EN_PROCESO',
        idEstacion: e.idEstacion,
        pista: e.pista,
        creadoPor: idUsuario,
      })),
      select: { idBulto: true, cantidad: true },
    });
    await tx.movimiento.createMany({
      data: bultos.map((b) => ({
        idLectura,
        idBulto: b.idBulto,
        tipo: 'INGRESO',
        cantidad: b.cantidad,
        despuesCantidad: b.cantidad,
        despuesEstado: 'EN_PROCESO',
      })),
    });
    if (e.pista === 'PRINCIPAL') resultado.diseno = bultos.length;
    else resultado.corte = bultos.length;
  }
  return resultado;
}

/**
 * Si se le cambia la cantidad o la ruta a un ítem cuyos bultos siguen intactos
 * (solo el ingreso automático los tocó), los bultos se ajustan solos: nadie
 * escaneó nada, así que no hay nada que cuadrar a mano. Si ya hubo una lectura
 * real, no se toca nada y vale lo de siempre (`reconciliar` al escanear).
 */
export async function ajustarIngresoAutomatico(
  tx: Tx,
  idEmpresa: number,
  idUsuario: number,
  idsLinea: number[],
): Promise<void> {
  if (idsLinea.length === 0) return;
  const { paralelas } = await estacionesDeIngreso(tx);
  const lineas = await tx.lineaProduccion.findMany({
    where: { idLineaProduccion: { in: idsLinea } },
    include: {
      ...INCLUDE,
      bultos: {
        where: { estado: { notIn: ['UNIDO', 'ANULADO'] } },
        orderBy: { idBulto: 'asc' },
      },
    },
  });
  const conBultos = lineas.filter((l) => l.bultos.length > 0);
  if (conBultos.length === 0) return;

  // Intactos: ningún movimiento vigente que no sea el del ingreso automático.
  const tocados = await tx.$queryRaw<{ id_bulto: number }[]>`
    SELECT DISTINCT m.id_bulto
      FROM produccion.movimiento m
      JOIN produccion.lectura l ON l.id_lectura = m.id_lectura
     WHERE m.id_bulto IN (
             SELECT id_bulto FROM produccion.bulto
              WHERE id_linea_produccion = ANY(${conBultos.map((l) => l.idLineaProduccion)}::int[]))
       AND l.anulada_en IS NULL
       AND NOT (l.origen = 'AUTOMATICO'
            AND l.motivo IN (${MOTIVO_INGRESO_AUTOMATICO}, ${MOTIVO_AJUSTE_AUTOMATICO}))`;
  const tocado = new Set(tocados.map((t) => t.id_bulto));

  for (const linea of conBultos) {
    if (linea.bultos.some((b) => tocado.has(b.idBulto))) continue;
    const cantidad = cantidadDeLinea(linea).cantidad;
    const pasaPorCorte = rutaPasaPorCorte(
      linea.ruta
        ? { numero: 0, pasos: linea.ruta.estaciones.map((e) => e.idEstacion) }
        : null,
      paralelas,
    );
    const cambios = linea.bultos
      .filter((b) => b.estado === 'EN_PROCESO')
      .map((b) => ({
        b,
        ajuste: ajusteDeIngreso(
          b.cantidad,
          cantidad,
          pasaPorCorte,
          b.pista === 'CORTE',
        ),
      }))
      .filter((c) => c.ajuste.tipo !== 'NADA');
    if (cambios.length === 0) continue;

    const idLectura = randomUUID();
    await tx.lectura.create({
      data: {
        idLectura,
        idEmpresa,
        tipo: 'AJUSTE',
        origen: 'AUTOMATICO',
        motivo: MOTIVO_AJUSTE_AUTOMATICO,
        creadoPor: idUsuario,
      },
    });
    for (const { b, ajuste } of cambios) {
      const queda = ajuste.tipo === 'CANTIDAD' ? ajuste.cantidad : 0;
      await tx.bulto.update({
        where: { idBulto: b.idBulto },
        data:
          queda === 0
            ? { cantidad: 0, estado: 'ANULADO' }
            : { cantidad: queda },
      });
      await tx.movimiento.create({
        data: {
          idLectura,
          idBulto: b.idBulto,
          tipo: 'AJUSTE',
          cantidad: Math.abs(b.cantidad - queda),
          despuesCantidad: queda,
          despuesEstado: queda === 0 ? 'ANULADO' : 'EN_PROCESO',
          antesCantidad: b.cantidad,
          antesEstado: b.estado,
          antesIdEstacion: b.idEstacion,
          antesIdEstacionRuta: b.idEstacionRuta,
          antesDesde: b.desde,
          antesIdLineaPlanta: b.idLineaPlanta,
        },
      });
    }
  }
}

/**
 * ¿Algún bulto de estos ítems tuvo una lectura de verdad (aunque esté anulada)?
 * El ingreso automático de la importación no cuenta: es parte de cargar el ítem.
 */
export async function hayLecturasReales(
  db: Tx | PrismaClientLike,
  idsLinea: number[],
): Promise<boolean> {
  if (idsLinea.length === 0) return false;
  const filas = await db.$queryRaw<{ hay: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
        FROM produccion.movimiento m
        JOIN produccion.lectura l ON l.id_lectura = m.id_lectura
        JOIN produccion.bulto b ON b.id_bulto = m.id_bulto
       WHERE b.id_linea_produccion = ANY(${idsLinea}::int[])
         AND l.origen <> 'AUTOMATICO'
    ) AS hay`;
  return filas[0]?.hay === true;
}

type PrismaClientLike = { $queryRaw: Tx['$queryRaw'] };

/** Borra el seguimiento automático de ítems que se van a eliminar (sin lecturas reales). */
export async function borrarIngresoAutomatico(
  tx: Tx,
  idsLinea: number[],
): Promise<void> {
  if (idsLinea.length === 0) return;
  const bultos = await tx.bulto.findMany({
    where: { idLineaProduccion: { in: idsLinea } },
    select: { idBulto: true },
  });
  if (bultos.length === 0) return;
  const idsBulto = bultos.map((b) => b.idBulto);
  const lecturas = await tx.movimiento.findMany({
    where: { idBulto: { in: idsBulto } },
    select: { idLectura: true },
    distinct: ['idLectura'],
  });
  await tx.contenedorBulto.deleteMany({ where: { idBulto: { in: idsBulto } } });
  await tx.movimiento.deleteMany({ where: { idBulto: { in: idsBulto } } });
  await tx.bulto.deleteMany({ where: { idBulto: { in: idsBulto } } });
  // Las lecturas automáticas que se quedaron sin ningún movimiento ya no dicen nada.
  await tx.lectura.deleteMany({
    where: {
      idLectura: { in: lecturas.map((l) => l.idLectura) },
      origen: 'AUTOMATICO',
      movimientos: { none: {} },
    },
  });
}
