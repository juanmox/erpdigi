import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  inicioDelDiaGT,
  inicioDelDiaSiguienteGT,
} from '../../common/dia-guatemala';
import {
  diasDelRango,
  fraseEntregas,
  frasePlanta,
  fraseTipos,
  motivoRangoInvalido,
  rangoSemana,
  TRAMOS,
  type Tramo,
} from '../../common/mes-dashboard';
import { limitesPorEstacion } from '../../common/mes-wip';
import { PrismaService } from '../../prisma/prisma.service';

export interface FiltrosDashboard {
  idCliente?: number;
  deporte?: string;
  idEstilo?: number;
  /** Las dos empresas a la vez: pide `produccion.consolidado.ver`. */
  consolidado: boolean;
}

interface Actor {
  idEmpresa: number;
  puedeConsolidado: boolean;
}

/** Tope de días de cada pestaña: la matriz de planta es la más cara. */
const MAX_DIAS_PLANTA = 62;
const MAX_DIAS_ENTREGAS = 366;
const MAX_CRITICAS = 300;
const MAX_CELDA = 200;
const MAX_RUSH = 100;

const GT = Prisma.sql`'America/Guatemala'`;
const n = (v: unknown): number => Number(v ?? 0);

/** El estado de un bulto que cuenta como "en planta" (TERMINADO va en tránsito). */
const EN_PLANTA = Prisma.sql`('EN_PROCESO', 'TERMINADO')`;

@Injectable()
export class MesDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private hoy(): string {
    return new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Guatemala',
    });
  }

  private validar(
    f: FiltrosDashboard,
    a: Actor,
    desde: string,
    hasta: string,
    maxDias: number,
  ) {
    if (f.consolidado && !a.puedeConsolidado)
      throw new ForbiddenException(
        'No tenés permiso para ver las dos empresas a la vez.',
      );
    const motivo = motivoRangoInvalido(desde, hasta, maxDias);
    if (motivo) throw new BadRequestException(motivo);
  }

  /**
   * Los ítems (líneas de producción) con su cantidad, tipo de orden, cliente,
   * deporte y estilo, ya filtrados. Es la base de todas las consultas: un ítem
   * sin ninguna cantidad no cuenta. `extra` agrega condiciones sobre `lp`, `op`,
   * `p` o `q`; una orden "exportada" lo está cuando todos sus ítems lo están.
   */
  private lineas(
    f: FiltrosDashboard,
    a: Actor,
    extra: Prisma.Sql[] = [],
  ): Prisma.Sql {
    const donde: Prisma.Sql[] = [
      Prisma.sql`(COALESCE(q.piezas, 0) + COALESCE(q.yardas, 0)) > 0`,
      ...(f.consolidado ? [] : [Prisma.sql`lp.id_empresa = ${a.idEmpresa}`]),
      ...(f.idCliente ? [Prisma.sql`op.id_cliente = ${f.idCliente}`] : []),
      ...(f.deporte ? [Prisma.sql`p.deporte = ${f.deporte}`] : []),
      ...(f.idEstilo ? [Prisma.sql`p.id_estilo = ${f.idEstilo}`] : []),
      ...extra,
    ];
    return Prisma.sql`
      SELECT lp.id_linea_produccion AS id,
             lp.codigo_line,
             lp.id_orden_produccion AS id_op,
             op.codigo AS op,
             op.id_cliente,
             c.nombre AS cliente,
             t.codigo AS tipo,
             t.nombre AS tipo_nombre,
             t.orden AS tipo_orden,
             lp.fecha_cliente,
             (lp.fecha_exportacion AT TIME ZONE ${GT})::date AS exportada_el,
             (op.fecha_exportacion AT TIME ZONE ${GT})::date AS op_exportada_el,
             (op.creado_en AT TIME ZONE ${GT})::date AS op_creada_el,
             COALESCE(q.piezas, 0)::int AS piezas,
             COALESCE(q.yardas, 0)::int AS yardas,
             e.nombre AS estilo,
             p.deporte
        FROM costeo.linea_produccion lp
        JOIN costeo.orden_produccion op
          ON op.id_orden_produccion = lp.id_orden_produccion
        JOIN recetas.productos p ON p.id_producto = lp.id_producto
        JOIN recetas.clientes c ON c.id_cliente = op.id_cliente
        JOIN produccion.tipo_orden t ON t.id_tipo_orden = lp.id_tipo_orden
        LEFT JOIN recetas.estilos e ON e.id_estilo = p.id_estilo
        CROSS JOIN LATERAL (
          SELECT SUM(CASE WHEN ta.nombre = 'YARDAS' THEN 0 ELSE lt.cantidad END) AS piezas,
                 SUM(CASE WHEN ta.nombre = 'YARDAS' THEN lt.cantidad ELSE 0 END) AS yardas
            FROM costeo.linea_produccion_talla lt
            JOIN recetas.tallas ta ON ta.id_talla = lt.id_talla
           WHERE lt.id_linea_produccion = lp.id_linea_produccion
        ) q
       WHERE ${Prisma.join(donde, ' AND ')}`;
  }

  /** Estación (agrupada en su madre) donde está ahora el bulto más viejo de un ítem. */
  private static readonly ESTACION_ACTUAL = Prisma.sql`
    LEFT JOIN LATERAL (
      SELECT COALESCE(e.id_estacion_padre, e.id_estacion) AS grupo, b.estado
        FROM produccion.bulto b
        JOIN produccion.estacion e ON e.id_estacion = b.id_estacion
       WHERE b.id_linea_produccion = li.id
         AND b.estado IN ('EN_PROCESO', 'TERMINADO')
         AND b.id_estacion IS NOT NULL
         AND b.pista = 'PRINCIPAL'
       ORDER BY b.desde
       LIMIT 1
    ) st ON TRUE`;

  // ───────────────────────────── Opciones ─────────────────────────────

  async opciones(a: Actor) {
    const hoy = this.hoy();
    const [clientes, deportes, estilos] = await Promise.all([
      this.prisma.$queryRaw<{ id: number; nombre: string }[]>`
        SELECT c.id_cliente AS id, c.nombre
          FROM recetas.clientes c
         WHERE c.id_cliente IN (SELECT DISTINCT id_cliente FROM costeo.orden_produccion)
         ORDER BY c.nombre`,
      this.prisma.$queryRaw<{ nombre: string }[]>`
        SELECT nombre FROM recetas.deportes ORDER BY nombre`,
      this.prisma.$queryRaw<{ id: number; nombre: string }[]>`
        SELECT id_estilo AS id, nombre FROM recetas.estilos WHERE activo ORDER BY nombre`,
    ]);
    return {
      hoy,
      semanas: {
        actual: rangoSemana(hoy, 0),
        anterior: rangoSemana(hoy, -1),
        proxima: rangoSemana(hoy, 1),
      },
      clientes,
      deportes: deportes.map((d) => d.nombre),
      estilos,
      puedeConsolidado: a.puedeConsolidado,
    };
  }

  // ───────────────────────────── Planta ─────────────────────────────

  /**
   * Movimientos de ingreso por estación y día: una fila por orden que entró.
   * Estaciones agrupadas en su madre (Montaje cuenta como Diseño).
   */
  private flujoBase(lin: Prisma.Sql, desdeTs: Date, hastaTs: Date): Prisma.Sql {
    return Prisma.sql`
      WITH lin AS (${lin})
      SELECT (l.creado_en AT TIME ZONE ${GT})::date AS dia,
             COALESCE(e.id_estacion_padre, e.id_estacion) AS grupo,
             li.id_op
        FROM produccion.movimiento m
        JOIN produccion.lectura l ON l.id_lectura = m.id_lectura AND l.anulada_en IS NULL
        JOIN produccion.estacion e ON e.id_estacion = l.id_estacion
        JOIN produccion.bulto b ON b.id_bulto = m.id_bulto
        JOIN lin li ON li.id = b.id_linea_produccion
       WHERE m.tipo = 'INGRESO'
         AND l.creado_en >= ${desdeTs} AND l.creado_en < ${hastaTs}`;
  }

  /**
   * Foto diaria de lo que había en cada estación al cierre del día. Cada
   * movimiento deja al bulto en un estado desde su hora hasta el siguiente
   * movimiento; el día cuenta si su cierre cae dentro de ese tramo. Una lectura
   * anulada no existió. TERMINADO (en tránsito) y EXPORTADO no cuentan.
   */
  private cierreBase(
    lin: Prisma.Sql,
    desde: string,
    hasta: string,
    hoy: string,
  ): Prisma.Sql {
    const ultimo = hasta < hoy ? hasta : hoy;
    return Prisma.sql`
      WITH lin AS (${lin}),
      mov AS (
        SELECT li.id_op,
               l.creado_en AS t,
               COALESCE(l.id_estacion, m.antes_id_estacion) AS est,
               m.despues_estado,
               m.despues_cantidad,
               LEAD(l.creado_en) OVER (
                 PARTITION BY m.id_bulto ORDER BY l.creado_en, m.id_movimiento
               ) AS hasta
          FROM produccion.movimiento m
          JOIN produccion.lectura l ON l.id_lectura = m.id_lectura AND l.anulada_en IS NULL
          JOIN produccion.bulto b ON b.id_bulto = m.id_bulto
          JOIN lin li ON li.id = b.id_linea_produccion
         WHERE l.creado_en < ${inicioDelDiaSiguienteGT(ultimo)}
      ),
      dias AS (
        SELECT d::date AS dia,
               ((d::date + 1)::timestamp AT TIME ZONE ${GT}) AS fin
          FROM generate_series(${desde}::date, ${ultimo}::date, interval '1 day') d
      )
      SELECT dias.dia,
             COALESCE(e.id_estacion_padre, e.id_estacion) AS grupo,
             mov.id_op
        FROM dias
        JOIN mov ON mov.t < dias.fin AND (mov.hasta IS NULL OR mov.hasta >= dias.fin)
        JOIN produccion.estacion e ON e.id_estacion = mov.est
       WHERE mov.despues_estado = 'EN_PROCESO' AND mov.despues_cantidad > 0`;
  }

  async planta(f: FiltrosDashboard, a: Actor, desde: string, hasta: string) {
    this.validar(f, a, desde, hasta, MAX_DIAS_PLANTA);
    const hoy = this.hoy();
    const ahora = new Date();
    const desdeTs = inicioDelDiaGT(desde);
    const hastaTs = inicioDelDiaSiguienteGT(hasta);

    const estaciones = await this.prisma.estacion.findMany({
      where: { activa: true },
      orderBy: [{ orden: 'asc' }, { idEstacion: 'asc' }],
    });
    const limites = limitesPorEstacion(estaciones);

    // Solo los ítems que alguna vez tuvieron un bulto: son los únicos con historia.
    const linPlanta = this.lineas(f, a, [
      Prisma.sql`lp.id_linea_produccion IN (SELECT id_linea_produccion FROM produccion.bulto)`,
    ]);

    const [ahoraFilas, flujo, cierre, ingresaron, exportadas, lecturas] =
      await Promise.all([
        this.prisma.$queryRaw<
          {
            id_estacion: number;
            estado: string;
            id_op: number;
            piezas: number;
            desde: Date;
          }[]
        >`
          WITH lin AS (${linPlanta})
          SELECT b.id_estacion, b.estado, li.id_op,
                 SUM(CASE WHEN li.piezas > 0 THEN b.cantidad ELSE 0 END)::int AS piezas,
                 MIN(b.desde) AS desde
            FROM produccion.bulto b
            JOIN lin li ON li.id = b.id_linea_produccion
           WHERE b.estado IN ${EN_PLANTA} AND b.id_estacion IS NOT NULL
             AND NOT (b.pista = 'CORTE' AND b.estado = 'TERMINADO')
           GROUP BY b.id_estacion, b.estado, li.id_op`,
        this.prisma.$queryRaw<
          { dia: string | null; grupo: number | null; ordenes: bigint }[]
        >`
          SELECT dia::text AS dia, grupo, COUNT(DISTINCT id_op) AS ordenes
            FROM (${this.flujoBase(linPlanta, desdeTs, hastaTs)}) x
           GROUP BY GROUPING SETS ((dia, grupo), (dia), (grupo), ())`,
        this.prisma.$queryRaw<
          { dia: string | null; grupo: number | null; ordenes: bigint }[]
        >`
          SELECT dia::text AS dia, grupo, COUNT(DISTINCT id_op) AS ordenes
            FROM (${this.cierreBase(linPlanta, desde, hasta, hoy)}) x
           GROUP BY GROUPING SETS ((dia, grupo), (dia))`,
        this.prisma.$queryRaw<{ total: bigint }[]>`
          WITH lin AS (${linPlanta})
          SELECT COUNT(*) AS total FROM (
            SELECT li.id_op, MIN(l.creado_en) AS primera
              FROM produccion.movimiento m
              JOIN produccion.lectura l ON l.id_lectura = m.id_lectura AND l.anulada_en IS NULL
              JOIN produccion.bulto b ON b.id_bulto = m.id_bulto
              JOIN lin li ON li.id = b.id_linea_produccion
             WHERE m.tipo = 'INGRESO'
             GROUP BY li.id_op
          ) x
          WHERE primera >= ${desdeTs} AND primera < ${hastaTs}`,
        this.prisma.$queryRaw<{ total: bigint }[]>`
          WITH lin AS (${this.lineas(f, a, [
            Prisma.sql`(op.fecha_exportacion AT TIME ZONE ${GT})::date BETWEEN ${desde}::date AND ${hasta}::date`,
          ])})
          SELECT COUNT(DISTINCT id_op) AS total FROM lin`,
        this.prisma.$queryRaw<{ hay: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM produccion.lectura l
             WHERE l.anulada_en IS NULL
               AND l.creado_en >= ${desdeTs} AND l.creado_en < ${hastaTs}
               ${f.consolidado ? Prisma.empty : Prisma.sql`AND l.id_empresa = ${a.idEmpresa}`}
          ) AS hay`,
      ]);

    // Estaciones agrupadas en su madre: una fila por grupo.
    const porId = new Map(estaciones.map((e) => [e.idEstacion, e]));
    const grupoDe = (id: number) => porId.get(id)?.idEstacionPadre ?? id;
    const grupos = estaciones.filter((e) => e.idEstacionPadre === null);

    const dias = diasDelRango(desde, hasta);
    const celdas = (
      filas: { dia: string | null; grupo: number | null; ordenes: bigint }[],
    ) => {
      const porGrupo = new Map<number, Map<string, number>>();
      const totalDia = new Map<string, number>();
      const totalGrupo = new Map<number, number>();
      let total = 0;
      for (const r of filas) {
        const v = n(r.ordenes);
        if (r.dia && r.grupo !== null) {
          const m = porGrupo.get(r.grupo) ?? new Map<string, number>();
          m.set(r.dia, v);
          porGrupo.set(r.grupo, m);
        } else if (r.dia) totalDia.set(r.dia, v);
        else if (r.grupo !== null) totalGrupo.set(r.grupo, v);
        else total = v;
      }
      return { porGrupo, totalDia, totalGrupo, total };
    };
    const fl = celdas(flujo);
    const ci = celdas(cierre);
    // Un día futuro no tiene datos: se manda vacío, no en 0.
    const valor = (m: Map<string, number> | undefined, dia: string) =>
      dia > hoy ? null : (m?.get(dia) ?? 0);

    // Lo que hay ahora, por estación madre.
    const ahoraGrupo = new Map<
      number,
      { ops: Set<number>; piezas: number; atrasadas: Set<number> }
    >();
    const planta = { ops: new Set<number>(), piezas: 0 };
    const transito = { ops: new Set<number>(), piezas: 0 };
    for (const r of ahoraFilas) {
      if (r.estado === 'TERMINADO') {
        transito.ops.add(r.id_op);
        transito.piezas += n(r.piezas);
        planta.ops.add(r.id_op);
        planta.piezas += n(r.piezas);
        continue;
      }
      planta.ops.add(r.id_op);
      planta.piezas += n(r.piezas);
      const g = grupoDe(r.id_estacion);
      const x = ahoraGrupo.get(g) ?? {
        ops: new Set<number>(),
        piezas: 0,
        atrasadas: new Set<number>(),
      };
      x.ops.add(r.id_op);
      x.piezas += n(r.piezas);
      const horas = (ahora.getTime() - new Date(r.desde).getTime()) / 3_600_000;
      if (horas > (limites.get(r.id_estacion) ?? 24)) x.atrasadas.add(r.id_op);
      ahoraGrupo.set(g, x);
    }

    const filasEstacion = grupos
      .map((g) => {
        const hijas = estaciones.filter(
          (e) => e.idEstacionPadre === g.idEstacion,
        );
        const f1 = fl.porGrupo.get(g.idEstacion);
        const c1 = ci.porGrupo.get(g.idEstacion);
        const ahoraG = ahoraGrupo.get(g.idEstacion);
        return {
          idEstacion: g.idEstacion,
          codigo: g.codigo,
          nombre: g.nombre,
          subestaciones: hijas.map((h) => h.nombre),
          fueraDeRuta: g.fueraDeRuta,
          flujo: dias.map((d) => valor(f1, d)),
          flujoTotal: fl.totalGrupo.get(g.idEstacion) ?? 0,
          cierre: dias.map((d) => valor(c1, d)),
          ahora: {
            ordenes: ahoraG?.ops.size ?? 0,
            piezas: ahoraG?.piezas ?? 0,
            atrasadas: ahoraG?.atrasadas.size ?? 0,
          },
        };
      })
      // Una estación fuera de ruta (devoluciones, retenidos) solo si tuvo algo.
      .filter(
        (e) =>
          !e.fueraDeRuta ||
          e.flujoTotal > 0 ||
          e.ahora.ordenes > 0 ||
          e.cierre.some((v) => (v ?? 0) > 0),
      );

    const hayLecturas = !!lecturas[0]?.hay;
    const kpis = {
      enPlantaOrdenes: planta.ops.size,
      enPlantaPiezas: planta.piezas,
      enTransitoOrdenes: transito.ops.size,
      ingresaronRango: n(ingresaron[0]?.total),
      exportadasRango: n(exportadas[0]?.total),
    };

    return {
      hoy,
      desde,
      hasta,
      dias,
      hayLecturas,
      frase: frasePlanta({
        hayLecturas,
        enPlanta: kpis.enPlantaOrdenes,
        ingresaron: kpis.ingresaronRango,
        exportadas: kpis.exportadasRango,
      }),
      kpis,
      estaciones: filasEstacion,
      totalFlujo: dias.map((d) => valor(fl.totalDia, d)),
      totalFlujoRango: fl.total,
      totalCierre: dias.map((d) => valor(ci.totalDia, d)),
    };
  }

  /** Las órdenes detrás de una celda de la matriz de planta. */
  async celda(
    f: FiltrosDashboard,
    a: Actor,
    p: { vista: 'flujo' | 'cierre'; dia: string; idEstacion: number },
  ) {
    this.validar(f, a, p.dia, p.dia, 1);
    const hoy = this.hoy();
    const linPlanta = this.lineas(f, a, [
      Prisma.sql`lp.id_linea_produccion IN (SELECT id_linea_produccion FROM produccion.bulto)`,
    ]);
    const base =
      p.vista === 'flujo'
        ? this.flujoBase(
            linPlanta,
            inicioDelDiaGT(p.dia),
            inicioDelDiaSiguienteGT(p.dia),
          )
        : this.cierreBase(linPlanta, p.dia, p.dia, hoy);
    const filas = await this.prisma.$queryRaw<
      {
        op: string;
        cliente: string;
        tipo: string;
        piezas: number;
        total: bigint;
      }[]
    >`
      SELECT op.codigo AS op, c.nombre AS cliente, MIN(t.codigo) AS tipo,
             (SELECT COALESCE(SUM(CASE WHEN ta.nombre = 'YARDAS' THEN 0 ELSE lt.cantidad END), 0)
                FROM costeo.linea_produccion lp2
                JOIN costeo.linea_produccion_talla lt ON lt.id_linea_produccion = lp2.id_linea_produccion
                JOIN recetas.tallas ta ON ta.id_talla = lt.id_talla
               WHERE lp2.id_orden_produccion = op.id_orden_produccion)::int AS piezas,
             COUNT(*) OVER () AS total
        FROM costeo.orden_produccion op
        JOIN recetas.clientes c ON c.id_cliente = op.id_cliente
        JOIN costeo.linea_produccion lpx ON lpx.id_orden_produccion = op.id_orden_produccion
        JOIN produccion.tipo_orden t ON t.id_tipo_orden = lpx.id_tipo_orden
       WHERE op.id_orden_produccion IN (
               SELECT DISTINCT id_op FROM (${base}) x
                WHERE dia = ${p.dia}::date AND grupo = ${p.idEstacion})
       GROUP BY op.id_orden_produccion, op.codigo, c.nombre
       ORDER BY op.codigo
       LIMIT ${MAX_CELDA}`;
    return {
      total: n(filas[0]?.total),
      truncado: n(filas[0]?.total) > MAX_CELDA,
      ordenes: filas.map((r) => ({
        op: r.op,
        cliente: r.cliente,
        tipo: r.tipo,
        piezas: n(r.piezas),
      })),
    };
  }

  // ───────────────────────────── Entregas ─────────────────────────────

  async entregas(f: FiltrosDashboard, a: Actor, desde: string, hasta: string) {
    this.validar(f, a, desde, hasta, MAX_DIAS_ENTREGAS);
    const hoy = this.hoy();
    const enRango = Prisma.sql`lp.fecha_cliente BETWEEN ${desde}::date AND ${hasta}::date`;
    const lin = this.lineas(f, a, [enRango]);
    const estacionActual = MesDashboardService.ESTACION_ACTUAL;

    const [
      porDia,
      tramos,
      totales,
      antes,
      dondeVencidas,
      criticas,
      estaciones,
    ] = await Promise.all([
      this.prisma.$queryRaw<
        { dia: string; estado: string; ordenes: bigint; piezas: bigint }[]
      >`
          WITH lin AS (${lin})
          SELECT fecha_cliente::text AS dia, estado,
                 COUNT(DISTINCT id_op) AS ordenes, SUM(piezas) AS piezas
            FROM (
              SELECT li.*,
                     CASE WHEN li.exportada_el IS NOT NULL
                          THEN CASE WHEN li.exportada_el <= li.fecha_cliente THEN 'A_TIEMPO' ELSE 'TARDE' END
                          WHEN li.fecha_cliente < ${hoy}::date THEN 'VENCIDA'
                          ELSE 'PENDIENTE' END AS estado
                FROM lin li
            ) x
           GROUP BY 1, 2`,
      this.prisma.$queryRaw<
        { tramo: Tramo; ordenes: bigint; piezas: bigint }[]
      >`
          WITH lin AS (${lin})
          SELECT CASE WHEN fecha_cliente < ${hoy}::date THEN 'VENCIDA'
                      WHEN fecha_cliente = ${hoy}::date THEN 'HOY'
                      WHEN fecha_cliente <= ${hoy}::date + 3 THEN 'UNO_A_TRES'
                      WHEN fecha_cliente <= ${hoy}::date + 7 THEN 'CUATRO_A_SIETE'
                      ELSE 'MAS_DE_SIETE' END AS tramo,
                 COUNT(DISTINCT id_op) AS ordenes, SUM(piezas) AS piezas
            FROM lin WHERE exportada_el IS NULL
           GROUP BY 1`,
      this.prisma.$queryRaw<
        { ordenes: bigint; pendientes: bigint; piezas: bigint }[]
      >`
          WITH lin AS (${lin})
          SELECT COUNT(DISTINCT id_op) AS ordenes,
                 COUNT(DISTINCT id_op) FILTER (WHERE exportada_el IS NULL) AS pendientes,
                 COALESCE(SUM(piezas), 0) AS piezas
            FROM lin`,
      this.prisma.$queryRaw<{ ordenes: bigint; piezas: bigint }[]>`
          WITH lin AS (${this.lineas(f, a, [
            Prisma.sql`lp.fecha_cliente < ${desde}::date AND lp.fecha_cliente >= DATE '2020-01-01'`,
            Prisma.sql`lp.fecha_exportacion IS NULL`,
          ])})
          SELECT COUNT(DISTINCT id_op) AS ordenes, COALESCE(SUM(piezas), 0) AS piezas FROM lin`,
      this.prisma.$queryRaw<
        {
          grupo: number | null;
          estado: string | null;
          ordenes: bigint;
          piezas: bigint;
        }[]
      >`
          WITH lin AS (${lin})
          SELECT st.grupo, st.estado,
                 COUNT(DISTINCT li.id_op) AS ordenes, SUM(li.piezas) AS piezas
            FROM lin li
            ${estacionActual}
           WHERE li.exportada_el IS NULL AND li.fecha_cliente < ${hoy}::date
           GROUP BY st.grupo, st.estado`,
      this.prisma.$queryRaw<
        {
          op: string;
          codigo_line: string;
          cliente: string;
          tipo: string;
          estilo: string | null;
          fecha_cliente: string;
          piezas: number;
          grupo: number | null;
          estado: string | null;
          total: bigint;
        }[]
      >`
          WITH lin AS (${lin})
          SELECT li.op, li.codigo_line, li.cliente, li.tipo, li.estilo,
                 li.fecha_cliente::text AS fecha_cliente, li.piezas,
                 st.grupo, st.estado, COUNT(*) OVER () AS total
            FROM lin li
            ${estacionActual}
           WHERE li.exportada_el IS NULL AND li.fecha_cliente <= ${hoy}::date + 3
           ORDER BY li.fecha_cliente, li.op, li.codigo_line
           LIMIT ${MAX_CRITICAS}`,
      this.prisma.estacion.findMany({
        where: { activa: true, idEstacionPadre: null },
        orderBy: [{ orden: 'asc' }, { idEstacion: 'asc' }],
        select: { idEstacion: true, nombre: true },
      }),
    ]);

    const nombreEstacion = new Map(
      estaciones.map((e) => [e.idEstacion, e.nombre]),
    );
    const dondeEsta = (grupo: number | null, estado: string | null): string =>
      grupo === null
        ? 'Sin iniciar'
        : estado === 'TERMINADO'
          ? `En tránsito (salió de ${nombreEstacion.get(grupo) ?? '—'})`
          : (nombreEstacion.get(grupo) ?? '—');

    const porTramo = new Map(tramos.map((t) => [t.tramo, t]));
    const tramosOut = TRAMOS.map((t) => ({
      tramo: t,
      ordenes: n(porTramo.get(t)?.ordenes),
      piezas: n(porTramo.get(t)?.piezas),
    }));

    // Por día de entrega: las cuatro situaciones posibles de lo que se debe entregar.
    const dias = diasDelRango(desde, hasta);
    const mapaDia = new Map<
      string,
      Record<string, { ordenes: number; piezas: number }>
    >();
    for (const r of porDia) {
      const m = mapaDia.get(r.dia) ?? {};
      m[r.estado] = { ordenes: n(r.ordenes), piezas: n(r.piezas) };
      mapaDia.set(r.dia, m);
    }
    const cero = { ordenes: 0, piezas: 0 };
    const porDiaOut = dias.map((dia) => {
      const m = mapaDia.get(dia) ?? {};
      return {
        dia,
        aTiempo: m.A_TIEMPO ?? cero,
        tarde: m.TARDE ?? cero,
        pendiente: m.PENDIENTE ?? cero,
        vencida: m.VENCIDA ?? cero,
      };
    });

    const vencidasEn = dondeVencidas
      .map((r) => ({
        donde: dondeEsta(r.grupo, r.estado),
        sinIniciar: r.grupo === null,
        orden: r.grupo === null ? -1 : (r.grupo ?? 0),
        ordenes: n(r.ordenes),
        piezas: n(r.piezas),
      }))
      .sort((x, y) => y.ordenes - x.ordenes);

    const t = totales[0];
    const ordenes = n(t?.ordenes);
    const exportadas = ordenes - n(t?.pendientes);
    return {
      hoy,
      desde,
      hasta,
      frase: fraseEntregas({
        ordenes,
        vencidas: tramosOut.find((x) => x.tramo === 'VENCIDA')!.ordenes,
        hoy: tramosOut.find((x) => x.tramo === 'HOY')!.ordenes,
        exportadas,
      }),
      totales: { ordenes, exportadas, piezas: n(t?.piezas) },
      tramos: tramosOut,
      antesDelRango: {
        ordenes: n(antes[0]?.ordenes),
        piezas: n(antes[0]?.piezas),
      },
      porDia: porDiaOut,
      vencidasEn,
      criticas: {
        total: n(criticas[0]?.total),
        truncado: n(criticas[0]?.total) > MAX_CRITICAS,
        filas: criticas.map((r) => ({
          op: r.op,
          item: r.codigo_line,
          cliente: r.cliente,
          tipo: r.tipo,
          estilo: r.estilo,
          fechaCliente: r.fecha_cliente,
          dias: Math.round(
            (Date.parse(r.fecha_cliente) - Date.parse(hoy)) / 86_400_000,
          ),
          piezas: n(r.piezas),
          donde: dondeEsta(r.grupo, r.estado),
        })),
      },
    };
  }

  // ───────────────────────────── Tipos ─────────────────────────────

  async tipos(f: FiltrosDashboard, a: Actor, desde: string, hasta: string) {
    this.validar(f, a, desde, hasta, MAX_DIAS_ENTREGAS);
    const hoy = this.hoy();
    const enRango = Prisma.sql`lp.fecha_cliente BETWEEN ${desde}::date AND ${hasta}::date`;
    const lin = this.lineas(f, a, [enRango]);
    const salieron = this.lineas(f, a, [
      Prisma.sql`(lp.fecha_exportacion AT TIME ZONE ${GT})::date BETWEEN ${desde}::date AND ${hasta}::date`,
    ]);

    const [porTipo, salidas, rush] = await Promise.all([
      this.prisma.$queryRaw<
        {
          tipo: string;
          nombre: string;
          ordenes: bigint;
          piezas: bigint;
          ordenes_pend: bigint;
          piezas_pend: bigint;
        }[]
      >`
        WITH lin AS (${lin})
        SELECT tipo, tipo_nombre AS nombre,
               COUNT(DISTINCT id_op) AS ordenes, COALESCE(SUM(piezas), 0) AS piezas,
               COUNT(DISTINCT id_op) FILTER (WHERE exportada_el IS NULL) AS ordenes_pend,
               COALESCE(SUM(piezas) FILTER (WHERE exportada_el IS NULL), 0) AS piezas_pend
          FROM lin
         GROUP BY tipo, tipo_nombre, tipo_orden
         ORDER BY tipo_orden, tipo`,
      this.prisma.$queryRaw<
        {
          ordenes: bigint;
          piezas: bigint;
          con_fecha: bigint;
          a_tiempo: bigint;
          lead_dias: string | null;
        }[]
      >`
        WITH lin AS (${salieron})
        SELECT COUNT(DISTINCT id_op) AS ordenes, COALESCE(SUM(piezas), 0) AS piezas,
               COUNT(*) FILTER (WHERE fecha_cliente IS NOT NULL) AS con_fecha,
               COUNT(*) FILTER (WHERE fecha_cliente IS NOT NULL AND exportada_el <= fecha_cliente) AS a_tiempo,
               ROUND(AVG(exportada_el - op_creada_el) FILTER (WHERE exportada_el >= op_creada_el), 1) AS lead_dias
          FROM lin`,
      this.prisma.$queryRaw<
        {
          op: string;
          codigo_line: string;
          cliente: string;
          estilo: string | null;
          fecha_cliente: string;
          piezas: number;
          grupo: number | null;
          estado: string | null;
        }[]
      >`
        WITH lin AS (${this.lineas(f, a, [
          enRango,
          Prisma.sql`t.codigo = 'RUSH'`,
          Prisma.sql`lp.fecha_exportacion IS NULL`,
        ])})
        SELECT li.op, li.codigo_line, li.cliente, li.estilo,
               li.fecha_cliente::text AS fecha_cliente, li.piezas, st.grupo, st.estado
          FROM lin li
          ${MesDashboardService.ESTACION_ACTUAL}
         ORDER BY li.fecha_cliente, li.op, li.codigo_line
         LIMIT ${MAX_RUSH}`,
    ]);
    const estaciones = await this.prisma.estacion.findMany({
      where: { activa: true, idEstacionPadre: null },
      select: { idEstacion: true, nombre: true },
    });
    const nombreEstacion = new Map(
      estaciones.map((e) => [e.idEstacion, e.nombre]),
    );

    const s = salidas[0];
    const conFecha = n(s?.con_fecha);
    const aTiempoPct = conFecha > 0 ? (n(s?.a_tiempo) / conFecha) * 100 : null;
    const ordenes = porTipo.reduce((x, r) => x + n(r.ordenes), 0);
    const aExportar = porTipo.reduce((x, r) => x + n(r.ordenes_pend), 0);
    const piezasAExportar = porTipo.reduce((x, r) => x + n(r.piezas_pend), 0);
    return {
      hoy,
      desde,
      hasta,
      frase: fraseTipos({
        ordenes,
        aExportar,
        exportadas: n(s?.ordenes),
        aTiempoPct,
      }),
      kpis: {
        aExportarOrdenes: aExportar,
        aExportarPiezas: piezasAExportar,
        exportadasOrdenes: n(s?.ordenes),
        exportadasPiezas: n(s?.piezas),
        aTiempoPct,
        leadTimeDias:
          s?.lead_dias === null || s?.lead_dias === undefined
            ? null
            : Number(s.lead_dias),
      },
      porTipo: porTipo.map((r) => ({
        tipo: r.tipo,
        nombre: r.nombre,
        ordenes: n(r.ordenes),
        piezas: n(r.piezas),
        pendientes: { ordenes: n(r.ordenes_pend), piezas: n(r.piezas_pend) },
        exportadas: {
          ordenes: n(r.ordenes) - n(r.ordenes_pend),
          piezas: n(r.piezas) - n(r.piezas_pend),
        },
      })),
      rush: rush.map((r) => ({
        op: r.op,
        item: r.codigo_line,
        cliente: r.cliente,
        estilo: r.estilo,
        fechaCliente: r.fecha_cliente,
        dias: Math.round(
          (Date.parse(r.fecha_cliente) - Date.parse(hoy)) / 86_400_000,
        ),
        piezas: n(r.piezas),
        donde:
          r.grupo === null
            ? 'Sin iniciar'
            : r.estado === 'TERMINADO'
              ? `En tránsito (salió de ${nombreEstacion.get(r.grupo) ?? '—'})`
              : (nombreEstacion.get(r.grupo) ?? '—'),
      })),
    };
  }

  /** El rango pedido o, si falta alguno de los dos extremos, la semana ISO actual. */
  rango(desde?: string, hasta?: string): { desde: string; hasta: string } {
    if (desde && hasta) return { desde, hasta };
    const s = rangoSemana(this.hoy());
    return { desde: s.desde, hasta: s.hasta };
  }
}
