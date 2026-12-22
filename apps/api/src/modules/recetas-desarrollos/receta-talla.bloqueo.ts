import { ConflictException } from '@nestjs/common';
import type { Db } from './receta-talla.datos';

/**
 * Candado para las demás formas de tocar una receta (pestaña Receta, import de
 * desarrollos, cambio de talla base). Con una talla liberada no se puede cambiar
 * el papel de rollo; hilo, bolsa y demás se siguen editando como siempre. Lo que
 * se descuenta del rollo está además congelado en `desarrollo_talla.yd_papel`.
 */
export async function nombresLiberadas(
  db: Db,
  idDesarrollo: number,
): Promise<string[]> {
  const filas = await db.desarrolloTalla.findMany({
    where: { idDesarrollo, liberadaEn: { not: null } },
    select: { talla: { select: { nombre: true, orden: true } } },
    orderBy: { talla: { orden: 'asc' } },
  });
  return filas.map((f) => f.talla.nombre);
}

export async function esPapelDeRollo(db: Db, idInsumo: number) {
  return (
    (await db.tipoPapel.findFirst({
      where: { idInsumo },
      select: { idTipoPapel: true },
    })) !== null
  );
}

export const mensajeLiberadas = (tallas: string[]) =>
  `Hay tallas liberadas (${tallas.join(', ')}): para cambiar el papel de rollo reabrí esas tallas en la pestaña "Por talla".`;

export async function exigirPapelLibre(
  db: Db,
  idDesarrollo: number,
  idInsumo: number,
) {
  if (!(await esPapelDeRollo(db, idInsumo))) return;
  const tallas = await nombresLiberadas(db, idDesarrollo);
  if (tallas.length) throw new ConflictException(mensajeLiberadas(tallas));
}

/**
 * Al cambiar la talla base, `consumo` pasa a ser el valor de la base nueva y la
 * anterior conserva el suyo como valor propio. Solo afecta líneas que varían.
 */
export async function cambiarTallaBase(
  db: Db,
  idDesarrollo: number,
  anterior: number | null,
  nueva: number | null,
  idUsuario: number,
) {
  const tallas = await nombresLiberadas(db, idDesarrollo);
  if (tallas.length)
    throw new ConflictException(
      `No se puede cambiar la talla base con tallas liberadas (${tallas.join(', ')}). Reabrilas primero.`,
    );
  if (anterior === null || nueva === null || anterior === nueva) return;
  const lineas = await db.desarrolloInsumo.findMany({
    where: { idDesarrollo, variaPorTalla: true },
    include: { tallas: true },
  });
  if (lineas.length === 0) return;
  if (
    lineas.some((l) =>
      l.tallas.some((v) => v.idTalla === nueva && v.estado === 'SUGERIDO'),
    )
  )
    throw new ConflictException(
      'La talla que querés usar como base tiene valores sugeridos sin revisar. Validalos primero en la pestaña "Por talla".',
    );
  await db.desarrolloTalla.createMany({
    data: [anterior, nueva].map((idTalla) => ({ idDesarrollo, idTalla })),
    skipDuplicates: true,
  });
  for (const l of lineas) {
    const valorNuevo = l.tallas.find((v) => v.idTalla === nueva);
    await db.desarrolloInsumoTalla.upsert({
      where: {
        idDesarrolloInsumo_idTalla: {
          idDesarrolloInsumo: l.idDesarrolloInsumo,
          idTalla: anterior,
        },
      },
      create: {
        idDesarrolloInsumo: l.idDesarrolloInsumo,
        idDesarrollo,
        idTalla: anterior,
        consumo: l.consumo,
        estado: 'VALIDADO',
        origen: 'MANUAL',
        actualizadoPor: idUsuario,
      },
      update: { consumo: l.consumo, estado: 'VALIDADO' },
    });
    if (valorNuevo) {
      await db.desarrolloInsumo.update({
        where: { idDesarrolloInsumo: l.idDesarrolloInsumo },
        data: { consumo: valorNuevo.consumo },
      });
      await db.desarrolloInsumoTalla.delete({
        where: {
          idDesarrolloInsumo_idTalla: {
            idDesarrolloInsumo: l.idDesarrolloInsumo,
            idTalla: nueva,
          },
        },
      });
    }
  }
}
