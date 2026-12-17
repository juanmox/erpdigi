export interface Departamento {
  idDepartamento: number
  codigo: string
  nombre: string
}

/**
 * Planta de la que sale una reposición: Digitexsa 1 (DT1) o Digitexsa 2 (DT2). Distinta del
 * departamento, que es el PROCESO donde se originó el defecto. Son de la empresa: una empresa
 * sin áreas recibe la lista vacía y el formulario no muestra el campo.
 */
export interface AreaReposicion {
  idArea: number
  codigo: string
  nombre: string
  /** Sus reposiciones se copian a la hoja FR-RE-0002: el formulario pide tres datos más. */
  hojaSolicitudes?: boolean
}

export interface Defecto {
  idDefecto: number
  codigo: string
  nombre: string
  categoria: string | null
  imputableA: string | null
}

export interface Calandra {
  idCalandra: number
  codigo: string
}

export interface Impresora {
  idImpresora: number
  codigo: string
}

export interface InsumoTela {
  idInsumo: number
  codigo: string
  descripcion: string
  /** Nombre de la categoría. Se usa para quedarse solo con las telas. */
  categoria?: string
  /**
   * Nombre de la unidad. Ojo: el catálogo (`/inventario/insumos`) la devuelve
   * como texto plano, mientras que la línea ya guardada
   * (`ReposicionInsumo.insumo.unidad`) la trae como `{ nombre }` — son dos
   * formas distintas del mismo dato, no un descuido.
   */
  unidad?: string
}

/** El papel de una reposición; `insumo.codigo` es el código del catálogo (null = papel sin ligar). */
export interface TipoPapelImpreso {
  nombre: string
  insumo?: { codigo: string } | null
}

export type TipoReposicion = 'REIMPRESION' | 'MATERIALES'

/** Una linea de material de una reposicion tipo MATERIALES. */
export interface ReposicionInsumo {
  idReposicionInsumo: number
  cantidad: string
  insumo: {
    idInsumo: number
    codigo: string
    descripcion: string
    /** La unidad se lee del catalogo, nunca se guarda en la linea. */
    unidad: { nombre: string }
  }
}

/** Una pieza del catálogo (cuello, manga, frontal…). */
export interface Pieza {
  idPieza: number
  nombre: string
}

/** Una pieza con su estado y uso, para el mantenimiento del catálogo. */
export interface PiezaAdmin extends Pieza {
  activo: boolean
  /** Cuántas líneas de prendas repuestas la usan. */
  usos: number
}

/**
 * Un ÍTEM de la orden con su producto y sus tallas: lo único que se puede elegir como prenda.
 * Uno por ítem, no por producto: el mismo producto aparece en varios ítems de una orden.
 */
export interface ItemDisponible {
  idLineaProduccion: number
  /** El Item tal como sale en la OP impresa: `7013425919-2`. */
  codigoLine: string
  idProducto: number
  codigo: string
  descripcion: string | null
  estilo: string | null
  tallas: { idTalla: number; nombre: string; cantidadPedida: number }[]
}

export interface SiguienteNumero {
  siguienteNumero: number
  cliente: string | null
  estilos: string[]
  /** Si la orden no tiene ítems (las migradas del legacy) no se piden prendas. */
  tieneItems: boolean
  itemsDisponibles: ItemDisponible[]
}

/** Una prenda repuesta, ya guardada, con producto y talla resueltos. */
export interface ReposicionPrenda {
  idReposicionPrenda: number
  /** De qué defecto de la reposición es. */
  idReposicionDefecto: number
  /** NULL solo en las históricas cuyo producto estaba en varios ítems. */
  lineaProduccion: { idLineaProduccion: number; codigoLine: string } | null
  cantidad: number
  producto: { idProducto: number; codigo: string; descripcion: string | null; estilo: { nombre: string } | null }
  talla: { idTalla: number; nombre: string; orden: number }
  pieza: Pieza
}

/** Un defecto de la reposición con su departamento, responsable y consumo propios. */
export interface ReposicionDefecto {
  idReposicionDefecto: number
  orden: number
  yardasPapel: string
  yardasTela: string
  defecto: Defecto
  departamento: Departamento
  empleado: { nombres: string } | null
  /** Lo que asigna el equipo de impresión; vacío mientras no lo haga. */
  insumoTela: { idInsumo: number; codigo: string; descripcion: string } | null
  impresora: Impresora | null
  tipoPapel: TipoPapelImpreso | null
}

export interface Reposicion {
  idReposicion: number
  fecha: string
  numeroRepo: number
  codigoRepo: string
  /** REIMPRESION (papel + tela) o MATERIALES (N insumos). Excluyentes. */
  tipo: TipoReposicion
  bodegaSac: string | null
  yardasPapel: string
  yardasTela: string
  comentario: string | null
  creadoEn: string
  anuladoEn: string | null
  motivoAnulacion: string | null
  /** Planta de origen. null = "Sin área" (anterior al campo, o empresa sin áreas). */
  area: AreaReposicion | null
  /** Cuándo el equipo de impresión asignó impresora, tela y yardas. */
  consumoAsignadoEn: string | null
  /** Solo en las de plantas con hoja de solicitudes (`yyyy-mm-ddT00:00:00Z`). */
  fechaExportacion: string | null
  prioridadDespacho: string | null
  solicitante: string | null
  /** El del defecto 1 ("principal"); el detalle de todos está en `defectos`. */
  departamento: Departamento
  defecto: Defecto
  empleado: { nombres: string } | null
  /** Los defectos (1..N). `yardasPapel`/`yardasTela` de arriba son la SUMA de estos. */
  defectos: ReposicionDefecto[]
  impresora: Impresora | null
  /** Autorizada pero el papel todavía no salió del rollo (falta impresora o rollo). */
  descuentoPendiente: boolean
  calandra: Calandra | null
  tipoPapel: TipoPapelImpreso | null
  insumoTela: InsumoTela | null
  reposicionInsumos: ReposicionInsumo[]
  /** Qué prendas cubre. Vacío en las reposiciones migradas del legacy. */
  prendas: ReposicionPrenda[]
  ordenProduccion: {
    codigo: string
    cliente: { nombre: string } | null
  }
  /** Flujo de validaciones (2026-11-17). Las anteriores son HISTORICA. */
  estado: EstadoReposicion
  pasoPendiente: number | null
  estadoDesde: string | null
  /** Corte al que quedó asignada (NULL en las históricas). */
  corteEn: string | null
  idOrdenProduccion: number
  requisicion: Requisicion | null
}

export type EstadoReposicion =
  | 'EN_VALIDACION'
  | 'DEVUELTA'
  | 'POR_IMPRIMIR'
  | 'POR_DESPACHAR'
  | 'POR_RECOGER'
  | 'DESPACHADA'
  | 'HISTORICA'

export interface Requisicion {
  numero: number
  impresiones: number
  numeroTalonario: string | null
  /** Bodega la dejó lista y avisó (paso 8). */
  listaEn: string | null
  /** El solicitante recogió (paso 9). */
  despachadaEn: string | null
  recibidoPor: string | null
  comentarioEntrega?: string | null
}

export type ColorSemaforo = 'verde' | 'amarillo' | 'rojo' | 'neutro'
export type FaseSemaforo = 'RECOLECCION' | 'PROCESO' | 'POR_RECOGER' | 'ENTREGADA'

/** El semáforo del corte, calculado por el servidor (`common/cortes-reposicion.ts`). */
export interface SemaforoReposicion {
  corteEn: string
  fase: FaseSemaforo
  /** Minutos que faltan para el corte (solo en RECOLECCION). */
  faltanMin: number | null
  /** Minutos del corte a "lista" (o hasta ahora, si todavía corre). */
  procesoMin: number | null
  procesoColor: ColorSemaforo | null
  procesoCerrado: boolean
  /** Minutos de "lista" a "entregada": le toca al solicitante. */
  esperaMin: number | null
  esperaColor: ColorSemaforo | null
  /** El color que resume la fila hoy. */
  color: ColorSemaforo
}

export interface ValidacionHecha {
  paso: number
  usuario: string
  fecha: string
}

/** Una reposición con su requisición y la cadena de validaciones, para imprimir. */
export interface ReposicionParaImprimir extends Reposicion {
  creadoPorNombre: string | null
  validaciones: (ValidacionHecha & { nombrePaso: string })[]
}

/** Una fila del seguimiento: los datos del formulario y dónde está en el flujo. */
export interface FilaSeguimiento {
  idReposicion: number
  codigo: string
  codigoRepo: string
  codigoOp: string
  cliente: string | null
  /** Código de la planta (DT1 / DT2). null = "Sin área". */
  area: string | null
  areaNombre: string | null
  fecha: string
  creadoEn: string
  tipo: TipoReposicion
  estado: EstadoReposicion
  pasoPendiente: number | null
  estadoDesde: string | null
  /** Corte al que quedó asignada (congelado al crear). NULL en las históricas. */
  corteEn: string | null
  semaforo: SemaforoReposicion | null
  anuladoEn: string | null
  motivoAnulacion: string | null
  /** Los del defecto 1; el detalle de todos va en `defectos`. */
  departamento: string
  defecto: string
  responsable: string | null
  defectos: {
    idReposicionDefecto: number
    orden: number
    defecto: string
    departamento: string
    responsable: string | null
    yardasPapel: number
    yardasTela: number
    idImpresora: number | null
    impresora: string | null
    idInsumoTela: number | null
    tela: { codigo: string; descripcion: string } | null
  }[]
  /** Reimpresión a la que impresión todavía no le puso impresora, tela y yardas. */
  faltaConsumo: boolean
  /** Impresión ya cargó el consumo; el papel sale del rollo recién al autorizar (paso 6). */
  consumoListoEnValidacion: boolean
  /** `yyyy-mm-dd`. */
  fechaExportacion: string | null
  prioridadDespacho: string | null
  solicitante: string | null
  /** Autorizada con el papel todavía sin descontar. */
  descuentoPendiente: boolean
  /** Reimpresión sin impresora asignada todavía. */
  sinImpresora: boolean
  bodegaSac: string | null
  impresora: string | null
  calandra: string | null
  tipoPapel: string | null
  tela: { codigo: string; descripcion: string } | null
  /** SUMA de los defectos. */
  yardasPapel: number
  yardasTela: number
  comentario: string | null
  prendas: {
    idReposicionDefecto: number
    item: string | null
    producto: string
    talla: string
    pieza: string
    cantidad: number
  }[]
  materiales: { codigo: string; descripcion: string; unidad: string; cantidad: number }[]
  creadoPor: number
  creadoPorNombre: string | null
  esMia: boolean
  /** El papel no salió del rollo porque falta la impresora (o la asignada no tenía rollo). */
  esperaImpresora: boolean
  /** El papel ya salió del rollo (y la fila ya se envió a los Sheets). */
  papelDescontado: boolean
  /** Autorizada en el modo transitorio sin validaciones. */
  sinValidacion: boolean
  validaciones: ValidacionHecha[]
  devolucion: { paso: number; usuario: string; fecha: string; motivo: string | null } | null
  requisicion: Requisicion | null
  acciones: {
    validar: boolean
    motivoNoValidar: string | null
    corregir: boolean
    imprimir: boolean
    /** Bodega: dejar lista la requisición (y avisar a quien la pidió). */
    preparar: boolean
    /** Bodega: el solicitante recogió. Vale también desde "en bodega". */
    entregar: boolean
    /** Modo sin validaciones prendido y la reposición sigue esperando validación. */
    autorizarDirecto: boolean
    /** El equipo de impresión puede asignar (o reasignar) la impresora. */
    asignarImpresora: boolean
    /** Auditoría y Administración: corregir el consumo ya cargado sin devolverla (con motivo). */
    corregirConsumo: boolean
    /** Con validaciones por error: pasarla a sin validaciones (descuenta y copia a Sheets). */
    pasarSinValidacion: boolean
    anular: boolean
    /** Corregir datos que no mueven papel (administradores). */
    editar: boolean
    /** Anotar o corregir el número de talonario de su requisición. */
    editarTalonario: boolean
  }
}

export interface CorteConfig {
  /** `HH:MM`, hora de Guatemala. */
  hora: string
  /** ISO: 1 = lunes … 7 = domingo. */
  dias: number[]
}

export interface SemaforoConfig {
  /** Verde mientras el proceso lleve menos de estos minutos. */
  minutosVerde: number
  /** Amarillo hasta estos minutos; de ahí, rojo. */
  minutosAmarillo: number
  /** Tolerancia para que el solicitante recoja lo que bodega dejó listo. */
  minutosRecoger: number
}

export interface ConfiguracionReposiciones {
  /** true = modo transitorio: las reposiciones se autorizan al registrarse. */
  sinValidacion: boolean
  cortes: CorteConfig[]
  semaforo: SemaforoConfig
}

export interface ResumenSeguimiento {
  porPaso: { paso: number; nombre: string; cantidad: number }[]
  devueltas: number
  porImprimir: number
  porDespachar: number
  porRecoger: number
  despachadas: number
  porValidar: number
  /** Las que esperan impresora, para cualquiera que vea el seguimiento. */
  esperanImpresora: number
  /** Reposiciones esperando que el equipo de impresión asigne impresora (si el usuario puede). */
  porAsignar: number
  puedeAsignarImpresora: boolean
  devueltasMias: number
  pasosQueValido: number[]
  puedeImprimir: boolean
  puedeDespachar: boolean
  creadores: { idUsuario: number; nombre: string }[]
}

/** Lo que consulta el aviso global cada minuto (`GET seguimiento/avisos`). */
export interface AvisosReposiciones {
  /** Lo que este usuario puede mover ahora (sus pasos, imprimir, despachar). */
  total: number
  /** Desde cuándo espera lo más nuevo de su cola: sirve para saber si llegó algo. */
  masReciente: string | null
  grupos: { clave: string; etiqueta: string; cantidad: number }[]
  /** Las que creó este usuario y le devolvieron para corregir. */
  devueltas: { cantidad: number; masReciente: string | null }
  /** Las que pidió (o cuyo encargado de área es) este usuario y bodega ya dejó listas. */
  porRecoger: { cantidad: number; masReciente: string | null }
  /** Equipo de impresión: reposiciones esperando impresora. `masReciente` = la CREACIÓN más nueva. */
  porAsignarImpresora: { cantidad: number; masReciente: string | null }
  /** Administradores: autorizadas que llevan horas sin que el papel salga del rollo. */
  sinImpresoraAtrasada: { cantidad: number; masReciente: string | null; horas: number }
}

export interface PaginaSeguimiento {
  total: number
  pagina: number
  porPagina: number
  paginas: number
  /** Instante en que el servidor calculó los semáforos. */
  generadoEn: string
  filas: FilaSeguimiento[]
  resumen: ResumenSeguimiento
}

export interface EventoReposicion {
  idEvento: number
  accion: string
  paso: number
  nombrePaso: string
  usuario: string
  desde: string
  fecha: string
  segundos: number
  motivo: string | null
  cambios: { campo: string; antes: string | null; despues: string | null }[]
}

export interface FallaLote {
  idReposicion: number
  codigo: string | null
  motivo: string
  sinRollo?: boolean
}

export interface ResultadoLote {
  hechas: number
  idsHechas: number[]
  fallidas: FallaLote[]
}

export interface MetricasReposiciones {
  desde: string | null
  hasta: string | null
  /** Los minutos que pintan los colores: la pantalla no tiene números propios. */
  semaforo: SemaforoConfig
  porCorte: {
    corteEn: string
    total: number
    verdes: number
    amarillas: number
    rojas: number
    enRecoleccion: number
    pctVerde: number | null
    procesoPromedioMin: number | null
    procesoMaximoMin: number | null
    sinValidarAlCorte: number
    autorizacionPromedioMin: number | null
    bodegaPromedioMin: number | null
    solicitantePromedioMin: number | null
  }[]
  atrasoAlCorte: {
    paso: number
    nombrePaso: string
    usuario: string
    total: number
    tardias: number
    pctTardias: number
    atrasoPromedioMin: number | null
    atrasoMaximoMin: number | null
  }[]
  porPaso: {
    paso: number
    nombre: string
    accion: string
    cantidad: number
    promedioHoras: number | null
    medianaHoras: number | null
    p90Horas: number | null
    maximoHoras: number | null
  }[]
  porUsuario: {
    paso: number
    nombrePaso: string
    usuario: string
    validadas: number
    devueltas: number
    promedioHoras: number | null
    p90Horas: number | null
    maximoHoras: number | null
  }[]
  porCreador: { usuario: string; creadas: number; devueltas: number }[]
  devoluciones: {
    fecha: string
    codigo: string
    paso: number
    nombrePaso: string
    usuario: string
    motivo: string | null
    creador: string | null
  }[]
  ciclo: { cantidad: number; promedioHoras: number | null; medianaHoras: number | null; p90Horas: number | null }
  enCursoPorPaso: {
    paso: number
    nombre: string
    cantidad: number
    masAntiguaHoras: number | null
    verdes: number
    amarillas: number
    rojas: number
    /** Todavía esperan su corte: aún no tienen color. */
    enRecoleccion: number
  }[]
  enCurso: {
    idReposicion: number
    codigo: string
    paso: number
    nombrePaso: string
    horas: number | null
    minutos: number | null
    corteEn: string | null
    color: ColorSemaforo
    creador: string | null
  }[]
}
