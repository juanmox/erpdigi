import { Prisma } from '@prisma/client';

/**
 * Fija o quita la fecha de exportación de los ítems tocados y de sus órdenes: un
 * ítem está exportado cuando TODA su cantidad está despachada, y la orden cuando
 * lo están todos sus ítems con cantidad. Se recalcula después de cada cambio
 * (mover, anular, ajustar o editar las tallas) en vez de sumarle o restarle, así
 * que nunca puede quedar desfasada.
 */
export async function recalcularExportacion(
  db: Prisma.TransactionClient,
  idsLinea: number[],
): Promise<void> {
  if (idsLinea.length === 0) return;
  await db.$executeRaw`
    WITH x AS (
      SELECT l.id_linea_produccion AS id,
             (SELECT COALESCE(SUM(t.cantidad), 0)
                FROM costeo.linea_produccion_talla t
               WHERE t.id_linea_produccion = l.id_linea_produccion) AS cantidad,
             COALESCE(SUM(b.cantidad), 0) AS exportado,
             MAX(b.desde) AS fecha
        FROM costeo.linea_produccion l
        LEFT JOIN produccion.bulto b
          ON b.id_linea_produccion = l.id_linea_produccion AND b.estado = 'EXPORTADO'
         AND b.pista = 'PRINCIPAL'
       WHERE l.id_linea_produccion = ANY(${idsLinea}::int[])
       GROUP BY l.id_linea_produccion
    ), nueva AS (
      SELECT id, CASE WHEN cantidad > 0 AND exportado >= cantidad THEN fecha END AS fecha
        FROM x
    )
    UPDATE costeo.linea_produccion l
       SET fecha_exportacion = nueva.fecha
      FROM nueva
     WHERE l.id_linea_produccion = nueva.id
       AND l.fecha_exportacion IS DISTINCT FROM nueva.fecha`;
  await db.$executeRaw`
    WITH x AS (
      SELECT l.id_orden_produccion AS id,
             CASE
               WHEN COUNT(*) FILTER (WHERE q.cantidad > 0) > 0
                AND COUNT(*) FILTER (WHERE q.cantidad > 0 AND l.fecha_exportacion IS NULL) = 0
               THEN MAX(l.fecha_exportacion)
             END AS fecha
        FROM costeo.linea_produccion l
        CROSS JOIN LATERAL (
          SELECT COALESCE(SUM(t.cantidad), 0) AS cantidad
            FROM costeo.linea_produccion_talla t
           WHERE t.id_linea_produccion = l.id_linea_produccion
        ) q
       WHERE l.id_orden_produccion IN (
               SELECT id_orden_produccion FROM costeo.linea_produccion
                WHERE id_linea_produccion = ANY(${idsLinea}::int[]))
       GROUP BY l.id_orden_produccion
    )
    UPDATE costeo.orden_produccion o
       SET fecha_exportacion = x.fecha
      FROM x
     WHERE o.id_orden_produccion = x.id
       AND o.fecha_exportacion IS DISTINCT FROM x.fecha`;
}
