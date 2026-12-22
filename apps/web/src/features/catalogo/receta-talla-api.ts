import { apiFetch, descargarArchivo } from '@/lib/api'

export interface ValorTalla {
  consumo: number
  estado: 'SUGERIDO' | 'VALIDADO'
  origen: string
}

export interface TallaMatriz {
  idTalla: number
  nombre: string
  esBase: boolean
  estado: 'LIBERADA' | 'REABIERTA' | 'PENDIENTE'
  sugeridos: number
  sinValor: number
  liberadaPor: string | null
  motivoLiberacion: string | null
  motivoReapertura: string | null
  ydPapel: number
  ydLiberada: number | null
  ydEstandar: number | null
  desvio: number | null
  costo: number
  bloqueos: string[]
  advertencias: string[]
}

export interface LineaMatriz {
  idLinea: number
  codigo: string
  descripcion: string
  categoria: string
  unidad: string
  area: string | null
  consumoBase: number
  varia: boolean
  esPapelRollo: boolean
  valores: Record<string, ValorTalla | null>
}

export interface MatrizReceta {
  idDesarrollo: number
  codigo: string
  descripcion: string
  producto: string | null
  idTallaBase: number | null
  tallas: TallaMatriz[]
  lineas: LineaMatriz[]
  catalogoTallas: { idTalla: number; nombre: string; orden: number; grupo: string | null }[]
}

export interface RecetaPendiente {
  idDesarrollo: number
  codigo: string
  descripcion: string
  producto: string | null
  tallaBase: string | null
  piezas: number
  tallas: number
  porLlenar: number
  porRevisar: number
  liberadas: number
  tienePapel: boolean
}

export interface ResumenPrellenado {
  recetas: number
  lineas: number
  valores: number
  sinReferencia: number
  sinTallaBase: string[]
  sinCorrido: string[]
}

export interface PreviewEtiquetas {
  familias: { familia: string; tallas: string[]; sinEtiqueta: string[] }[]
  unaSola: string[]
  costos: { talla: string; esBase: boolean; antes: number; despues: number }[]
  liberadas: string[]
  sinTallaBase: boolean
}

export interface FilaImportTalla {
  fila: number
  desarrollo: string
  insumo: string
  area: string | null
  error: string | null
  avisos: string[]
  cambios: { talla: string; antes: number | null; despues: number }[]
  validados: number
  idDesarrollo: number | null
  idLinea: number | null
  valores: { idTalla: number; consumo: number }[]
  revisado: boolean
}

const BASE = '/recetas/receta-talla'
const json = (method: string, body?: unknown) => ({ method, body: body ? JSON.stringify(body) : undefined })

export const recetaTallaApi = {
  matriz: (id: number) => apiFetch<MatrizReceta>(`${BASE}/${id}`),
  pendientes: () => apiFetch<RecetaPendiente[]>(`${BASE}/pendientes`),
  previewPrellenar: () => apiFetch<ResumenPrellenado>(`${BASE}/prellenar`),
  prellenar: () => apiFetch<ResumenPrellenado>(`${BASE}/prellenar`, json('POST')),
  corrido: (id: number, idsTalla: number[]) => apiFetch(`${BASE}/${id}/corrido`, json('PUT', { idsTalla })),
  varia: (id: number, idLinea: number, varia: boolean) =>
    apiFetch(`${BASE}/${id}/lineas/${idLinea}/varia`, json('PATCH', { varia })),
  valores: (id: number, valores: { idLinea: number; idTalla: number; consumo: number }[]) =>
    apiFetch(`${BASE}/${id}/valores`, json('PUT', { valores })),
  validar: (id: number, idTalla?: number) =>
    apiFetch<{ validados: number }>(`${BASE}/${id}/validar`, json('POST', { idTalla })),
  copiar: (id: number, codigoOrigen: string, completa: boolean) =>
    apiFetch<{ copiados: number; lineas: number; agregados: number; avisos: string[] }>(
      `${BASE}/${id}/copiar`,
      json('POST', { codigoOrigen, completa }),
    ),
  previewEtiquetas: (id: number) => apiFetch<PreviewEtiquetas>(`${BASE}/${id}/etiquetas`),
  aplicarEtiquetas: (id: number) => apiFetch(`${BASE}/${id}/etiquetas`, json('POST')),
  liberar: (id: number, idTalla: number, motivo?: string) =>
    apiFetch(`${BASE}/${id}/liberar`, json('POST', { idTalla, motivo })),
  reabrir: (id: number, idTalla: number, motivo: string) =>
    apiFetch(`${BASE}/${id}/reabrir`, json('POST', { idTalla, motivo })),
  exportar: (id?: number) =>
    descargarArchivo(
      id ? `${BASE}/excel?id=${id}` : `${BASE}/excel?soloPendientes=true&limite=100`,
      'recetas_por_talla.xlsx',
    ),
  previewImportar: async (archivo: File) =>
    (await apiFetch<{ filas: FilaImportTalla[] }>(`${BASE}/importar/preview`, { method: 'POST', body: archivo })).filas,
  aplicarImportar: (filas: FilaImportTalla[]) =>
    apiFetch<{ recetas: number; valores: number }>(
      `${BASE}/importar/aplicar`,
      json('POST', {
        filas: filas.map((f) => ({
          idDesarrollo: f.idDesarrollo,
          idLinea: f.idLinea,
          valores: f.valores,
          revisado: f.revisado,
        })),
      }),
    ),
}
