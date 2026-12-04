import { Prisma } from '@prisma/client';
import { separarCantidad } from '../../common/cantidad-linea';
import {
  ContextoSecuencia,
  EstacionMes,
  ESTADOS_BULTO_MUERTOS,
  EstadoBulto,
  RutaMes,
} from '../../common/mes-secuencia';

/** Lo que el MES necesita saber de un ítem. */
export const INCLUDE_LINEA = {
  producto: { select: { codigo: true, descripcion: true, deporte: true } },
  tallas: {
    select: {
      cantidad: true,
      talla: { select: { nombre: true, orden: true } },
    },
  },
  ruta: {
    select: {
      numero: true,
      nombre: true,
      estaciones: {
        select: { idEstacion: true },
        orderBy: { secuencia: 'asc' as const },
      },
    },
  },
  tipoOrden: { select: { codigo: true, nombre: true } },
  bultos: { orderBy: { idBulto: 'asc' as const } },
} satisfies Prisma.LineaProduccionInclude;

export type LineaMes = Prisma.LineaProduccionGetPayload<{
  include: typeof INCLUDE_LINEA;
}>;
export type BultoFila = LineaMes['bultos'][number];

export interface CatalogoSecuencia extends ContextoSecuencia {
  estaciones: Map<number, EstacionMes & { codigo: string }>;
}

export async function cargarSecuencia(
  db: Prisma.TransactionClient,
): Promise<CatalogoSecuencia> {
  const estaciones = await db.estacion.findMany();
  const enRutas = await db.rutaEstacion.findMany({
    where: { ruta: { activa: true } },
    select: { idEstacion: true },
    distinct: ['idEstacion'],
  });
  return {
    estaciones: new Map(estaciones.map((e) => [e.idEstacion, e])),
    enRutas: new Set(enRutas.map((e) => e.idEstacion)),
  };
}

export function rutaDeLinea(linea: LineaMes): RutaMes | null {
  if (!linea.ruta) return null;
  return {
    numero: linea.ruta.numero,
    pasos: linea.ruta.estaciones.map((e) => e.idEstacion),
  };
}

export function tallasDeLinea(linea: Pick<LineaMes, 'tallas'>) {
  return [...linea.tallas]
    .sort((a, b) => a.talla.orden - b.talla.orden)
    .map((t) => ({ talla: t.talla.nombre, cantidad: t.cantidad }));
}

/** La cantidad que sigue el MES: prendas, o yardas en un servicio de sublimación. */
export function cantidadDeLinea(linea: Pick<LineaMes, 'tallas'>): {
  cantidad: number;
  unidad: 'pz' | 'yd';
} {
  const { piezas, yardas } = separarCantidad(tallasDeLinea(linea));
  return {
    cantidad: piezas + yardas,
    unidad: yardas > 0 && piezas === 0 ? 'yd' : 'pz',
  };
}

export function bultosVivos(bultos: BultoFila[]): BultoFila[] {
  return bultos.filter(
    (b) => !ESTADOS_BULTO_MUERTOS.includes(b.estado as EstadoBulto),
  );
}

export interface BultoVista {
  /** null: el ítem todavía no tiene un bulto "por iniciar" en la base. */
  idBulto: number | null;
  cantidad: number;
  estado: EstadoBulto;
  idEstacion: number | null;
  idEstacionRuta: number | null;
  desde: Date | null;
  idBultoOrigen: number | null;
}

/**
 * Los bultos de un ítem como se muestran. Leer no escribe: lo que falta para
 * llegar a la cantidad del ítem (un ítem nunca leído, o al que se le subió la
 * cantidad) aparece "por iniciar" y recién se crea al moverlo. Si en cambio
 * SOBRA (se le bajó la cantidad), se informa como descuadre.
 */
export function vistaBultos(linea: LineaMes): {
  bultos: BultoVista[];
  descuadre: number;
} {
  const { cantidad } = cantidadDeLinea(linea);
  const vivos = bultosVivos(linea.bultos);
  const bultos: BultoVista[] = vivos.map((b) => ({
    idBulto: b.idBulto,
    cantidad: b.cantidad,
    estado: b.estado as EstadoBulto,
    idEstacion: b.idEstacion,
    idEstacionRuta: b.idEstacionRuta,
    desde: b.desde,
    idBultoOrigen: b.idBultoOrigen,
  }));
  const diferencia = cantidad - vivos.reduce((s, b) => s + b.cantidad, 0);
  if (diferencia > 0) {
    const porIniciar = bultos.find((b) => b.estado === 'POR_INICIAR');
    if (porIniciar) porIniciar.cantidad += diferencia;
    else
      bultos.push({
        idBulto: null,
        cantidad: diferencia,
        estado: 'POR_INICIAR',
        idEstacion: null,
        idEstacionRuta: null,
        desde: null,
        idBultoOrigen: null,
      });
  }
  return { bultos, descuadre: Math.max(0, -diferencia) };
}
