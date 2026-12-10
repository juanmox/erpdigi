import { apiFetch } from '@/lib/api'
import type { Accion, BultosDeEstacion, CatalogosMes, FiltrosEstaciones, Hojas, LecturaCodigo, RegistrarPayload, ResumenEstaciones, ResumenLectura, Seguimiento } from './types'

const post = <T>(ruta: string, cuerpo: unknown) => apiFetch<T>(ruta, { method: 'POST', body: JSON.stringify(cuerpo) })

function filtros(f: FiltrosEstaciones) {
  const q = new URLSearchParams()
  if (f.idCliente) q.set('idCliente', String(f.idCliente))
  if (f.idTipoOrden) q.set('idTipoOrden', String(f.idTipoOrden))
  if (f.soloAtrasados) q.set('soloAtrasados', 'true')
  if (f.consolidado) q.set('consolidado', 'true')
  return q.toString()
}

export const mesApi = {
  estaciones: (f: FiltrosEstaciones) => apiFetch<ResumenEstaciones>(`/produccion/mes/estaciones?${filtros(f)}`),
  bultosDeEstacion: (idEstacion: number, f: FiltrosEstaciones) =>
    apiFetch<BultosDeEstacion>(`/produccion/mes/estaciones/${idEstacion}/bultos?${filtros(f)}`),
  /** null = usar el límite de la estación madre o el general. */
  horasAtraso: (idEstacion: number, horasAtraso: number | null) =>
    apiFetch<{ modificado: boolean; horasAtraso: number | null }>(`/produccion/mes/estaciones/${idEstacion}/horas-atraso`, {
      method: 'PATCH',
      body: JSON.stringify({ horasAtraso }),
    }),
  catalogos: () => apiFetch<CatalogosMes>('/produccion/mes/catalogos'),
  leer: (codigo: string, idEstacion: number | null, accion: Accion) => {
    const q = new URLSearchParams({ codigo, accion })
    if (idEstacion) q.set('idEstacion', String(idEstacion))
    return apiFetch<LecturaCodigo>(`/produccion/mes/leer?${q}`)
  },
  registrar: (dto: RegistrarPayload) => post<ResumenLectura>('/produccion/mes/lecturas', dto),
  anular: (idLectura: string, motivo: string) =>
    post<{ anulada: boolean }>(`/produccion/mes/lecturas/${idLectura}/anular`, { motivo }),
  unir: (idLectura: string, idBultoDestino: number, idBultos: number[]) =>
    post<ResumenLectura>('/produccion/mes/bultos/unir', { idLectura, idBultoDestino, idBultos }),
  ajustar: (idBulto: number, idLectura: string, cantidad: number, motivo: string) =>
    post<ResumenLectura>(`/produccion/mes/bultos/${idBulto}/ajustar`, { idLectura, cantidad, motivo }),
  seguimiento: (codigo: string) => apiFetch<Seguimiento>(`/produccion/mes/ordenes/${encodeURIComponent(codigo)}`),
  hojas: (params: { codigos?: string; cargadasEl?: string }) => {
    const q = new URLSearchParams()
    if (params.codigos) q.set('codigos', params.codigos)
    if (params.cargadasEl) q.set('cargadasEl', params.cargadasEl)
    return apiFetch<Hojas>(`/produccion/mes/hojas-viajeras?${q}`)
  },
}
