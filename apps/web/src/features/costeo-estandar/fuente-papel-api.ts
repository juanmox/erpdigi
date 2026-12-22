import { apiFetch, descargarArchivo } from '@/lib/api'

export interface FilaComparacion {
  producto: string
  desarrollo: string
  talla: string
  liberada: boolean
  porRevisar: number
  ydReceta: number
  ydEstandar: number | null
  desvio: number | null
  piezas: number
  ydCambio: number | null
}

export interface Comparacion {
  dias: number
  filas: FilaComparacion[]
  resumen: {
    tallasLiberadas: number
    productosLiberados: number
    ydCambioLiberadas: number
    ydCambioTodas: number
    sinEstandar: number
  }
}

export const fuentePapelApi = {
  comparacion: () => apiFetch<Comparacion>('/costeo/estandar/comparacion-receta'),
  excel: () => descargarArchivo('/costeo/estandar/comparacion-receta/excel', 'receta_vs_estandar.xlsx'),
  estado: () => apiFetch<{ activo: boolean }>('/costeo/estandar/fuente-papel'),
  cambiar: (activo: boolean) =>
    apiFetch<{ activo: boolean }>('/costeo/estandar/fuente-papel', {
      method: 'PATCH',
      body: JSON.stringify({ activo }),
    }),
}
