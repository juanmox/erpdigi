import type { costeoRollosApi } from '@/features/costeo-rollos/api'

export type PanelRollos = Awaited<ReturnType<typeof costeoRollosApi.panel>>

/**
 * Consumo de UN defecto: impresora, tela y yardas de papel y de tela. Lo comparten el
 * formulario (ruta "sin validaciones") y los diálogos de Seguimiento (asignar consumos y
 * pasar a sin validaciones), para que las reglas y los controles sean los mismos.
 */
export interface ConsumoForm {
  idImpresora: string
  /** Alguien la eligió en ESTE defecto: ya no la pisa la que se elija en otro. */
  impresoraTocada: boolean
  idInsumoTela: string
  yardasPapel: string
  yardasTela: string
  /** Las yardas de tela igualan a las de papel hasta que alguien las edite. */
  telaTocada: boolean
}

export const consumoVacio = (): ConsumoForm => ({
  idImpresora: '',
  impresoraTocada: false,
  idInsumoTela: '',
  yardasPapel: '',
  yardasTela: '',
  telaTocada: false,
})

export const cantidadValida = (v: string) => v.trim() !== '' && Number(v) >= 0

/** Qué le falta a un defecto (lo mismo que exige el servidor), para decirlo antes de enviar. */
export function camposFaltantesConsumo(c: ConsumoForm): string[] {
  return [
    !c.idInsumoTela && 'la tela',
    !cantidadValida(c.yardasPapel) && 'las yardas de papel',
    !cantidadValida(c.yardasTela) && 'las yardas de tela',
    Number(c.yardasPapel) > 0 && !c.idImpresora && 'la impresora',
  ].filter((x): x is string => !!x)
}

/** Al menos un defecto tiene que haber gastado papel. */
export const algunDefectoConPapel = (forms: ConsumoForm[]) => forms.some((c) => Number(c.yardasPapel) > 0)

/** La impresora elegida en un defecto se copia a los que nadie tocó: lo normal es una sola. */
export function conImpresoraElegida(forms: ConsumoForm[], i: number, idImpresora: string): ConsumoForm[] {
  return forms.map((c, j) =>
    j === i ? { ...c, idImpresora, impresoraTocada: true } : c.impresoraTocada ? c : { ...c, idImpresora },
  )
}

/** El cuerpo que espera el servidor para un defecto. */
export function consumoParaEnviar(c: ConsumoForm) {
  return {
    idImpresora: c.idImpresora ? Number(c.idImpresora) : undefined,
    idInsumoTela: Number(c.idInsumoTela),
    yardasPapel: Number(c.yardasPapel),
    yardasTela: Number(c.yardasTela),
  }
}
