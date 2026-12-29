import type { Evaluacion } from './mes-secuencia';

/**
 * Líneas de producción, totes y unipacks: en qué estaciones aplican y qué pasa
 * al mover un bulto. Reglas puras, sin base de datos.
 */

export interface BanderasEstacion {
  usaLinea: boolean;
  asignaLinea: boolean;
  usaTote: boolean;
  usaUnipack: boolean;
  usaRollo: boolean;
}

interface EstacionConBanderas extends BanderasEstacion {
  idEstacion: number;
  idEstacionPadre: number | null;
}

/** Una subestación hereda lo de su estación madre. */
export function banderasDe(
  idEstacion: number,
  estaciones: ReadonlyMap<number, EstacionConBanderas>,
): BanderasEstacion {
  const e = estaciones.get(idEstacion);
  const madre =
    e?.idEstacionPadre == null ? undefined : estaciones.get(e.idEstacionPadre);
  return {
    usaLinea: !!(e?.usaLinea || madre?.usaLinea),
    asignaLinea: !!(e?.asignaLinea || madre?.asignaLinea),
    usaTote: !!(e?.usaTote || madre?.usaTote),
    usaUnipack: !!(e?.usaUnipack || madre?.usaUnipack),
    usaRollo: !!(e?.usaRollo || madre?.usaRollo),
  };
}

/** Un estilo que hace la línea; `deporte` null = de cualquier deporte. */
export interface ReglaLinea {
  idEstilo: number;
  deporte: string | null;
}

export interface LineaPlantaMes {
  idLineaPlanta: number;
  activa: boolean;
  reglas: ReglaLinea[];
}

/** Lo del producto que decide a qué línea va. */
export interface ProductoMes {
  idEstilo: number | null;
  deporte: string | null;
}

const normal = (s: string | null) => s?.trim().toLowerCase() ?? '';

/**
 * Las líneas que hacen el producto. Manda lo más específico: si alguna declara su
 * estilo Y su deporte, solo esas; si no, las que hacen el estilo de cualquier
 * deporte.
 */
export function lineasDelProducto<L extends LineaPlantaMes>(
  producto: ProductoMes,
  lineas: L[],
): L[] {
  const con = (cumple: (r: ReglaLinea) => boolean) =>
    lineas.filter(
      (l) =>
        l.activa &&
        l.reglas.some((r) => r.idEstilo === producto.idEstilo && cumple(r)),
    );
  const deporte = normal(producto.deporte);
  const exactas = con(
    (r) => r.deporte !== null && normal(r.deporte) === deporte,
  );
  return exactas.length > 0 ? exactas : con((r) => r.deporte === null);
}

/** Cómo se lee lo que hace una línea: "JERSEY: Football, Soccer" o "SHORT". */
export function etiquetasDeReglas(
  reglas: { estilo: string; deporte: string | null }[],
): string[] {
  const porEstilo = new Map<string, (string | null)[]>();
  for (const r of reglas)
    porEstilo.set(r.estilo, [...(porEstilo.get(r.estilo) ?? []), r.deporte]);
  return [...porEstilo.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([estilo, deportes]) =>
      deportes.includes(null)
        ? estilo
        : `${estilo}: ${(deportes as string[]).sort((a, b) => a.localeCompare(b, 'es')).join(', ')}`,
    );
}

/**
 * Mientras ninguna línea tenga estilos, las líneas no están configuradas: no se
 * pregunta ni se asigna nada.
 */
export function lineasEnUso(lineas: LineaPlantaMes[]): boolean {
  return lineas.some((l) => l.activa && l.reglas.length > 0);
}

/** Registrar esto aquí, ¿es el momento de poner la línea? */
export function momentoDeAsignar(
  accion: 'INGRESO' | 'SALIDA',
  banderas: BanderasEstacion,
): boolean {
  return accion === 'SALIDA' ? banderas.asignaLinea : banderas.usaLinea;
}

export type Asignacion =
  | { tipo: 'MANTENER' }
  | { tipo: 'AUTOMATICA'; idLineaPlanta: number }
  | { tipo: 'PREGUNTAR'; opciones: number[] };

/**
 * A qué línea va un bulto según el estilo y el deporte de su producto: si solo
 * una lo hace, a esa; si lo hacen varias o ninguna, Supermercado elige.
 */
export function asignarLinea(
  idLineaActual: number | null,
  producto: ProductoMes,
  lineas: LineaPlantaMes[],
): Asignacion {
  if (!lineasEnUso(lineas)) return { tipo: 'MANTENER' };
  const activas = lineas.filter((l) => l.activa);
  if (activas.some((l) => l.idLineaPlanta === idLineaActual))
    return { tipo: 'MANTENER' };
  const suyas = lineasDelProducto(producto, activas);
  if (suyas.length === 1)
    return { tipo: 'AUTOMATICA', idLineaPlanta: suyas[0].idLineaPlanta };
  return {
    tipo: 'PREGUNTAR',
    opciones: (suyas.length > 0 ? suyas : activas).map((l) => l.idLineaPlanta),
  };
}

/**
 * Con un tote, unipack o rollo activo, lo que ya está en la estación no se mueve: solo
 * se carga en él. null: no es ese caso y manda la secuencia de siempre.
 */
export function evaluarCarga(
  accion: 'INGRESO' | 'SALIDA',
  bulto: {
    estado: string;
    idEstacion: number | null;
    idEstacionRuta: number | null;
    idContenedor: number | null;
  },
  idEstacion: number,
  contenedor: { idContenedor: number; nombre: string },
): Evaluacion | null {
  const estado = accion === 'SALIDA' ? 'TERMINADO' : 'EN_PROCESO';
  if (bulto.idEstacion !== idEstacion || bulto.estado !== estado) return null;
  const dentro = bulto.idContenedor === contenedor.idContenedor;
  return {
    nivel: dentro ? 'BLOQUEADO' : 'OK',
    mensaje: dentro ? `Ya está en ${contenedor.nombre}` : null,
    listo: !dentro,
    retroceso: false,
    idEstacionRuta: bulto.idEstacionRuta,
  };
}

/**
 * ¿El bulto se baja del contenedor al ingresar a una estación? De un tote, al
 * entrar a una estación que no trabaja con totes; de un unipack, al entrar a
 * cualquier estación distinta de donde se cargó (una subestación cuenta como su
 * madre).
 */
export function bajaDelContenedor(
  tipo: string,
  idDestino: number,
  idEstacionCarga: number,
  estaciones: ReadonlyMap<number, EstacionConBanderas>,
): boolean {
  if (tipo === 'TOTE') return !banderasDe(idDestino, estaciones).usaTote;
  if (tipo === 'ROLLO') return !banderasDe(idDestino, estaciones).usaRollo;
  const madre = (id: number) => estaciones.get(id)?.idEstacionPadre ?? id;
  return madre(idDestino) !== madre(idEstacionCarga);
}
