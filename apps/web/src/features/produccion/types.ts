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
  usaUnipack: boolean
  usaRollo: boolean
  usaLinea: boolean
  asignaLinea: boolean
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

/** Un estilo que hace una línea; `deporte` null = de cualquier deporte. */
export interface ReglaLinea {
  estilo: string
  deporte: string | null
}

/** Línea de producción de la planta (1 a 20), con los estilos que hace. */
export interface LineaPlanta {
  idLineaPlanta: number
  numero: number
  nombre: string | null
  activa: boolean
  /** Para mostrar: "JERSEY: Football, Soccer", "SHORT". */
  estilos: string[]
  reglas: ReglaLinea[]
}

/** Tote (en rack), unipack (carro) o rollo (como un tote, sin rack). */
export type TipoContenedor = 'TOTE' | 'UNIPACK' | 'ROLLO'

export interface Contenedor {
  idContenedor: number
  tipo: TipoContenedor
  numero: number
  codigo: string
  ubicacion: { rack: string; nivel: number; codigo: string } | null
}

export interface CatalogosMes {
  lineas: LineaPlanta[]
  /** false mientras ninguna línea tenga estilos: no se pregunta ni se asigna. */
  lineasEnUso: boolean
  estaciones: Estacion[]
  rutas: RutaMes[]
  areas: Planta[]
  /** Con el escaneo por estación prendido: las estaciones de esta persona (null = todas). */
  acceso: { restringido: boolean; permitidas: number[] | null }
}

export interface OrdenResumenMes {
  codigo: string
  ordenCompra: string | null
  cliente: string | null
}

export interface BultoMes {
  /** PRINCIPAL: la ruta del ítem. CORTE: la tela, que corre por su lado desde que se importa. */
  pista: 'PRINCIPAL' | 'CORTE'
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
  idLineaPlanta: number | null
  /** El número de la línea. */
  lineaPlanta: number | null
  contenedor: Contenedor | null
}

export interface BultoParaMover extends BultoMes {
  nivel: Nivel
  mensaje: string | null
  /** Aviso grave (retroceso, fuera de ruta, ya despachado): no se registra sin preguntar. */
  pideConfirmar: boolean
  /** Hay que elegir a qué línea va. */
  pideLinea: boolean
  preseleccionado: boolean
}

export interface ItemMes {
  idLinea: number
  codigoLine: string
  producto: string
  descripcion: string
  estilo: string | null
  deporte: string | null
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
  /** Aquí se pone la línea (salida de Supermercado o entrada a una de líneas). */
  eligeLinea: boolean
  lineaAutomatica: number | null
  opcionesLinea: number[] | null
  bultos: BultoParaMover[]
}

export interface ContenidoBulto {
  codigo: string
  op: string
  codigoLine: string
  producto: string
  cantidad: number
  unidad: 'pz' | 'yd'
  estado: EstadoBulto
  estacion: string | null
}

export interface LecturaContenedor {
  tipo: 'CONTENEDOR'
  contenedor: Contenedor & { nombre: string }
  /** En la estación elegida se puede seguir cargando. */
  aplicaAqui: boolean
  otraEmpresa: number
  contenido: ContenidoBulto[]
  items: ItemParaMover[]
}

export interface NivelRack {
  idRackNivel: number
  codigo: string
  rack: string
  numero: number
  estacion: string
}

/** Una línea de la planta leída por su QR (LN5): queda activa para asignarle lo que se lea. */
export interface LecturaLinea {
  tipo: 'LINEA'
  linea: { idLineaPlanta: number; numero: number; codigo: string; nombre: string | null; estilos: string[]; reglas: ReglaLinea[] }
  enProceso: {
    bultos: number
    ordenes: number
    piezas: number
    yardas: number
    porEstacion: { estacion: string; bultos: number }[]
  }
}

export type LineaActiva = LecturaLinea['linea']

export type LecturaCodigo =
  | { tipo: 'ESTACION'; estacion: Estacion }
  | LecturaLinea
  | { tipo: 'OP' | 'BULTO'; orden: OrdenResumenMes; items: ItemParaMover[] }
  | LecturaContenedor
  | { tipo: 'NIVEL'; nivel: NivelRack; totes: { numero: number; bultos: number }[] }

/** Qué bultos se marcaron y cuánto de cada uno (el texto del campo). */
export type Seleccion = Record<string, { marcado: boolean; cantidad: string }>

export interface MovimientoPayload {
  idLinea: number
  idBulto: number | null
  cantidad: number
  /** La elegida; sin ella el servidor pone la que toca por estilo. */
  idLineaPlanta?: number
}

export interface RegistrarPayload {
  /** El tote o unipack activo: lo leído queda dentro. */
  idContenedor?: number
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
  lineaPlanta?: number | null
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
    lineaPlanta: number | null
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

export interface TelaCantidad {
  codigo: string
  descripcion: string
  unidad: string
  cantidad: number
}

export interface HojaOrden extends OrdenResumenMes {
  fechaRecibido: string | null
  fechaCompromiso: string | null
  /** La fecha del cliente más próxima de sus ítems. */
  fechaEntrega: string | null
  /** La marca grande de la hoja; null sin fecha. */
  semana: { etiqueta: string; semana: number; color: string; nombreColor: string } | null
  /** `telas` null: servicio por yardas; vacía: la receta del producto no tiene tela. */
  items: (ItemMes & { estaciones: string[]; telas: TelaCantidad[] | null; lineasPlanta: number[] })[]
  telaTotal: TelaCantidad[]
  itemsSinTela: number
}

export interface Hojas {
  /** Si la semana se imprime con su color de fondo (lo decide un administrador). */
  colorSemana: boolean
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
  usaLinea: boolean
  usaTote: boolean
  /** Solo en estaciones de líneas; `numero` null = sin línea. */
  lineas: { idLineaPlanta: number; numero: number | null; cantidades: CantidadesEstacion; atrasados: CantidadesEstacion; semaforo: SemaforoWip }[]
  /** Solo en estaciones con totes. */
  enTote: CantidadesEstacion
  sinTote: CantidadesEstacion
}

export interface ResumenEstaciones {
  generadoEn: string
  consolidado: boolean
  ordenes: number
  total: { enProceso: CantidadesEstacion; transito: CantidadesEstacion; urgentes: CantidadesEstacion; vencidos: CantidadesEstacion; atrasados: CantidadesEstacion }
  /** Lo que salió de una estación y todavía no entró a otra. */
  transito: {
    cantidades: CantidadesEstacion
    urgentes: CantidadesEstacion
    vencidos: CantidadesEstacion
    atrasados: CantidadesEstacion
    semaforo: SemaforoWip | null
    masViejoDesde: string | null
    ordenes: number
    /** `a` null: sin ruta, o no le queda otro paso. */
    tramos: { de: string; a: string | null; cantidades: CantidadesEstacion }[]
  }
  estaciones: EstacionResumen[]
  opciones: {
    lineas: { idLineaPlanta: number; numero: number; nombre: string | null }[]
    tiposOrden: { idTipoOrden: number; codigo: string; nombre: string }[]
    clientes: { idCliente: number; nombre: string }[]
  }
}

export interface BultoEnEstacion {
  idBulto: number
  codigoBulto: string
  lineaPlanta: number | null
  contenedor: { nombre: string; ubicacion: { rack: string; nivel: number } | null } | null
  estado: 'EN_PROCESO' | 'TERMINADO'
  cantidad: number
  unidad: 'pz' | 'yd'
  desde: string
  /** Horas que lleva ahí, el límite de su estación y el semáforo: los decide el servidor. */
  horas: number
  limiteHoras: number
  semaforo: SemaforoWip
  estacion: { codigo: string; nombre: string }
  /** En tránsito: la estación que le toca según su ruta. */
  siguiente: string | null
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

export interface GrupoPrendas {
  total: number
  porTalla: { talla: string; cantidad: number }[]
  /** Partes de un ítem: se sabe cuántas son, no de qué talla. */
  sinDesglose: number
}

export interface ResumenPrendas {
  generadoEn: string
  estacion: { idEstacion: number; codigo: string; nombre: string }
  ordenes: number
  piezas: number
  yardas: number
  tallas: string[]
  estilos: (GrupoPrendas & {
    estilo: string
    deportes: (GrupoPrendas & { deporte: string; ordenes: { codigo: string; piezas: number }[] })[]
  })[]
}

export interface RacksDeEstacion {
  estacion: { idEstacion: number; codigo: string; nombre: string }
  racks: {
    codigo: string
    nombre: string | null
    niveles: { numero: number; codigo: string; totes: { numero: number; bultos: number; piezas: number; yardas: number; ordenes: string[] }[] }[]
  }[]
}

// ── Configuración: líneas, racks, totes y unipacks ──

export interface ConfiguracionLineas {
  lineas: {
    idLineaPlanta: number
    numero: number
    nombre: string | null
    activa: boolean
    reglas: { idEstilo: number; idDeporte: number | null }[]
    etiquetas: string[]
    enProceso: number
    usada: boolean
  }[]
  estilos: { idEstilo: number; nombre: string }[]
  deportes: { idDeporte: number; nombre: string }[]
  estilosSinLinea: string[]
  /** Estilos que solo tienen línea para algunos deportes. */
  estilosParciales: string[]
}

export interface ConfiguracionContenedores {
  estaciones: { idEstacion: number; nombre: string }[]
  racks: {
    idRack: number
    codigo: string
    nombre: string | null
    idEstacion: number
    estacion: string
    niveles: { idRackNivel: number; numero: number; codigo: string; totes: number[] }[]
  }[]
  contenedores: {
    idContenedor: number
    tipo: TipoContenedor
    numero: number
    codigo: string
    activo: boolean
    ubicacion: { rack: string; nivel: number } | null
    bultos: number
    usado: boolean
  }[]
}

export interface FiltrosEstaciones {
  idCliente?: number
  idTipoOrden?: number
  /** 0 = lo que no tiene línea. */
  idLineaPlanta?: number
  soloAtrasados?: boolean
  consolidado?: boolean
}

/** Una ruta con su nombre oficial y el alias con que se ve (Configuración → Rutas). */
export interface RutaConfigurable {
  idRuta: number
  numero: number
  nombre: string
  alias: string | null
  estaciones: string[]
}

// ── Prendas de todas las estaciones ──

export interface FilaPrendasEstacion {
  codigoOrden: string
  codigoLine: string
  producto: string
  descripcion: string
  estilo: string
  deporte: string
  subestaciones: string[]
  tallas: { talla: string; cantidad: number }[]
  sinDesglose: number
  cantidad: number
  unidad: 'pz' | 'yd'
}

export interface PrendasPorEstacion {
  generadoEn: string
  ordenes: number
  piezas: number
  yardas: number
  tallas: string[]
  estaciones: {
    idEstacion: number
    codigo: string
    nombre: string
    ordenes: number
    piezas: number
    yardas: number
    items: FilaPrendasEstacion[]
    porProducto: {
      producto: string
      descripcion: string
      estilo: string
      deporte: string
      tallas: { talla: string; cantidad: number }[]
      sinDesglose: number
      piezas: number
      ordenes: number
    }[]
  }[]
}

// ── Configuración: escanear solo en las estaciones asignadas ──
export interface ConfiguracionAcceso {
  activo: boolean
  estaciones: { idEstacion: number; codigo: string; nombre: string; idEstacionPadre: number | null }[]
  usuarios: { idUsuario: number; username: string; nombre: string; activo: boolean; todas: boolean; idEstaciones: number[] }[]
}
