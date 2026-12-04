import { apiFetch } from '@/lib/api'
import type { Accion, CatalogosMes, Hojas, LecturaCodigo, RegistrarPayload, ResumenLectura, Seguimiento } from './types'

const post = <T>(ruta: string, cuerpo: unknown) => apiFetch<T>(ruta, { method: 'POST', body: JSON.stringify(cuerpo) })

export const mesApi = {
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
