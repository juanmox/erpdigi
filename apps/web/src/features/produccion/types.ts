export type Accion = 'INGRESO' | 'SALIDA'
export type Origen = 'LECTOR' | 'TECLEO' | 'CAMARA' | 'PANTALLA'
export type Nivel = 'OK' | 'AVISO' | 'FUERA_RUTA' | 'BLOQUEADO'
export type EstadoBulto = 'POR_INICIAR' | 'EN_PROCESO' | 'TERMINADO' | 'EXPORTADO' | 'UNIDO' | 'ANULADO'

export interface Estacion {
  idEstacion: number
  codigo: string
  nombre: string
  idEstacionPadre: number | null
  orden: number
  fueraDeRuta: boolean
  requiereMotivo: boolean
  pideSalida: boolean
  usaTote: boolean
  activa: boolean
  marcaExportacion: boolean
}

export interface RutaMes {
  idRuta: number
  numero: number
  nombre: string
  pasos: number[]
}

export interface Planta {
  idArea: number
  codigo: string
  nombre: string
}

export interface CatalogosMes {
  estaciones: Estacion[]
  rutas: RutaMes[]
  areas: Planta[]
}

export interface OrdenResumenMes {
  codigo: string
  ordenCompra: string | null
  cliente: string | null
}

export interface BultoMes {
  /** null: lo "por iniciar" que todavía no se creó. */
  idBulto: number | null
  codigo: string | null
  cantidad: number
  estado: EstadoBulto
  idEstacion: number | null
  estacion: string | null
  idEstacionRuta: number | null
  desde: string | null
  codigoOrigen: string | null
}

export interface BultoParaMover extends BultoMes {
  nivel: Nivel
  mensaje: string | null
  preseleccionado: boolean
}

export interface ItemMes {
  idLinea: number
  codigoLine: string
  producto: string
  descripcion: string
  tallas: { talla: string; cantidad: number }[]
  cantidad: number
  unidad: 'pz' | 'yd'
  ruta: { numero: number; nombre: string; pasos: number[] } | null
  tipoOrden: { codigo: string; nombre: string }
  fechaCliente: string | null
  fechaExportacion: string | null
}

export interface ItemParaMover extends ItemMes {
  descuadre: number
  bultos: BultoParaMover[]
}

export type LecturaCodigo =
  | { tipo: 'ESTACION'; estacion: Estacion }
  | { tipo: 'OP' | 'BULTO'; orden: OrdenResumenMes; items: ItemParaMover[] }

/** Qué bultos se marcaron y cuánto de cada uno (el texto del campo). */
export type Seleccion = Record<string, { marcado: boolean; cantidad: string }>

export interface MovimientoPayload {
  idLinea: number
  idBulto: number | null
  cantidad: number
}

export interface RegistrarPayload {
  idLectura: string
  accion: Accion
  idEstacion: number
  idArea: number | null
  codigoLeido?: string
  origen: Origen
  fechaEquipo: string
  motivo?: string
  confirmar?: boolean
  movimientos: MovimientoPayload[]
}

export interface Etiqueta {
  codigo: string
  cantidad: number
  unidad: 'pz' | 'yd'
  codigoOrigen: string | null
  op: string
  cliente: string | null
  codigoLine: string
  producto: string
  descripcion: string
  ruta: number | null
  tipoOrden: string
  fechaCliente: string | null
  estacion: string | null
}

export interface ResumenLectura {
  idLectura: string
  tipo: string
  estacion: string | null
  anulada: boolean
  avisos: string[]
  movimientos: {
    idBulto: number
    codigo: string
    codigoLine: string
    tipo: string
    cantidad: number
    unidad: 'pz' | 'yd'
    fueraSecuencia: boolean
    nota: string | null
  }[]
  etiquetas: Etiqueta[]
}

export interface ItemSeguimiento extends ItemMes {
  descuadre: number
  bultos: BultoMes[]
  impresion: { fecha: string; usuario: string | null; impresora: string } | null
}

export interface LecturaHistorial {
  idLectura: string
  tipo: string
  estacion: string | null
  planta: string | null
  usuario: string | null
  creadoEn: string
  fechaEquipo: string | null
  origen: string
  motivo: string | null
  anulada: { fecha: string; usuario: string | null; motivo: string | null } | null
  puedeAnular: boolean
  movimientos: {
    codigo: string
    codigoLine: string
    tipo: string
    cantidad: number
    queda: number
    fueraSecuencia: boolean
    nota: string | null
  }[]
}

export interface Seguimiento {
  orden: OrdenResumenMes & {
    fechaRecibido: string | null
    fechaCompromiso: string | null
    fechaExportacion: string | null
    creadoEn: string
  }
  items: ItemSeguimiento[]
  lecturas: LecturaHistorial[]
  reposiciones: { codigoRepo: string; fecha: string; estado: string; items: string[]; prendas: number }[]
  permisos: { capturar: boolean; corregir: boolean }
}

export interface HojaOrden extends OrdenResumenMes {
  fechaRecibido: string | null
  fechaCompromiso: string | null
  items: (ItemMes & { estaciones: string[] })[]
}

export interface Hojas {
  truncado: boolean
  maximo: number
  noEncontradas: string[]
  ordenes: HojaOrden[]
}

// ── Estaciones: qué hay en cada una ahora ──

export interface CantidadesEstacion {
  bultos: number
  piezas: number
  yardas: number
}

/** Lo calcula el servidor con el límite de horas de cada estación. */
export type SemaforoWip = 'AL_DIA' | 'POR_VENCER' | 'ATRASADO'

export interface EstacionResumen {
  idEstacion: number
  codigo: string
  nombre: string
  idEstacionPadre: number | null
  fueraDeRuta: boolean
  requiereMotivo: boolean
  marcaExportacion: boolean
  enProceso: CantidadesEstacion
  /** Ya salieron de la estación y esperan el siguiente paso. */
  terminado: CantidadesEstacion
  urgentes: CantidadesEstacion
  vencidos: CantidadesEstacion
  /** Llevan más horas que el límite de su estación. */
  atrasados: CantidadesEstacion
  /** Lo configurado en la estación (null = el de su madre o el general). */
  horasAtraso: number | null
  /** El que se aplica de verdad. */
  limiteHoras: number
  /** null si la estación está vacía. */
  semaforo: SemaforoWip | null
  masViejoDesde: string | null
  ordenes: number
}

export interface ResumenEstaciones {
  generadoEn: string
  consolidado: boolean
  ordenes: number
  total: { enProceso: CantidadesEstacion; terminado: CantidadesEstacion; urgentes: CantidadesEstacion; vencidos: CantidadesEstacion; atrasados: CantidadesEstacion }
  estaciones: EstacionResumen[]
  opciones: {
    tiposOrden: { idTipoOrden: number; codigo: string; nombre: string }[]
    clientes: { idCliente: number; nombre: string }[]
  }
}

export interface BultoEnEstacion {
  idBulto: number
  codigoBulto: string
  estado: 'EN_PROCESO' | 'TERMINADO'
  cantidad: number
  unidad: 'pz' | 'yd'
  desde: string
  /** Horas que lleva ahí, el límite de su estación y el semáforo: los decide el servidor. */
  horas: number
  limiteHoras: number
  semaforo: SemaforoWip
  estacion: { codigo: string; nombre: string }
  empresa: string | null
  orden: { codigo: string; cliente: string | null }
  item: {
    codigoLine: string
    producto: string
    descripcion: string
    tipoOrden: { codigo: string; nombre: string }
    ruta: number | null
    fechaCliente: string | null
    vencido: boolean
  }
}

export interface BultosDeEstacion {
  estacion: { idEstacion: number; codigo: string; nombre: string }
  total: number
  truncado: boolean
  bultos: BultoEnEstacion[]
}

export interface FiltrosEstaciones {
  idCliente?: number
  idTipoOrden?: number
  soloAtrasados?: boolean
  consolidado?: boolean
}
