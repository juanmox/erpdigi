import { apiFetch } from '@/lib/api'
import type { CeldaDashboard, EntregasDashboard, FiltrosDashboard, OpcionesDashboard, PlantaDashboard, TiposDashboard } from './types'

const BASE = '/produccion/mes/dashboard'

function consulta(f: FiltrosDashboard, extra: Record<string, string> = {}) {
  const q = new URLSearchParams({ desde: f.desde, hasta: f.hasta, ...extra })
  if (f.idCliente) q.set('idCliente', String(f.idCliente))
  if (f.deporte) q.set('deporte', f.deporte)
  if (f.idEstilo) q.set('idEstilo', String(f.idEstilo))
  if (f.consolidado) q.set('consolidado', 'true')
  return q.toString()
}

export const dashboardApi = {
  opciones: () => apiFetch<OpcionesDashboard>(`${BASE}/opciones`),
  planta: (f: FiltrosDashboard) => apiFetch<PlantaDashboard>(`${BASE}/planta?${consulta(f)}`),
  entregas: (f: FiltrosDashboard) => apiFetch<EntregasDashboard>(`${BASE}/entregas?${consulta(f)}`),
  tipos: (f: FiltrosDashboard) => apiFetch<TiposDashboard>(`${BASE}/tipos?${consulta(f)}`),
  celda: (f: FiltrosDashboard, vista: 'flujo' | 'cierre', dia: string, idEstacion: number) =>
    apiFetch<CeldaDashboard>(`${BASE}/celda?${consulta(f, { vista, dia, idEstacion: String(idEstacion) })}`),
}
