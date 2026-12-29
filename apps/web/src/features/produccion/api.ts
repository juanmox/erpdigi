import { apiFetch, descargarArchivo } from '@/lib/api'
import type {
  Accion,
  BultosDeEstacion,
  CatalogosMes,
  ConfiguracionAcceso,
  ConfiguracionContenedores,
  ConfiguracionLineas,
  FiltrosEstaciones,
  Hojas,
  LecturaCodigo,
  PrendasPorEstacion,
  RacksDeEstacion,
  RegistrarPayload,
  ResumenEstaciones,
  ResumenLectura,
  ResumenPrendas,
  RutaConfigurable,
  Seguimiento,
  TipoContenedor,
} from './types'

const post = <T>(ruta: string, cuerpo: unknown) => apiFetch<T>(ruta, { method: 'POST', body: JSON.stringify(cuerpo) })
const patch = <T>(ruta: string, cuerpo: unknown) => apiFetch<T>(ruta, { method: 'PATCH', body: JSON.stringify(cuerpo) })
const borrar = <T>(ruta: string) => apiFetch<T>(ruta, { method: 'DELETE' })

const CFG = '/produccion/mes/configuracion'

/** Líneas, racks, totes, unipacks y hoja de ruta (pide `produccion.configurar`). */
export const mesConfigApi = {
  hojaRuta: () => apiFetch<{ colorSemana: boolean; colores: { nombre: string; hex: string }[] }>(`${CFG}/hoja-ruta`),
  editarHojaRuta: (colorSemana: boolean) => patch<{ modificado: boolean }>(`${CFG}/hoja-ruta`, { colorSemana }),
  lineas: () => apiFetch<ConfiguracionLineas>(`${CFG}/lineas`),
  crearLinea: () => post<{ idLineaPlanta: number; numero: number }>(`${CFG}/lineas`, {}),
  editarLinea: (id: number, cambios: { nombre?: string | null; activa?: boolean; reglas?: { idEstilo: number; idDeporte: number | null }[] }) => patch<{ modificado: boolean }>(`${CFG}/lineas/${id}`, cambios),
  quitarLinea: (id: number) => borrar<{ eliminada: boolean }>(`${CFG}/lineas/${id}`),
  contenedores: () => apiFetch<ConfiguracionContenedores>(`${CFG}/contenedores`),
  crearRack: (dto: { codigo: string; nombre?: string; idEstacion: number; niveles: number }) => post<{ idRack: number }>(`${CFG}/racks`, dto),
  editarRack: (id: number, nombre: string | null) => patch<{ modificado: boolean }>(`${CFG}/racks/${id}`, { nombre }),
  quitarRack: (id: number) => borrar<{ eliminado: boolean }>(`${CFG}/racks/${id}`),
  agregarNiveles: (id: number, cantidad: number) => post<{ agregados: number }>(`${CFG}/racks/${id}/niveles`, { cantidad }),
  quitarNivel: (id: number) => borrar<{ eliminado: boolean }>(`${CFG}/niveles/${id}`),
  crearContenedores: (tipo: TipoContenedor, cantidad: number) => post<{ desde: number; hasta: number }>(`${CFG}/contenedores`, { tipo, cantidad }),
  reactivarContenedor: (id: number) => patch<{ modificado: boolean }>(`${CFG}/contenedores/${id}`, { activo: true }),
  quitarContenedor: (id: number) => borrar<{ eliminado: boolean }>(`${CFG}/contenedores/${id}`),
  acceso: () => apiFetch<ConfiguracionAcceso>(`${CFG}/acceso`),
  editarInterruptorAcceso: (activo: boolean) => patch<{ modificado: boolean }>(`${CFG}/acceso/interruptor`, { activo }),
  asignarEstaciones: (idUsuario: number, idEstaciones: number[]) => apiFetch<{ modificado: boolean }>(`${CFG}/acceso/usuarios/${idUsuario}`, { method: 'PUT', body: JSON.stringify({ idEstaciones }) }),
  rutas: () => apiFetch<RutaConfigurable[]>(`${CFG}/rutas`),
  editarAliasRuta: (id: number, alias: string | null) => patch<{ modificado: boolean }>(`${CFG}/rutas/${id}/alias`, { alias }),
}

function filtros(f: FiltrosEstaciones) {
  const q = new URLSearchParams()
  if (f.idCliente) q.set('idCliente', String(f.idCliente))
  if (f.idTipoOrden) q.set('idTipoOrden', String(f.idTipoOrden))
  if (f.idLineaPlanta !== undefined) q.set('idLineaPlanta', String(f.idLineaPlanta))
  if (f.soloAtrasados) q.set('soloAtrasados', 'true')
  if (f.consolidado) q.set('consolidado', 'true')
  return q.toString()
}

export const mesApi = {
  estaciones: (f: FiltrosEstaciones) => apiFetch<ResumenEstaciones>(`/produccion/mes/estaciones?${filtros(f)}`),
  bultosDeEstacion: (idEstacion: number, f: FiltrosEstaciones) =>
    apiFetch<BultosDeEstacion>(`/produccion/mes/estaciones/${idEstacion}/bultos?${filtros(f)}`),
  resumenPrendas: (idEstacion: number, f: FiltrosEstaciones) =>
    apiFetch<ResumenPrendas>(`/produccion/mes/estaciones/${idEstacion}/resumen-prendas?${filtros(f)}`),
  excelResumenPrendas: (idEstacion: number, f: FiltrosEstaciones, alcance: string[], nombre: string) => {
    const q = new URLSearchParams(filtros(f))
    if (alcance.length > 0) q.set('alcance', alcance.join(' · '))
    return descargarArchivo(`/produccion/mes/estaciones/${idEstacion}/resumen-prendas/excel?${q}`, nombre)
  },
  prendasPorEstacion: (f: FiltrosEstaciones) => apiFetch<PrendasPorEstacion>(`/produccion/mes/prendas-por-estacion?${filtros(f)}`),
  excelPrendasPorEstacion: (f: FiltrosEstaciones, alcance: string[], nombre: string) => {
    const q = new URLSearchParams(filtros(f))
    if (alcance.length > 0) q.set('alcance', alcance.join(' · '))
    return descargarArchivo(`/produccion/mes/prendas-por-estacion/excel?${q}`, nombre)
  },
  /** Lo que salió de su estación y todavía no entró a otra. */
  bultosEnTransito: (f: FiltrosEstaciones) => apiFetch<BultosDeEstacion>(`/produccion/mes/estaciones/transito/bultos?${filtros(f)}`),
  /** null = usar el límite de la estación madre o el general. */
  horasAtraso: (idEstacion: number, horasAtraso: number | null) =>
    apiFetch<{ modificado: boolean; horasAtraso: number | null }>(`/produccion/mes/estaciones/${idEstacion}/horas-atraso`, {
      method: 'PATCH',
      body: JSON.stringify({ horasAtraso }),
    }),
  catalogos: () => apiFetch<CatalogosMes>('/produccion/mes/catalogos'),
  racks: (idEstacion: number, f: FiltrosEstaciones) => apiFetch<RacksDeEstacion>(`/produccion/mes/estaciones/${idEstacion}/racks?${filtros(f)}`),
  cambiarLinea: (idBulto: number, idLectura: string, idLineaPlanta: number | null, cantidad: number) =>
    post<ResumenLectura>(`/produccion/mes/bultos/${idBulto}/linea`, { idLectura, idLineaPlanta, cantidad }),
  ubicarTote: (idContenedor: number, idRackNivel: number | null) =>
    post<{ nombre: string; ubicacion: string | null; bultos: number }>(`/produccion/mes/contenedores/${idContenedor}/ubicar`, { idRackNivel }),
  leer: (codigo: string, idEstacion: number | null, accion: Accion, idContenedor?: number) => {
    const q = new URLSearchParams({ codigo, accion })
    if (idEstacion) q.set('idEstacion', String(idEstacion))
    if (idContenedor) q.set('idContenedor', String(idContenedor))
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
