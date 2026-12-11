/**
 * Si un bulto puede entrar o salir de una estación, y con qué aviso (docs/05 §6).
 * Una sola implementación para lo que la pantalla muestra al leer y para lo que
 * el servidor exige al registrar.
 */

export interface EstacionMes {
  idEstacion: number;
  nombre: string;
  idEstacionPadre: number | null;
  /** Hold, Devoluciones, Tránsito: se usan desde cualquier punto. */
  fueraDeRuta: boolean;
  /** Despachado. */
  marcaExportacion: boolean;
}

export interface RutaMes {
  numero: number;
  /** Ids de estación en el orden de la ruta. */
  pasos: number[];
}

export type EstadoBulto =
  | 'POR_INICIAR'
  | 'EN_PROCESO'
  | 'TERMINADO'
  | 'EXPORTADO'
  | 'UNIDO'
  | 'ANULADO';

/** Estados de un bulto que ya no cuenta: se unió a otro o se anuló. */
export const ESTADOS_BULTO_MUERTOS: EstadoBulto[] = ['UNIDO', 'ANULADO'];

export interface BultoMes {
  estado: EstadoBulto;
  idEstacion: number | null;
  idEstacionRuta: number | null;
}

/**
 * - `OK`: adelante.
 * - `AVISO`: se puede, confirmando (salto, retroceso, ya despachado).
 * - `FUERA_RUTA`: la ruta del ítem no pasa por la estación. Al leer una OP no
 *   se mueve; leyendo el bulto mismo se puede, confirmando.
 * - `BLOQUEADO`: no se puede.
 */
export type Nivel = 'OK' | 'AVISO' | 'FUERA_RUTA' | 'BLOQUEADO';

export interface Evaluacion {
  nivel: Nivel;
  mensaje: string | null;
  /** Esta estación es justo lo que le toca. */
  listo: boolean;
  /** Vuelve atrás: nunca se propone solo. */
  retroceso: boolean;
  /** El último paso de ruta que le quedaría al bulto después de moverlo. */
  idEstacionRuta: number | null;
}

/**
 * Qué avisos detienen el escaneo para preguntar: volver atrás (incluye lo ya
 * despachado) y salirse de la ruta. Saltarse estaciones se registra sin preguntar
 * y queda marcado como fuera de secuencia: preguntar en cada lectura quitaba
 * tiempo en planta.
 */
export function pideConfirmacion(e: Evaluacion): boolean {
  return e.nivel === 'FUERA_RUTA' || (e.nivel === 'AVISO' && e.retroceso);
}

export interface ContextoSecuencia {
  estaciones: ReadonlyMap<number, EstacionMes>;
  /** Estaciones que aparecen en alguna ruta. */
  enRutas: ReadonlySet<number>;
}

/** Montaje, Diseño o Hold no participan de las rutas: no se validan. */
function participa(e: EstacionMes, ctx: ContextoSecuencia): boolean {
  if (e.fueraDeRuta) return false;
  return (
    ctx.enRutas.has(e.idEstacion) ||
    (e.idEstacionPadre !== null && ctx.enRutas.has(e.idEstacionPadre))
  );
}

/** El paso de la ruta que corresponde a la estación: ella misma o su padre. */
export function pasoDeRuta(e: EstacionMes, ruta: RutaMes): number | null {
  if (ruta.pasos.includes(e.idEstacion)) return e.idEstacion;
  if (e.idEstacionPadre !== null && ruta.pasos.includes(e.idEstacionPadre))
    return e.idEstacionPadre;
  return null;
}

/**
 * La estación que le toca después del último paso de su ruta; si todavía no pasó
 * por ninguno (salió de Diseño, por ejemplo), el primero. null: sin ruta o sin más pasos.
 */
export function siguientePaso(
  idEstacionRuta: number | null,
  ruta: RutaMes | null,
): number | null {
  if (!ruta) return null;
  if (idEstacionRuta === null) return ruta.pasos[0] ?? null;
  const i = ruta.pasos.indexOf(idEstacionRuta);
  return i === -1 ? null : (ruta.pasos[i + 1] ?? null);
}

const nombreDe = (id: number, ctx: ContextoSecuencia) =>
  ctx.estaciones.get(id)?.nombre ?? `estación ${id}`;

export function evaluarIngreso(
  bulto: BultoMes,
  estacion: EstacionMes,
  ruta: RutaMes | null,
  ctx: ContextoSecuencia,
): Evaluacion {
  const sinCambio = bulto.idEstacionRuta;
  const bloqueado = (mensaje: string): Evaluacion => ({
    nivel: 'BLOQUEADO',
    mensaje,
    listo: false,
    retroceso: false,
    idEstacionRuta: sinCambio,
  });
  if (ESTADOS_BULTO_MUERTOS.includes(bulto.estado))
    return bloqueado('Este bulto ya no existe: se unió a otro o se anuló');
  if (bulto.estado === 'EN_PROCESO' && bulto.idEstacion === estacion.idEstacion)
    return bloqueado(`Ya está en ${estacion.nombre}`);
  if (bulto.estado === 'EXPORTADO' && estacion.marcaExportacion)
    return bloqueado('Ya está despachado');

  const base = evaluarRuta(bulto, estacion, ruta, ctx);
  if (bulto.estado !== 'EXPORTADO') return base;
  return {
    ...base,
    nivel: base.nivel === 'FUERA_RUTA' ? 'FUERA_RUTA' : 'AVISO',
    mensaje: 'Ya fue despachado: volvería a producción',
    listo: false,
    retroceso: true,
  };
}

function evaluarRuta(
  bulto: BultoMes,
  estacion: EstacionMes,
  ruta: RutaMes | null,
  ctx: ContextoSecuencia,
): Evaluacion {
  const ok = (idEstacionRuta: number | null, listo = false): Evaluacion => ({
    nivel: 'OK',
    mensaje: null,
    listo,
    retroceso: false,
    idEstacionRuta,
  });
  if (!ruta || !participa(estacion, ctx)) return ok(bulto.idEstacionRuta);

  const paso = pasoDeRuta(estacion, ruta);
  if (paso === null)
    return {
      nivel: 'FUERA_RUTA',
      mensaje: `La ruta ${ruta.numero} no pasa por ${estacion.nombre}`,
      listo: false,
      retroceso: false,
      idEstacionRuta: bulto.idEstacionRuta,
    };

  const i = ruta.pasos.indexOf(paso);
  const p =
    bulto.idEstacionRuta === null
      ? -1
      : ruta.pasos.indexOf(bulto.idEstacionRuta);
  // Sin historia en la ruta no hay secuencia que exigir: lo anterior al MES no
  // se sabe dónde iba (la carga inicial y el ingreso automático de Impresión
  // llegan después).
  if (p === -1) return ok(paso, i === 0 && bulto.idEstacionRuta === null);
  if (i === p + 1) return ok(paso, true);
  if (i === p) {
    const actual =
      bulto.idEstacion === null ? null : ctx.estaciones.get(bulto.idEstacion);
    // Vuelve de Hold, Devoluciones, etc. al paso donde iba.
    if (actual && !participa(actual, ctx)) return ok(paso, true);
    if (
      bulto.estado === 'TERMINADO' &&
      bulto.idEstacion === estacion.idEstacion
    )
      return {
        nivel: 'AVISO',
        mensaje: `Ya había salido de ${estacion.nombre}`,
        listo: false,
        retroceso: true,
        idEstacionRuta: paso,
      };
    // Otra subestación del mismo paso.
    return ok(paso, true);
  }
  if (i > p + 1) {
    const saltadas = ruta.pasos.slice(p + 1, i).map((id) => nombreDe(id, ctx));
    return {
      nivel: 'AVISO',
      mensaje: `Se salta ${saltadas.join(', ')}`,
      listo: false,
      retroceso: false,
      idEstacionRuta: paso,
    };
  }
  return {
    nivel: 'AVISO',
    mensaje: `Retrocede: ya pasó por ${nombreDe(ruta.pasos[p], ctx)}`,
    listo: false,
    retroceso: true,
    idEstacionRuta: paso,
  };
}

export function evaluarSalida(
  bulto: BultoMes,
  estacion: EstacionMes,
): Evaluacion {
  const resultado = (nivel: Nivel, mensaje: string | null): Evaluacion => ({
    nivel,
    mensaje,
    listo: nivel === 'OK',
    retroceso: false,
    idEstacionRuta: bulto.idEstacionRuta,
  });
  if (estacion.marcaExportacion)
    return resultado('BLOQUEADO', `${estacion.nombre} no registra salida`);
  if (bulto.estado !== 'EN_PROCESO' || bulto.idEstacion !== estacion.idEstacion)
    return resultado('BLOQUEADO', `No está en ${estacion.nombre}`);
  return resultado('OK', null);
}

/**
 * Qué bultos de un ítem se proponen ya marcados al leer la OP: primero los que
 * tienen justo esta estación como siguiente paso (si 10 salieron de Corte y 5
 * siguen sin imprimir, en Transferencia llegan los 10); si no hay, los demás que
 * pueden entrar sin aviso; y si tampoco, los que se saltan pasos. Retrocesos,
 * fuera de ruta y bloqueados no se proponen nunca.
 */
export function preseleccionar(evaluaciones: Evaluacion[]): boolean[] {
  const candidata = (e: Evaluacion) =>
    (e.nivel === 'OK' || e.nivel === 'AVISO') && !e.retroceso;
  const listas = (e: Evaluacion) => candidata(e) && e.nivel === 'OK' && e.listo;
  const sinAviso = (e: Evaluacion) => candidata(e) && e.nivel === 'OK';
  const criterio =
    [listas, sinAviso, candidata].find((c) => evaluaciones.some(c)) ??
    candidata;
  return evaluaciones.map(criterio);
}
