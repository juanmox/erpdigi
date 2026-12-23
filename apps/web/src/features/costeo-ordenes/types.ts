export interface FilaTallaCantidad {
  talla: string
  cantidad: number
}

export interface FilaPreviewLinea {
  fila: number
  opTexto: string
  opAnio: number | null
  opCorrelativo: number | null
  clienteCodigo: string | null
  idCliente: number | null
  ordenCompraOp: string | null
  fechaRecibidoOp: string | null
  fechaCompromisoOp: string | null
  /** El Item. Lo genera el servidor; null en las filas con error. */
  codigoLine: string | null
  productoCodigo: string | null
  idProducto: number | null
  desarrollo: string | null
  impresoraCodigo: string | null
  idImpresora: number | null
  fechaData: string | null
  fechaCliente: string | null
  fechaEntregar: string | null
  estatus: string
  prioridad: string | null
  /** Tipo de orden resuelto por el servidor (MES). */
  tipoOrden: string | null
  /** Lo que decía la celda "Ruta". */
  rutaTexto: string | null
  rutaNumero: number | null
  /** Descripción del SAC (diseño y color); null = se usa la del producto. */
  descripcion: string | null
  tallas: FilaTallaCantidad[]
  /** Prendas; no incluye las yardas de un servicio. */
  totalPiezas: number
  /** Yardas de un servicio de sublimación (talla YARDAS); 0 en prendas. */
  totalYardas: number
  error: string | null
  /** Advertencia que NO impide importar (hoy: alias de subcliente). */
  aviso: string | null
}

export interface LineaProduccionDetalle {
  idLineaProduccion: number
  codigoLine: string
  estatus: string
  enguiamientoYd: string
  idImpresora: number | null
  fechaData: string | null
  fechaCliente: string | null
  fechaEntregar: string | null
  prioridad: string | null
  idRuta: number | null
  ruta: { idRuta: number; numero: number; nombre: string } | null
  idTipoOrden: number
  tipoOrden: { idTipoOrden: number; codigo: string; nombre: string }
  /** Ya tiene consumo de producción vigente. */
  enviada: boolean
  // Desarrollo↔Producto es biunívoco — se lee del producto, nunca se
  // duplica como campo propio de la línea (evita que se desincronicen).
  producto: { idProducto: number; codigo: string; descripcion: string; desarrollo: string | null }
  tallas: { talla: { idTalla: number; nombre: string }; cantidad: number }[]
}

/** Catálogo completo de tallas, para el editor de ítems (ver select-tallas.tsx). */
export interface TallaCatalogo {
  idTalla: number
  nombre: string
  orden: number
  grupo: string | null
  frecuente: boolean
}

/** Resultado de búsqueda de productos para el autocompletar del editor. */
export interface ProductoBusqueda {
  idProducto: number
  codigo: string
  descripcion: string
}

/** Edición del encabezado de una OP — `undefined` deja el campo como está. */
export interface EditarOrdenPayload {
  idCliente?: number
  ordenCompra?: string
  fechaRecibido?: string | null
  fechaCompromiso?: string | null
}

/** Edición de un ítem — `tallas` es el conjunto COMPLETO, no un delta. */
export interface EditarLineaPayload {
  idProducto?: number
  tallas?: { idTalla: number; cantidad: number }[]
  idImpresora?: number | null
  fechaData?: string | null
  fechaCliente?: string | null
  fechaEntregar?: string | null
  estatus?: string
  idTipoOrden?: number
  idRuta?: number | null
}

/** Opciones de producción para el editor de ítems. */
export interface RutasYTipos {
  tipos: { idTipoOrden: number; codigo: string; nombre: string }[]
  rutas: { idRuta: number; numero: number; nombre: string }[]
}

export interface ClienteRef {
  idCliente: number
  codigo: string
  nombre: string
}

export interface OrdenProduccionDetalle {
  /** El papel en blanco es por ORDEN: yardas fijas, no por prenda. */
  consumoEnBlanco: boolean
  enBlancoYd: number
  idOrdenProduccion: number
  codigo: string
  anio: number
  correlativo: number
  ordenCompra: string | null
  fechaRecibido: string | null
  fechaCompromiso: string | null
  estatus: string
  cliente: { idCliente: number; codigo: string; nombre: string } | null
  /** Marcas presentes en la orden, de los productos de sus líneas. */
  subclientes: string[]
  /**
   * Estilos (Jersey, Short…) de la orden, sacados de los PRODUCTOS de sus líneas:
   * una lista, porque una OP de uniforme mezcla varios. El estilo ya no se
   * captura en la orden (2026-10-23).
   */
  estilos: string[]
  lineasProduccion: LineaProduccionDetalle[]
}

/** Una línea pendiente de imprimir, dentro de su OP. */
export interface LineaPendienteOrden {
  idLineaProduccion: number
  codigoLine: string
  producto: string
  productoDescripcion: string
  impresora: string | null
  fechaCliente: string | null
  fechaEntregar: string | null
  /** Ya tiene consumo de producción vigente, o sea que se imprimió. */
  impresa: boolean
  /** Cantidad por nombre de talla; solo las tallas que la línea usa. */
  cantidades: Record<string, number>
  total: number
  totalYardas: number
}

export interface OrdenPendiente {
  idOrdenProduccion: number
  codigo: string
  cliente: string | null
  subclientes: string[]
  estilos: string[]
  ordenCompra: string | null
  fechaCompromiso: string | null
  lineas: LineaPendienteOrden[]
  totalPiezas: number
  totalYardas: number
  lineasImpresas: number
}

/** `todas` incluye impresas y pendientes. */
export type EstadoListadoOrdenes = 'pendientes' | 'impresas' | 'todas'

export interface ListadoOrdenes {
  estado: EstadoListadoOrdenes
  /** Columnas de talla presentes en el resultado, en orden de catálogo. */
  tallas: string[]
  /** Cuántas OP con pendientes hay en total (puede superar a las devueltas). */
  totalOrdenes: number
  ordenes: OrdenPendiente[]
}

