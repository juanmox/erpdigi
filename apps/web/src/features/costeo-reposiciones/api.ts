import { apiFetch, descargarArchivo } from '@/lib/api'
import type {
  AreaReposicion,
  AvisosReposiciones,
  Calandra,
  ConfiguracionReposiciones,
  CorteConfig,
  Defecto,
  Departamento,
  EventoReposicion,
  FallaLote,
  InsumoTela,
  MetricasReposiciones,
  PaginaSeguimiento,
  Pieza,
  PiezaAdmin,
  Reposicion,
  ReposicionParaImprimir,
  ResultadoLote,
  SemaforoConfig,
  SiguienteNumero,
  TipoReposicion,
} from './types'

/** Filtros del reporte de reposiciones para auditoría (todos opcionales). */
export interface FiltrosReporteAuditoria {
  desde?: string
  hasta?: string
  idCliente?: string
  idSubcliente?: string
  idArea?: string
  idDepartamento?: string
  idDefecto?: string
  idImpresora?: string
  tipo?: 'REIMPRESION' | 'MATERIALES'
  estado?: 'todas'
  incluirAnuladas?: boolean
}

export interface OpcionesReporteAuditoria {
  clientes: { idCliente: number; nombre: string; activo: boolean }[]
  subclientes: { idSubcliente: number; nombre: string; cliente: string; activo: boolean }[]
  areas: { idArea: number; codigo: string; nombre: string; activo: boolean }[]
  departamentos: { idDepartamento: number; nombre: string; activo: boolean }[]
  defectos: { idDefecto: number; nombre: string; activo: boolean }[]
  impresoras: { idImpresora: number; codigo: string; activo: boolean }[]
}

export interface MaterialBody {
  idInsumo: number
  cantidad: number
}

/** Una prenda repuesta: ÍTEM de la orden + talla + pieza + cuántas. */
export interface PrendaBody {
  idLineaProduccion: number
  idTalla: number
  idPieza: number
  cantidad: number
}

/**
 * Un defecto con su departamento, responsable y prendas. El consumo (impresora, tela,
 * yardas) solo viaja en la ruta "sin validaciones": con validaciones lo asigna impresión.
 */
export interface DefectoBody {
  idDefecto: number
  idDepartamento: number
  idEmpleado?: number
  prendas?: PrendaBody[]
  idImpresora?: number
  idInsumoTela?: number
  yardasPapel?: number
  yardasTela?: number
}

/** Prioridades de despacho tal como las lista la hoja FR-RE-0002. */
export const PRIORIDADES_DESPACHO = [
  'EXPORTACIÓN - PRIORIDAD 1',
  'COSTURA - PRIORIDAD 2',
  'PRECONFECCION - PRIORIDAD 3',
] as const

/** El consumo de UN defecto, capturado por el equipo de impresión. */
export interface ConsumoDefectoBody {
  idReposicionDefecto: number
  idImpresora?: number
  idInsumoTela: number
  yardasPapel: number
  yardasTela: number
}

export interface CrearReposicionBody {
  fecha: string
  codigoOp: string
  tipo?: TipoReposicion
  /**
   * true = se autoriza al registrar (con consumos, descuenta papel y copia a Sheets);
   * false = pasa por las validaciones. Solo con `costeo.reposicion.sin_validacion`.
   */
  sinValidacion?: boolean
  defectos: DefectoBody[]
  bodegaSac?: string
  /** Planta de origen. Obligatoria si la empresa tiene áreas; el servidor lo exige. */
  idArea?: number
  // Sin impresora, tela ni yardas: las asigna el equipo de impresión después.
  idCalandra?: number
  materiales?: MaterialBody[]
  comentario?: string
  /** Para las plantas con hoja de solicitudes; la fecha de exportación es opcional. */
  fechaExportacion?: string
  prioridadDespacho?: string
  solicitante?: string
}

export const costeoReposicionesApi = {
  departamentos: () => apiFetch<Departamento[]>('/costeo/reposiciones/departamentos'),
  areas: () => apiFetch<AreaReposicion[]>('/costeo/reposiciones/areas'),
  defectos: () => apiFetch<Defecto[]>('/costeo/reposiciones/defectos'),
  piezas: () => apiFetch<Pieza[]>('/costeo/reposiciones/piezas'),
  calandras: () => apiFetch<Calandra[]>('/costeo/reposiciones/calandras'),
  insumos: () => apiFetch<InsumoTela[]>('/inventario/insumos'),
  telas: () => apiFetch<InsumoTela[]>('/costeo/reposiciones/telas'),
  siguienteNumero: (codigoOp: string) =>
    apiFetch<SiguienteNumero>(`/costeo/reposiciones/siguiente-numero?codigoOp=${encodeURIComponent(codigoOp)}`),
  listar: (idOrdenProduccion?: number) =>
    apiFetch<Reposicion[]>(`/costeo/reposiciones${idOrdenProduccion ? `?idOrdenProduccion=${idOrdenProduccion}` : ''}`),
  crear: (body: CrearReposicionBody) =>
    apiFetch<Reposicion>('/costeo/reposiciones', { method: 'POST', body: JSON.stringify(body) }),
  // Mantenimiento del catálogo de piezas (costeo.pieza.administrar).
  piezasAdmin: () => apiFetch<PiezaAdmin[]>('/costeo/piezas'),
  crearPieza: (nombre: string) =>
    apiFetch<PiezaAdmin>('/costeo/piezas', { method: 'POST', body: JSON.stringify({ nombre }) }),
  editarPieza: (idPieza: number, body: { nombre?: string; activo?: boolean }) =>
    apiFetch<PiezaAdmin>(`/costeo/piezas/${idPieza}`, { method: 'PATCH', body: JSON.stringify(body) }),
  anular: (idReposicion: number, motivo: string) =>
    apiFetch<Reposicion>(`/costeo/reposiciones/${idReposicion}/anular`, {
      method: 'PATCH',
      body: JSON.stringify({ motivo }),
    }),

  editarDatos: (
    idReposicion: number,
    body: {
      motivo: string
      idArea?: number
      idCalandra?: number
      bodegaSac?: string
      comentario?: string
      defectos: { idReposicionDefecto: number; idDefecto: number; idDepartamento: number }[]
    },
  ) => apiFetch<Reposicion>(`/costeo/reposiciones/${idReposicion}/datos`, { method: 'PATCH', body: JSON.stringify(body) }),

  // ── Flujo de validaciones ──
  obtener: (idReposicion: number) => apiFetch<Reposicion>(`/costeo/reposiciones/${idReposicion}`),
  corregir: (idReposicion: number, body: Omit<CrearReposicionBody, 'codigoOp'> & { nota?: string }) =>
    apiFetch<Reposicion>(`/costeo/reposiciones/${idReposicion}`, { method: 'PATCH', body: JSON.stringify(body) }),
  avisos: () => apiFetch<AvisosReposiciones>('/costeo/reposiciones/seguimiento/avisos'),
  seguimiento: (f: FiltrosSeguimiento) => apiFetch<PaginaSeguimiento>(`/costeo/reposiciones/seguimiento?${qs(f)}`),
  exportarSeguimiento: (f: FiltrosSeguimiento) =>
    descargarArchivo(`/costeo/reposiciones/seguimiento/exportar?${qs({ ...f, pagina: undefined })}`, `reposiciones-${hoyGT()}.xlsx`),
  opcionesReporteAuditoria: () => apiFetch<OpcionesReporteAuditoria>('/costeo/reportes/reposiciones/opciones'),
  /** Descarga el Excel de reposiciones para auditoría con los filtros dados. */
  exportarReporteAuditoria: (f: FiltrosReporteAuditoria) =>
    descargarArchivo(
      `/costeo/reportes/reposiciones/excel?${qs(f)}`,
      f.desde || f.hasta
        ? `reposiciones_${f.desde ?? 'inicio'}_a_${f.hasta ?? hoyGT()}.xlsx`
        : `reposiciones_${hoyGT()}.xlsx`,
    ),
  eventos: (idReposicion: number) => apiFetch<EventoReposicion[]>(`/costeo/reposiciones/${idReposicion}/eventos`),
  paraImprimir: (idReposicion: number) =>
    apiFetch<ReposicionParaImprimir>(`/costeo/reposiciones/${idReposicion}/para-imprimir`),
  validar: (ids: number[], paso: number) =>
    apiFetch<ResultadoLote>('/costeo/reposiciones/validar', {
      method: 'POST',
      body: JSON.stringify({ ids, paso }),
    }),
  // Equipo de impresión: impresora, tela y yardas de cada defecto. Si la reposición ya
  // estaba autorizada, descuenta el papel del rollo en el acto.
  // Con `motivo` es una CORRECCIÓN (Auditoría y Administración): sobre lo que ya tiene consumo y
  // sigue en validación, sin devolverlo. El motivo queda en la línea de tiempo.
  asignarConsumo: (items: { idReposicion: number; defectos: ConsumoDefectoBody[] }[], motivo?: string) =>
    apiFetch<ResultadoLote>('/costeo/reposiciones/asignar-consumo', {
      method: 'POST',
      body: JSON.stringify({ items, ...(motivo ? { motivo } : {}) }),
    }),
  // Se registró con validaciones pero debía ir sin ellas: descuenta y copia a Sheets en el acto.
  pasarSinValidacion: (idReposicion: number, body: { motivo: string; defectos?: ConsumoDefectoBody[] }) =>
    apiFetch<{ idReposicion: number; descontada: boolean }>(
      `/costeo/reposiciones/${idReposicion}/pasar-sin-validacion`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  // Modo transitorio sin validaciones.
  configuracion: () => apiFetch<ConfiguracionReposiciones>('/costeo/reposiciones/configuracion'),
  configurar: (sinValidacion: boolean) =>
    apiFetch<ConfiguracionReposiciones>('/costeo/reposiciones/configuracion', {
      method: 'PATCH',
      body: JSON.stringify({ sinValidacion }),
    }),
  autorizarDirecto: (ids: number[]) =>
    apiFetch<ResultadoLote>('/costeo/reposiciones/autorizar-directo', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  devolver: (ids: number[], paso: number, motivo: string) =>
    apiFetch<ResultadoLote>('/costeo/reposiciones/devolver', {
      method: 'POST',
      body: JSON.stringify({ ids, paso, motivo }),
    }),
  imprimirRequisiciones: (ids: number[], talonarios?: { idReposicion: number; numeroTalonario: string }[]) =>
    apiFetch<{ reposiciones: ReposicionParaImprimir[]; fallidas: FallaLote[] }>(
      '/costeo/reposiciones/requisiciones/imprimir',
      { method: 'POST', body: JSON.stringify({ ids, ...(talonarios?.length ? { talonarios } : {}) }) },
    ),
  // Confirmar que las requisiciones numeradas salieron impresas: recién ahí pasan a bodega.
  confirmarImpresion: (ids: number[]) =>
    apiFetch<ResultadoLote>('/costeo/reposiciones/requisiciones/confirmar-impresion', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  // Anotar o corregir el talonario de una requisición ya numerada (quien imprime, o un administrador).
  editarTalonario: (idReposicion: number, numeroTalonario: string) =>
    apiFetch<{ numeroTalonario: string; modificado: boolean }>(`/costeo/reposiciones/${idReposicion}/talonario`, {
      method: 'PATCH',
      body: JSON.stringify({ numeroTalonario }),
    }),
  // Bodega: dejar lista la requisición (avisa a quien la pidió) y marcar la entrega.
  preparar: (ids: number[]) =>
    apiFetch<ResultadoLote>('/costeo/reposiciones/requisiciones/preparar', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  entregar: (items: { idReposicion: number; recibidoPor?: string; comentario?: string }[]) =>
    apiFetch<ResultadoLote>('/costeo/reposiciones/requisiciones/entregar', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  // Cortes y semáforo (costeo.reposicion.configurar). Los cortes se mandan completos.
  guardarCortes: (cortes: CorteConfig[]) =>
    apiFetch<ConfiguracionReposiciones>('/costeo/reposiciones/configuracion/cortes', {
      method: 'PUT',
      body: JSON.stringify({ cortes }),
    }),
  guardarSemaforo: (semaforo: SemaforoConfig) =>
    apiFetch<ConfiguracionReposiciones>('/costeo/reposiciones/configuracion/semaforo', {
      method: 'PATCH',
      body: JSON.stringify(semaforo),
    }),
  metricas: (desde?: string, hasta?: string) =>
    apiFetch<MetricasReposiciones>(`/costeo/reposiciones/metricas?${qs({ desde, hasta })}`),
  exportarMetricas: (desde?: string, hasta?: string) =>
    descargarArchivo(`/costeo/reposiciones/metricas/exportar?${qs({ desde, hasta })}`, `reposiciones-tiempos-${hoyGT()}.xlsx`),
}

export interface FiltrosSeguimiento {
  estado?: string
  paso?: number
  soloMias?: boolean
  porValidar?: boolean
  /** La cola del equipo de impresión: papel todavía sin descontar. */
  porAsignar?: boolean
  /** Corte asignado: día `aaaa-mm-dd` y, opcionalmente, su hora `HH:MM`. */
  corteDia?: string
  corteHora?: string
  /** `con` = pasó por las validaciones; `sin` = se autorizó al registrarla. */
  ruta?: 'con' | 'sin'
  codigoOp?: string
  idCreador?: number
  idDefecto?: number
  idDepartamento?: number
  /** Planta de origen (DT1 / DT2). */
  idArea?: number
  /** Solo las que no tienen área (anteriores al campo). Gana sobre `idArea`. */
  sinArea?: boolean
  tipo?: string
  idImpresora?: number
  producto?: string
  texto?: string
  campoFecha?: 'reposicion' | 'creacion'
  desde?: string
  hasta?: string
  pagina?: number
  porPagina?: number
}

/** Query string sin los vacíos (`undefined`, '' y `false`). */
function qs(f: object) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== false && v !== null) p.set(k, String(v))
  return p.toString()
}

function hoyGT() {
  return new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
}
