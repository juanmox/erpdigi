export interface TallaConsumo {
  idTalla: number
  talla: string
  cantidad: number
  idConsumoEstandar: number | null
  /** null = no hay estándar vigente para ese producto+talla. */
  yardasEstandar: number | null
  /** RECETA solo si la empresa usa las recetas y esta talla está liberada. */
  fuente: 'ESTANDAR' | 'RECETA'
  consumoYd: number | null
  enguiamientoYd: number
  yaEnviada: boolean
  idConsumoPapel: number | null
  /** Lo REGISTRADO; `consumoYd` es lo que el ERP calcularía hoy. */
  consumoGuardadoYd: number | null
  /**
   * Los consumos vigentes de la talla. Una prenda tiene 0 o 1; un servicio por
   * yardas (talla YARDAS) puede tener varios, uno por rollo.
   */
  registros: RegistroEnviado[]
  /** Solo YARDAS: `cantidad` es lo pedido; acá lo enviado y lo que falta. */
  enviadoYd?: number
  pendienteYd?: number
}

/** Un consumo ya registrado (una tanda, si es un servicio). */
export interface RegistroEnviado {
  idConsumoPapel: number
  tanda: number
  /** Yardas de la tanda (servicio) o piezas (prendas). */
  cantidad: number | null
  consumoYd: number
  enguiamientoYd: number
  /** ISO. */
  fecha: string
  /** Código del rollo contra el que se descontó. */
  rollo: string | null
}

/** Datos de una línea de servicio por yardas, para el envío parcial. */
export interface ServicioLinea {
  pedidoYd: number
  enviadoYd: number
  /** Lo que falta por enviar. */
  pendienteYd: number
  /** Rollo montado ahora en la impresora de la línea. */
  rolloCodigo: string | null
  restanteRolloYd: number | null
  /** Cuánto cabe en ese rollo contando el enguiamiento; null si no se sabe su saldo. */
  quedanEnRolloYd: number | null
  /** Lo que se propone enviar con este rollo. */
  sugeridaYd: number
}

export interface LineaConsumo {
  idLineaProduccion: number
  codigoLine: string
  producto: { idProducto: number; codigo: string; descripcion: string; desarrollo: string }
  impresora: { idImpresora: number; codigo: string; descripcion: string | null } | null
  tipoPapel: { idTipoPapel: number; nombre: string } | null
  factorEnguiamiento: number
  /** Lo que Diseño tecleó; solo sirve de contraste contra el calculado. */
  enguiamientoCapturadoYd: number
  estatus: string
  tallas: TallaConsumo[]
  totalPiezas: number
  totalYardas: number
  totalConsumoYd: number
  totalEnguiamientoYd: number
  /** Solo si la línea es un servicio por yardas (talla YARDAS); si no, null. */
  servicio: ServicioLinea | null
  /** Todas sus tallas ya se enviaron. */
  completa: boolean
  /** Nombres de las tallas sin estándar cargado; si hay alguna, no se envía. */
  sinEstandar: string[]
  enviable: boolean
}

export interface OrdenConsumo {
  orden: {
    idOrdenProduccion: number
    codigo: string
    ordenCompra: string | null
    cliente: { idCliente: number; codigo: string; nombre: string } | null
    /** Estilos de los productos de la orden (el estilo es del producto). */
    estilos: string[]
    /** Papel en blanco de la orden; se gestiona solo desde esta pantalla. */
    consumoEnBlanco: boolean
    enBlancoYd: number
  }
  lineas: LineaConsumo[]
}

/** Una orden con trabajo pendiente en una impresora. */
export interface OrdenPendiente {
  idOrdenProduccion: number
  codigo: string
  cliente: string | null
  ordenCompra: string | null
  fechaCompromiso: string | null
  consumoEnBlanco: boolean
  enBlancoYd: number
  lineas: number
  totalPiezas: number
  totalYardas: number
  /** Lo que se envía al marcarla: sus líneas pendientes EN ESA impresora. */
  idsLineaProduccion: number[]
  /**
   * Por línea, para poder seleccionar algunas y seguir estimando bien. Las
   * líneas no pesan parejo, así que prorratear el total de la orden mentiría.
   * `estimadoYd` es estándar + enguiamiento, sin el papel en blanco.
   */
  lineasDetalle: { idLineaProduccion: number; estimadoYd: number; bloqueada: boolean }[]
  /** Papel en blanco sin cobrar: se suma UNA vez si va cualquier línea. */
  enBlancoPendienteYd: number
  /**
   * Yardas que esta orden le va a sacar al rollo (estándar + enguiamiento + el
   * papel en blanco que falte cobrar). Lo calcula el servidor con el mismo
   * estándar que usará la captura, así que no es una aproximación de la pantalla.
   */
  estimadoYd: number
  /** Si trae tallas, el estimado está incompleto y la orden no se puede enviar. */
  tallasSinEstandar: string[]
}

/** El rollo montado ahora en una impresora. */
export interface RolloDelGrupo {
  idMontajeRollo: number
  tipoPapel: string
  codigoRollo: string
  yardasIniciales: number | null
  /** Negativo = el rollo rindió menos de lo que declaraba el fabricante. */
  yardasRestantesEstimadas: number | null
  porcentajeRestante: number | null
}

/** Otro operario viene trabajando en esta impresora. */
export interface OcupacionImpresora {
  idUsuario: number
  usuario: string
  /** ISO. Su último envío, o cuándo montó el rollo. */
  desde: string
  via: 'CONSUMO' | 'MONTAJE'
}

export interface GrupoImpresoraPendiente {
  idImpresora: number | null
  impresora: string
  ordenes: OrdenPendiente[]
  /** null = libre, o la viene usando el que está mirando. */
  ocupadaPor: OcupacionImpresora | null
  /** null = no hay rollo montado, así que no se puede enviar nada a esa máquina. */
  rollo: RolloDelGrupo | null
}

export interface Pendientes {
  grupos: GrupoImpresoraPendiente[]
  lineasDevueltas: number
  /** El tope recortó la cola: la pantalla tiene que decirlo, no callarlo. */
  truncado: boolean
}

/** Resumen de un envío: el backend procesa cada línea por separado. */
export interface ResultadoLote {
  enviadas: { codigoLine: string; tallas: number }[]
  yaEstaban: { codigoLine: string; tallas: string[] }[]
  fallidas: {
    idLineaProduccion: number
    motivo: string
    /** La impresora no tenía rollo montado: tiene arreglo propio (montar o ajustar la fecha). */
    sinRollo?: boolean
    /**
     * Otro operario está usando esa impresora. No tiene "arreglo": se confirma
     * y se reenvía, y queda registrado. Viene agrupable por impresora para no
     * repetir el mismo aviso una vez por línea.
     */
    impresoraOcupada?: {
      idImpresora: number
      impresora: string
      usuario: string
      /** Desde cuándo la viene usando: lo que deja juzgar si ya se retiró. */
      desde: string
    }
  }[]
}

/** Respuesta de marcar/desmarcar el papel en blanco de una orden. */
export interface EstadoEnBlanco {
  codigo: string
  consumoEnBlanco: boolean
  enBlancoYd: number
  /** Ya descontado de un rollo. Si es false, se descuenta al imprimir. */
  cargado: boolean
  idMontajeRollo: number | null
}
