/**
 * Colores del Dashboard Prod. Los de estado son los de la paleta de estado del
 * proyecto (nunca se reusan para "una serie más") y siempre van con texto: el
 * color solo nunca dice nada. La intensidad de las matrices es una sola rampa
 * azul (de claro a oscuro), validada con el validador de paletas.
 */
export const COLOR = {
  bien: '#0aac23',
  alerta: '#fbb315',
  grave: '#f18a59',
  critico: '#dc3c3d',
  azul: '#519ced',
  azulClaro: '#84b9f3',
  gris: '#9aa3b2',
} as const

/** Rampa secuencial azul (100 → 650) con el color de texto que contrasta con cada paso. */
export const RAMPA: { fondo: string; texto: string }[] = [
  { fondo: '#cce3fd', texto: '#0e3d7e' },
  { fondo: '#9dc8f7', texto: '#0e3d7e' },
  { fondo: '#6aabf1', texto: '#0b2d5e' },
  { fondo: '#257de0', texto: '#ffffff' },
  { fondo: '#1757ac', texto: '#ffffff' },
  { fondo: '#0f4a96', texto: '#ffffff' },
]

/** Un valor contra el máximo de la matriz: 0 queda sin color; el resto, de claro a oscuro. */
export function intensidad(valor: number, maximo: number): { fondo: string; texto: string } | null {
  if (valor <= 0 || maximo <= 0) return null
  const i = Math.min(RAMPA.length - 1, Math.floor((valor / maximo) * RAMPA.length - 1e-9))
  return RAMPA[Math.max(0, i)]
}

export const numero = (v: number) => v.toLocaleString('es-GT')

const DIAS = ['D', 'L', 'M', 'M', 'J', 'V', 'S']

/** `2026-12-17` → `J 17`, sin pasar por `Date` local (un día calendario no tiene huso). */
export function diaCorto(iso: string): { letra: string; numero: string } {
  const [a, m, d] = iso.split('-').map(Number)
  return { letra: DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()], numero: String(d) }
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export function diaLargo(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return `${d} ${MESES[m - 1]} ${a}`
}
export function diaMes(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MESES[m - 1]}`
}

export function textoDias(dias: number): { texto: string; clase: string } {
  if (dias < 0) return { texto: `Vencida hace ${-dias} d`, clase: 'font-semibold text-red-600' }
  if (dias === 0) return { texto: 'Vence hoy', clase: 'font-semibold text-orange-600' }
  return { texto: `En ${dias} d`, clase: dias <= 3 ? 'text-amber-700' : 'text-ink-muted' }
}
