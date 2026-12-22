import type { Prisma, PrismaClient } from '@prisma/client';
import { TALLA_YARDAS } from '../../common/enguiamiento';

/**
 * De dónde salen las yardas de papel por pieza. Es el ÚNICO lugar que lo decide:
 * la orden en pantalla, el estimado contra el rollo y la captura pasan por acá,
 * para que el operario nunca vea un número y se le descuente otro.
 *
 * La receta manda solo si se cumplen las TRES cosas: el interruptor de la empresa
 * está prendido, esa talla del producto está LIBERADA y no es un servicio por
 * yardas. En cualquier otro caso, Consumo Estándar, igual que siempre. Que la
 * receta "tenga un número" en esa talla no alcanza: puede ser un sugerido que
 * nadie revisó.
 */
export interface FuenteConsumo {
  fuente: 'ESTANDAR' | 'RECETA';
  /** null = no se puede calcular (falta el estándar y la talla no está liberada). */
  ydPorPieza: number | null;
  idConsumoEstandar: number | null;
}

export interface EstandarVigente {
  idConsumoEstandar: number;
  yardas: number;
}

export function resolverFuente(entrada: {
  interruptor: boolean;
  talla: string;
  estandar: EstandarVigente | undefined;
  /** Yardas de papel congeladas al liberar la talla, si está liberada. */
  ydLiberada: number | undefined;
}): FuenteConsumo {
  const { interruptor, talla, estandar, ydLiberada } = entrada;
  if (interruptor && talla !== TALLA_YARDAS && ydLiberada && ydLiberada > 0)
    return {
      fuente: 'RECETA',
      ydPorPieza: ydLiberada,
      idConsumoEstandar: null,
    };
  return {
    fuente: 'ESTANDAR',
    ydPorPieza: estandar ? estandar.yardas : null,
    idConsumoEstandar: estandar?.idConsumoEstandar ?? null,
  };
}

/**
 * Lee el interruptor de la empresa y, solo si está prendido, las tallas
 * liberadas de esos productos. Con el interruptor apagado no consulta ninguna
 * receta: es exactamente el camino de siempre.
 */
export async function cargarFuenteReceta(
  db: PrismaClient | Prisma.TransactionClient,
  idEmpresa: number,
  idsProducto: number[],
): Promise<{ interruptor: boolean; liberadas: Map<string, number> }> {
  const empresa = await db.empresa.findUnique({
    where: { idEmpresa },
    select: { consumoDesdeReceta: true },
  });
  const interruptor = empresa?.consumoDesdeReceta === true;
  const liberadas = new Map<string, number>();
  if (!interruptor || idsProducto.length === 0)
    return { interruptor, liberadas };

  const filas = await db.$queryRaw<
    { id_producto: number; id_talla: number; yd_papel: Prisma.Decimal }[]
  >`
    SELECT p.id_producto, dt.id_talla, dt.yd_papel
    FROM recetas.productos p
    JOIN recetas.desarrollos d ON d.codigo = p.desarrollo
    JOIN recetas.desarrollo_talla dt ON dt.id_desarrollo = d.id_desarrollo
    WHERE dt.liberada_en IS NOT NULL
      AND p.id_producto = ANY(${idsProducto})
  `;
  for (const f of filas)
    liberadas.set(`${f.id_producto}|${f.id_talla}`, Number(f.yd_papel));
  return { interruptor, liberadas };
}
