import { apiFetch, descargarArchivo } from '@/lib/api'
import type {
  EstadoEditable,
  RolloParaEstado,
  EstadoRollo,
  FacturaConRollos,
  FiltrosExportarConsumo,
  HistorialIngresos,
  OpcionesExportarConsumo,
  Inventario,
  FilaPreviewIngresoRollo,
  Impresora,
  MontajeDetalle,
  MontajeHistorial,
  PanelItem,
  RolloPapel,
  TipoPapel,
  Ubicacion,
} from './types'

export const costeoRollosApi = {
  listarImpresoras: () => apiFetch<Impresora[]>('/costeo/rollos/impresoras'),
  listarTiposPapel: () => apiFetch<TipoPapel[]>('/costeo/rollos/tipos-papel'),
  listarUbicaciones: () => apiFetch<Ubicacion[]>('/costeo/rollos/ubicaciones'),
  panel: () => apiFetch<PanelItem[]>('/costeo/rollos/panel'),
  /** Lo cargado a bodega, agrupado por número de factura. */
  historialIngresos: (q: { texto?: string; desde?: string; hasta?: string } = {}) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, v)
    const qs = p.toString()
    return apiFetch<HistorialIngresos>(`/costeo/rollos/ingresos${qs ? `?${qs}` : ''}`)
  },
  inventario: () => apiFetch<Inventario>('/costeo/rollos/inventario'),
  disponibles: (idImpresora?: number) =>
    apiFetch<RolloPapel[]>(`/costeo/rollos/disponibles${idImpresora ? `?idImpresora=${idImpresora}` : ''}`),
  obtener: (idRolloPapel: number) => apiFetch<RolloPapel & { montajes: MontajeDetalle[] }>(`/costeo/rollos/${idRolloPapel}`),
  ingreso: (body: {
    numeroFactura: string
    fecha: string
    totalRollos: number
    idTipoPapel: number
    idUbicacion: number
    yardasPorRollo?: number
    costoUnitario?: number
  }) =>
    apiFetch<FacturaConRollos>('/costeo/rollos/ingreso', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  /**
   * Devuelve TODOS los artículos cargados con ese número: el mismo número de
   * factura puede estar cargado con varios tipos de papel.
   */
  buscarFacturas: (numeroFactura: string) =>
    apiFetch<{ facturas: FacturaConRollos[] }>(
      `/costeo/rollos/facturas/${encodeURIComponent(numeroFactura)}`,
    ),
  editarIngreso: (
    idFacturaPapel: number,
    body: {
      numeroFactura?: string
      /** Del artículo entero: cambiarlo re-tipa todos sus rollos. */
      idTipoPapel?: number
      fecha?: string
      rollos: { idRolloPapel: number; yardasIniciales?: number; costoUnitario?: number }[]
    },
  ) =>
    apiFetch<FacturaConRollos>(`/costeo/rollos/facturas/${idFacturaPapel}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  montar: (idRolloPapel: number, idImpresora: number) =>
    apiFetch<MontajeDetalle>(`/costeo/rollos/${idRolloPapel}/montar`, {
      method: 'POST',
      body: JSON.stringify({ idImpresora }),
    }),
  /**
   * Solo el estado final: las yardas finales las calcula el servidor desde el
   * restante del rollo. Mandarlas desde acá sería dejar que el cliente decida
   * un dato de inventario.
   */
  desmontar: (idMontajeRollo: number, body: { estado: EstadoRollo }) =>
    apiFetch<MontajeDetalle>(`/costeo/rollos/montajes/${idMontajeRollo}/desmontar`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  detalleMontaje: (idMontajeRollo: number) => apiFetch<MontajeDetalle>(`/costeo/rollos/montajes/${idMontajeRollo}`),
  historialMontajes: (idImpresora?: number) =>
    apiFetch<{ montajes: MontajeHistorial[] }>(
      `/costeo/rollos/montajes${idImpresora ? `?idImpresora=${idImpresora}` : ''}`,
    ),

  /**
   * Saca de circulación un rango de rollos, o lo revierte. Exige el permiso
   * `costeo.rollo.marcar_consumido_fuera`, que no tiene ningún rol de planta.
   */
  marcarConsumidoFuera: (body: {
    idFacturaPapel: number
    desde: number
    hasta: number
    marcar?: boolean
    motivo?: string
  }) =>
    apiFetch<{ afectados: number; secuencias: number[]; sinCambio: number }>(
      '/costeo/rollos/marcar-consumido-fuera',
      { method: 'PATCH', body: JSON.stringify(body) },
    ),

  buscarParaEstado: (texto: string) =>
    apiFetch<{ rollos: RolloParaEstado[] }>(`/costeo/rollos/estado?texto=${encodeURIComponent(texto)}`),
  cambiarEstado: (idRolloPapel: number, estado: EstadoEditable, motivo: string) =>
    apiFetch<{ modificado: boolean }>(`/costeo/rollos/${idRolloPapel}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ estado, motivo }),
    }),

  /** Ubica un rango de rollos de una factura, sin importar su estado. */
  asignarUbicacion: (body: { idFacturaPapel: number; desde: number; hasta: number; idUbicacion: number }) =>
    apiFetch<{ afectados: number; secuencias: number[]; sinCambio: number }>(
      '/costeo/rollos/asignar-ubicacion',
      { method: 'PATCH', body: JSON.stringify(body) },
    ),

  plantillaImportar: () =>
    descargarArchivo('/costeo/rollos/plantilla-importar', 'plantilla_ingreso_rollos.xlsx'),
  previewImportar: (archivo: File) =>
    apiFetch<{ filas: FilaPreviewIngresoRollo[] }>('/costeo/rollos/importar/preview', {
      method: 'POST',
      body: archivo,
    }),
  aplicarImportar: (filas: FilaPreviewIngresoRollo[]) =>
    apiFetch<{ facturas: number; rollos: number }>('/costeo/rollos/importar/aplicar', {
      method: 'POST',
      body: JSON.stringify({ filas }),
    }),

  /** Opciones de los filtros del informe de consumo. */
  opcionesExportarConsumo: () =>
    apiFetch<OpcionesExportarConsumo>('/costeo/rollos/exportar-consumo/opciones'),

  /** Descarga el informe de consumo de papel en Excel con los filtros dados. */
  exportarConsumo: (f: FiltrosExportarConsumo) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== false) p.set(k, String(v))
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })
    // Mismo nombre que arma el servidor en su cabecera Content-Disposition.
    const nombre =
      f.desde || f.hasta
        ? `consumo_papel_${f.desde ?? 'inicio'}_a_${f.hasta ?? hoy}.xlsx`
        : `consumo_papel_${hoy}.xlsx`
    return descargarArchivo(`/costeo/rollos/exportar-consumo?${p.toString()}`, nombre)
  },

  /** Opciones de los filtros del reporte «Consumos». */
  opcionesConsumos: () =>
    apiFetch<Pick<OpcionesExportarConsumo, 'tiposPapel' | 'impresoras'>>('/costeo/rollos/consumos/opciones'),

  /** Descarga el reporte «Consumos» (solo yardas) con los filtros dados. */
  exportarConsumos: (f: FiltrosExportarConsumo) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== false) p.set(k, String(v))
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })
    const nombre =
      f.desde || f.hasta
        ? `consumos_${f.desde ?? 'inicio'}_a_${f.hasta ?? hoy}.xlsx`
        : `consumos_${hoy}.xlsx`
    return descargarArchivo(`/costeo/rollos/consumos?${p.toString()}`, nombre)
  },
}
