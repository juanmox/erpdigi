import { cantidadCorta } from '@/lib/cantidad-orden'
import type { EstadoBulto, ItemMes, Nivel } from './types'

type Unidad = ItemMes['unidad']

export const conUnidad = (cantidad: number, unidad: Unidad) => (unidad === 'yd' ? `${cantidad} yd` : String(cantidad))

/** Suma lo movido sin mezclar prendas con yardas de servicio. */
export function sumaTexto(partes: { cantidad: number; unidad: Unidad }[]): string {
  const de = (u: Unidad) => partes.filter((p) => p.unidad === u).reduce((s, p) => s + p.cantidad, 0)
  return cantidadCorta(de('pz'), de('yd'))
}

export const claveBulto = (idLinea: number, idBulto: number | null) => `${idLinea}:${idBulto ?? 'nuevo'}`

/** Fuera de ruta solo se mueve leyendo el bulto mismo, no desde la OP. */
export const sePuedeMarcar = (tipo: 'OP' | 'BULTO', nivel: Nivel) =>
  nivel !== 'BLOQUEADO' && !(tipo === 'OP' && nivel === 'FUERA_RUTA')

/**
 * Un identificador de lectura. `crypto.randomUUID` solo existe en contextos
 * seguros, y por `http://192.168.2.13` no lo es: `getRandomValues` sí está.
 */
export function nuevoIdLectura(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export const ETIQUETA_ESTADO: Record<EstadoBulto, string> = {
  POR_INICIAR: 'Por iniciar',
  EN_PROCESO: 'En',
  TERMINADO: 'Salió de',
  EXPORTADO: 'Despachado',
  UNIDO: 'Unido',
  ANULADO: 'Anulado',
}

export function estadoTexto(estado: EstadoBulto, estacion: string | null, pista: 'PRINCIPAL' | 'CORTE' = 'PRINCIPAL'): string {
  // La tela que sale de Corte no "va en tránsito": su pista termina ahí.
  if (estado === 'TERMINADO' && pista === 'CORTE') return `Terminó en ${estacion ?? '—'}`
  if (estado === 'TERMINADO') return `En tránsito (salió de ${estacion ?? '—'})`
  if (estado === 'EN_PROCESO') return `${ETIQUETA_ESTADO[estado]} ${estacion ?? '—'}`
  return ETIQUETA_ESTADO[estado]
}

export function tallasTexto(item: Pick<ItemMes, 'tallas' | 'unidad'>): string {
  if (item.unidad === 'yd') return `${item.tallas.reduce((s, t) => s + t.cantidad, 0)} yd`
  return item.tallas.map((t) => `${t.talla} ${t.cantidad}`).join(' · ') || 'sin tallas'
}

/** "S×10 · M×5 · L×10", y lo que no se sabe de qué talla es. */
export function tallasResumen(g: { porTalla: { talla: string; cantidad: number }[]; sinDesglose: number }): string {
  const partes = g.porTalla.map((t) => `${t.talla}×${t.cantidad}`)
  if (g.sinDesglose > 0) partes.push(`sin desglose×${g.sinDesglose}`)
  return partes.join(' · ')
}

/** Una columna `date` (sin hora): reordenar el texto, sin pasar por `Date`. */
export function dia(iso: string | null): string {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

const GT = { timeZone: 'America/Guatemala' } as const

export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString('es-GT', {
    ...GT,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function haceCuanto(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `hace ${h} h`
  return `hace ${Math.floor(h / 24)} días`
}

/** Días de hoy (Guatemala) a una fecha `date`. Negativo: ya pasó. */
export function diasHasta(iso: string): number {
  const hoy = new Date().toLocaleDateString('en-CA', GT)
  return Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(hoy)) / 86_400_000)
}

/** Para preferencias del equipo; el almacenamiento puede no estar. */
export function leerPreferencia(clave: string): string | null {
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}

export function guardarPreferencia(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor)
  } catch {
    // Sin almacenamiento solo se pierde la preferencia.
  }
}

/** Pitido y vibración: en planta no siempre se mira la pantalla. */
let audio: AudioContext | null = null
/** En un teléfono el audio solo arranca desde un toque: se llama al tocar. */
export function prepararSonido() {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    // Sin audio queda la señal en pantalla.
  }
}

export function sonar(tipo: 'bien' | 'aviso' | 'mal') {
  try {
    prepararSonido()
    if (!audio) return
    const tonos = { bien: [[880, 0]], aviso: [[520, 0], [520, 0.18]], mal: [[200, 0], [160, 0.22]] }[tipo]
    for (const [hz, cuando] of tonos) {
      const osc = audio.createOscillator()
      const vol = audio.createGain()
      osc.type = tipo === 'mal' ? 'square' : 'sine'
      osc.frequency.value = hz
      vol.gain.value = 0.15
      osc.connect(vol).connect(audio.destination)
      const t = audio.currentTime + cuando
      osc.start(t)
      osc.stop(t + (tipo === 'mal' ? 0.2 : 0.12))
    }
  } catch {
    // Sin audio queda la señal en pantalla.
  }
  navigator.vibrate?.(tipo === 'bien' ? 60 : tipo === 'aviso' ? [80, 60, 80] : [200, 80, 200])
}

export const ubicacionTexto = (u: { rack: string; nivel: number }) => `Rack ${u.rack}, nivel ${u.nivel}`

/** "Tote", "Unipack" o "Rollo". */
export const nombreTipoContenedor = (tipo: string) => (tipo === 'ROLLO' ? 'Rollo' : tipo === 'UNIPACK' ? 'Unipack' : 'Tote')
