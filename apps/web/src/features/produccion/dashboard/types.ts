export interface SemanaRango {
  desde: string
  hasta: string
  semana: number
  anio: number
}

export interface OpcionesDashboard {
  hoy: string
  semanas: { actual: SemanaRango; anterior: SemanaRango; proxima: SemanaRango }
  clientes: { id: number; nombre: string }[]
  deportes: string[]
  estilos: { id: number; nombre: string }[]
  puedeConsolidado: boolean
}

export interface FiltrosDashboard {
  desde: string
  hasta: string
  idCliente?: number
  deporte?: string
  idEstilo?: number
  consolidado: boolean
}

export interface FilaEstacionDashboard {
  idEstacion: number
  codigo: string
  nombre: string
  subestaciones: string[]
  fueraDeRuta: boolean
  flujo: (number | null)[]
  flujoTotal: number
  cierre: (number | null)[]
  ahora: { ordenes: number; piezas: number; atrasadas: number }
}

export interface PlantaDashboard {
  hoy: string
  desde: string
  hasta: string
  dias: string[]
  hayLecturas: boolean
  frase: string
  kpis: {
    enPlantaOrdenes: number
    enPlantaPiezas: number
    enTransitoOrdenes: number
    ingresaronRango: number
    exportadasRango: number
  }
  estaciones: FilaEstacionDashboard[]
  totalFlujo: (number | null)[]
  totalFlujoRango: number
  totalCierre: (number | null)[]
}

export interface CeldaDashboard {
  total: number
  truncado: boolean
  ordenes: { op: string; cliente: string; tipo: string; piezas: number }[]
}

export interface CantidadOrdenes {
  ordenes: number
  piezas: number
}

export type TramoVencimiento = 'VENCIDA' | 'HOY' | 'UNO_A_TRES' | 'CUATRO_A_SIETE' | 'MAS_DE_SIETE'

export interface FilaCritica {
  op: string
  item: string
  cliente: string
  tipo: string
  estilo: string | null
  fechaCliente: string
  dias: number
  piezas: number
  donde: string
}

export interface EntregasDashboard {
  hoy: string
  desde: string
  hasta: string
  frase: string
  totales: { ordenes: number; exportadas: number; piezas: number }
  tramos: ({ tramo: TramoVencimiento } & CantidadOrdenes)[]
  antesDelRango: CantidadOrdenes
  porDia: { dia: string; aTiempo: CantidadOrdenes; tarde: CantidadOrdenes; pendiente: CantidadOrdenes; vencida: CantidadOrdenes }[]
  vencidasEn: { donde: string; sinIniciar: boolean; ordenes: number; piezas: number }[]
  criticas: { total: number; truncado: boolean; filas: FilaCritica[] }
}

export interface TiposDashboard {
  hoy: string
  desde: string
  hasta: string
  frase: string
  kpis: {
    aExportarOrdenes: number
    aExportarPiezas: number
    exportadasOrdenes: number
    exportadasPiezas: number
    aTiempoPct: number | null
    leadTimeDias: number | null
  }
  porTipo: { tipo: string; nombre: string; ordenes: number; piezas: number; pendientes: CantidadOrdenes; exportadas: CantidadOrdenes }[]
  rush: { op: string; item: string; cliente: string; estilo: string | null; fechaCliente: string; dias: number; piezas: number; donde: string }[]
}
