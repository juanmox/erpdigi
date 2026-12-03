/**
 * Cálculo del informe de consumo de papel por montaje. Funciones PURAS sobre
 * datos ya leídos: así las reglas que se prestan a confusión (qué es "yardas al
 * montar", qué significa la diferencia con el cierre) se prueban sin base de datos
 * y no quedan mezcladas con las consultas ni con el formato del Excel.
 *
 * Los TRES conceptos salen del rollo montado —impresión, enguiamiento y papel en
 * blanco— más las reposiciones, que escriben su papel en `consumoYd`. Es la misma
 * suma que hace `consumoPorMontajeIds()` en el servicio de rollos (panel,
 * historial, merma): si esta cuenta divergiera, el informe diría otra cosa que
 * la pantalla para el mismo rollo.
 */

export interface MontajeBase {
  idMontajeRollo: number;
  idRolloPapel: number;
  montadoEn: Date;
  desmontadoEn: Date | null;
  /** Lo que se guardó al desmontar (congelado). null si el rollo no traía yardas. */
  yardasFinales: number | null;
  creadoPor: number;
  desmontadoPor: number | null;
}

export interface ConsumoLiviano {
  idMontajeRollo: number | null;
  origen: string;
  consumoYd: number;
  enguiamientoYd: number;
  enBlancoYd: number;
  anulado: boolean;
  idOrdenProduccion: number;
  fecha: Date;
}

export interface TotalesConsumo {
  /** Consumo de producción (la talla impresa), sin enguiamiento ni papel en blanco. */
  impresion: number;
  enguiamiento: number;
  enBlanco: number;
  reposicion: number;
  /** Suma de los cuatro: lo que sale del rollo. */
  total: number;
  registros: number;
  opsDistintas: number;
  /** Informativo: lo anulado NO suma en nada de arriba. */
  anuladoYd: number;
  anuladoRegistros: number;
  /** Cuánto del total cae dentro del rango de fechas pedido (= total si no hay rango). */
  enRango: number;
}

const CERO = (): TotalesConsumo => ({
  impresion: 0,
  enguiamiento: 0,
  enBlanco: 0,
  reposicion: 0,
  total: 0,
  registros: 0,
  opsDistintas: 0,
  anuladoYd: 0,
  anuladoRegistros: 0,
  enRango: 0,
});

/** Lo que un registro resta del rollo: los tres campos, igual que el panel. */
export const ydDelRegistro = (c: {
  consumoYd: number;
  enguiamientoYd: number;
  enBlancoYd: number;
}) => c.consumoYd + c.enguiamientoYd + c.enBlancoYd;

/**
 * Totales por montaje. `rango.hastaExclusivo` es el inicio del día SIGUIENTE al
 * pedido (misma convención que `rangoDeDiasGT`), no el último instante.
 */
export function totalesPorMontaje(
  consumos: ConsumoLiviano[],
  rango?: { desde?: Date; hastaExclusivo?: Date },
): Map<number, TotalesConsumo> {
  const res = new Map<number, TotalesConsumo>();
  const ops = new Map<number, Set<number>>();

  for (const c of consumos) {
    if (c.idMontajeRollo == null) continue;
    let t = res.get(c.idMontajeRollo);
    if (!t) {
      t = CERO();
      res.set(c.idMontajeRollo, t);
    }
    const yd = ydDelRegistro(c);
    if (c.anulado) {
      t.anuladoYd += yd;
      t.anuladoRegistros += 1;
      continue;
    }
    if (c.origen === 'REPOSICION') t.reposicion += c.consumoYd;
    else t.impresion += c.consumoYd;
    t.enguiamiento += c.enguiamientoYd;
    t.enBlanco += c.enBlancoYd;
    t.total += yd;
    t.registros += 1;

    const dentro =
      (!rango?.desde || c.fecha >= rango.desde) &&
      (!rango?.hastaExclusivo || c.fecha < rango.hastaExclusivo);
    if (dentro) t.enRango += yd;

    let set = ops.get(c.idMontajeRollo);
    if (!set) ops.set(c.idMontajeRollo, (set = new Set()));
    set.add(c.idOrdenProduccion);
  }
  for (const [id, set] of ops) res.get(id)!.opsDistintas = set.size;
  return res;
}

export interface CalculoMontaje {
  /** Lo que le quedaba al rollo cuando se montó. null si el rollo no declara yardas. */
  ydAlMontar: number | null;
  /** `ydAlMontar − consumo registrado hoy`: al desmontar, o el restante de hoy si sigue montado. */
  ydAlDesmontarCalculadas: number | null;
  /** Lo que quedó guardado al desmontar. */
  ydFinalesGuardadas: number | null;
  /** `ydAlMontar − ydFinalesGuardadas`: lo gastado según el CIERRE (montado − desmontado). */
  gastadasSegunCierre: number | null;
  /**
   * `gastadasSegunCierre − consumo registrado hoy`. Es CERO al cerrar (las yardas
   * finales se derivan del propio consumo); cambia cuando después del cierre se
   * anula o se agrega consumo contra ese montaje. Positivo = hoy hay menos
   * consumo registrado que cuando se cerró (se anuló algo); negativo = hay más.
   */
  diferenciaCierreVsConsumo: number | null;
  /** `consumo registrado / yardas iniciales del rollo`, en fracción (0.25 = 25 %). */
  fraccionDelRollo: number | null;
}

/**
 * `todosLosMontajesDelRollo` son TODOS los montajes de ese rollo, no solo los que
 * pasaron el filtro: lo que le quedaba al rollo al montarse depende de todo lo
 * que se consumió ANTES, en cualquier impresora y por cualquiera.
 *
 * ⚠️ "Antes" es cronológico por `montadoEn`. `detalleMontaje()` del servicio
 * resta el consumo de TODOS los demás montajes, incluidos los posteriores — para
 * un rollo montado varias veces eso subestima lo que había al montar los
 * primeros. Acá se hace como corresponde.
 */
export function calcularMontaje(
  m: MontajeBase,
  todosLosMontajesDelRollo: MontajeBase[],
  totales: Map<number, TotalesConsumo>,
  yardasInicialesRollo: number | null,
): CalculoMontaje {
  const propio = totales.get(m.idMontajeRollo)?.total ?? 0;

  let ydAlMontar: number | null = null;
  if (yardasInicialesRollo != null) {
    let antes = 0;
    for (const o of montajesAnteriores(m, todosLosMontajesDelRollo))
      antes += totales.get(o.idMontajeRollo)?.total ?? 0;
    ydAlMontar = yardasInicialesRollo - antes;
  }

  const ydAlDesmontarCalculadas =
    ydAlMontar != null ? ydAlMontar - propio : null;
  const ydFinalesGuardadas = m.yardasFinales;
  const gastadasSegunCierre =
    ydAlMontar != null && ydFinalesGuardadas != null
      ? ydAlMontar - ydFinalesGuardadas
      : null;

  return {
    ydAlMontar,
    ydAlDesmontarCalculadas,
    ydFinalesGuardadas,
    gastadasSegunCierre,
    diferenciaCierreVsConsumo:
      gastadasSegunCierre != null ? gastadasSegunCierre - propio : null,
    fraccionDelRollo:
      yardasInicialesRollo != null && yardasInicialesRollo > 0
        ? propio / yardasInicialesRollo
        : null,
  };
}

/** Montajes del mismo rollo que empezaron antes que `m` (empate de instante: por id, que sigue el orden de creación). */
function montajesAnteriores(
  m: MontajeBase,
  todos: MontajeBase[],
): MontajeBase[] {
  const mt = m.montadoEn.getTime();
  return todos.filter((o) => {
    if (o.idMontajeRollo === m.idMontajeRollo) return false;
    const t = o.montadoEn.getTime();
    return t < mt || (t === mt && o.idMontajeRollo < m.idMontajeRollo);
  });
}

/**
 * Las yardas finales guardadas no coinciden con el consumo registrado hoy. Hay
 * DOS causas posibles y el texto las dice las dos, porque desde afuera no se
 * distinguen: (a) se anuló o se agregó consumo contra el montaje después de
 * cerrarlo, o (b) el montaje es anterior al 06/10/2026, cuando las yardas
 * finales todavía se digitaban a mano (desde esa fecha las calcula el sistema).
 */
export const ALERTA_CIERRE_DISTINTO =
  'Las yardas finales guardadas no coinciden con el consumo registrado: se cambió consumo después del cierre, o se digitaron a mano (antes del 06/10/2026)';

/** Umbral por debajo del cual dos cantidades de yardas se consideran iguales. */
export const TOLERANCIA_YD = 0.005;

/** Un montaje abierto más de esto es una señal para revisar (igual que el servicio de rollos). */
export const DIAS_MONTAJE_ABIERTO_ALERTA = 15;

/**
 * Observaciones automáticas de un montaje, para que el Excel se pueda filtrar por
 * "lo que hay que mirar" sin tener que comparar columnas a ojo.
 */
export function alertasDeMontaje(
  m: MontajeBase,
  c: CalculoMontaje,
  ahora: Date,
): string[] {
  const a: string[] = [];
  if (!m.desmontadoEn) {
    const dias = (ahora.getTime() - m.montadoEn.getTime()) / 86_400_000;
    if (dias > DIAS_MONTAJE_ABIERTO_ALERTA)
      a.push(`Montaje abierto hace ${Math.floor(dias)} días`);
  }
  if (
    c.diferenciaCierreVsConsumo != null &&
    Math.abs(c.diferenciaCierreVsConsumo) > TOLERANCIA_YD
  )
    a.push(ALERTA_CIERRE_DISTINTO);
  if (
    c.ydAlDesmontarCalculadas != null &&
    c.ydAlDesmontarCalculadas < -TOLERANCIA_YD
  )
    a.push('Restante negativo: se registró más papel del que traía el rollo');
  if (c.ydAlMontar == null) a.push('El rollo no declara yardas iniciales');
  return a;
}
