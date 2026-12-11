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
  };
}

export interface LineaPlantaMes {
  idLineaPlanta: number;
  activa: boolean;
  /** Ids de los estilos que hace. */
  estilos: number[];
}

/**
 * Mientras ninguna línea tenga estilos, las líneas no están configuradas: no se
 * pregunta ni se asigna nada.
 */
export function lineasEnUso(lineas: LineaPlantaMes[]): boolean {
  return lineas.some((l) => l.activa && l.estilos.length > 0);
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
 * A qué línea va un bulto según el estilo de su producto: si solo una lo hace, a
 * esa; si lo hacen varias o ninguna, Supermercado elige.
 */
export function asignarLinea(
  idLineaActual: number | null,
  idEstilo: number | null,
  lineas: LineaPlantaMes[],
): Asignacion {
  if (!lineasEnUso(lineas)) return { tipo: 'MANTENER' };
  const activas = lineas.filter((l) => l.activa);
  if (activas.some((l) => l.idLineaPlanta === idLineaActual))
    return { tipo: 'MANTENER' };
  const delEstilo = activas.filter(
    (l) => idEstilo !== null && l.estilos.includes(idEstilo),
  );
  if (delEstilo.length === 1)
    return { tipo: 'AUTOMATICA', idLineaPlanta: delEstilo[0].idLineaPlanta };
  return {
    tipo: 'PREGUNTAR',
    opciones: (delEstilo.length > 0 ? delEstilo : activas).map(
      (l) => l.idLineaPlanta,
    ),
  };
}

/**
 * Con un tote o unipack activo, lo que ya está en la estación no se mueve: solo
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
  const madre = (id: number) => estaciones.get(id)?.idEstacionPadre ?? id;
  return madre(idDestino) !== madre(idEstacionCarga);
}
