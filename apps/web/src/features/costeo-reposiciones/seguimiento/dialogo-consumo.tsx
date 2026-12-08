import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { costeoRollosApi } from '@/features/costeo-rollos/api'
import { ApiError } from '@/lib/api'
import { avisarExito } from '@/lib/avisos'
import { etiquetaItem, resumirPrendas } from '@/lib/prendas'
import { costeoReposicionesApi } from '../api'
import type { FilaSeguimiento } from '../types'

type PanelRollos = Awaited<ReturnType<typeof costeoRollosApi.panel>>

interface ConsumoForm {
  idImpresora: string
  /** Alguien la eligió en ESTE defecto: ya no la pisa la que se elija en otro. */
  impresoraTocada: boolean
  idInsumoTela: string
  yardasPapel: string
  yardasTela: string
  /** Las yardas de tela igualan a las de papel hasta que alguien las edite. */
  telaTocada: boolean
}

const numero = (n: number) => (n > 0 ? String(n) : '')

function formularioDe(f: FilaSeguimiento): ConsumoForm[] {
  // Con consumos ya cargados (corregir antes de que salga el papel) se parte de ellos.
  const cargado = !f.faltaConsumo
  return f.defectos.map((d) => ({
    idImpresora: d.idImpresora ? String(d.idImpresora) : '',
    impresoraTocada: !!d.idImpresora,
    idInsumoTela: d.idInsumoTela ? String(d.idInsumoTela) : '',
    yardasPapel: cargado ? String(d.yardasPapel) : numero(d.yardasPapel),
    yardasTela: cargado ? String(d.yardasTela) : numero(d.yardasTela),
    telaTocada: cargado,
  }))
}

const cantidadValida = (v: string) => v.trim() !== '' && Number(v) >= 0

/** Lo mismo que exige el servidor, para decirlo antes de enviar. */
function loQueFalta(forms: ConsumoForm[]): string[] {
  const faltan: string[] = []
  forms.forEach((c, i) => {
    const campos = [
      !c.idInsumoTela && 'la tela',
      !cantidadValida(c.yardasPapel) && 'las yardas de papel',
      !cantidadValida(c.yardasTela) && 'las yardas de tela',
      Number(c.yardasPapel) > 0 && !c.idImpresora && 'la impresora',
    ].filter((x): x is string => !!x)
    if (campos.length > 0) faltan.push(`Defecto ${i + 1}: falta ${campos.join(', ')}.`)
  })
  if (faltan.length === 0 && !forms.some((c) => Number(c.yardasPapel) > 0))
    faltan.push('Al menos un defecto tiene que haber gastado papel.')
  return faltan
}

/**
 * Impresora, tela y yardas de cada defecto, de una reposición a la vez. Con varias
 * seleccionadas se recorren en orden: guardar pasa a la siguiente.
 */
export function DialogoConsumo({
  filas,
  panelRollos,
  onCerrar,
}: {
  /** Las elegidas al abrir; el diálogo trabaja sobre esta foto. */
  filas: FilaSeguimiento[]
  panelRollos: PanelRollos | undefined
  onCerrar: () => void
}) {
  const [indice, setIndice] = useState(0)
  const fila = filas[indice]
  if (!fila) return null
  const siguiente = () => (indice + 1 < filas.length ? setIndice(indice + 1) : onCerrar())
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-2xl overflow-y-auto">
        {/* `key`: cada reposición arranca con su propio formulario. */}
        <Formulario
          key={fila.idReposicion}
          fila={fila}
          posicion={filas.length > 1 ? `${indice + 1} de ${filas.length}` : null}
          hayMas={indice + 1 < filas.length}
          panelRollos={panelRollos}
          onSiguiente={siguiente}
          onCerrar={onCerrar}
        />
      </DialogContent>
    </Dialog>
  )
}

function Formulario({
  fila,
  posicion,
  hayMas,
  panelRollos,
  onSiguiente,
  onCerrar,
}: {
  fila: FilaSeguimiento
  posicion: string | null
  hayMas: boolean
  panelRollos: PanelRollos | undefined
  onSiguiente: () => void
  onCerrar: () => void
}) {
  const qc = useQueryClient()
  const [forms, setForms] = useState(() => formularioDe(fila))
  const [errores, setErrores] = useState<string[]>([])
  const [guardando, setGuardando] = useState(false)
  const { data: telas } = useQuery({
    queryKey: ['costeo-reposiciones', 'telas'],
    queryFn: () => costeoReposicionesApi.telas(),
  })

  function cambiar(i: number, parche: Partial<ConsumoForm>) {
    setForms((prev) => prev.map((c, j) => (j === i ? { ...c, ...parche } : c)))
    setErrores([])
  }

  // La impresora elegida se copia a los demás defectos que nadie tocó: lo normal es que
  // toda la reposición salga de la misma.
  function elegirImpresora(i: number, idImpresora: string) {
    setForms((prev) =>
      prev.map((c, j) =>
        j === i ? { ...c, idImpresora, impresoraTocada: true } : c.impresoraTocada ? c : { ...c, idImpresora },
      ),
    )
    setErrores([])
  }

  async function guardar() {
    const faltan = loQueFalta(forms)
    if (faltan.length > 0) {
      setErrores(faltan)
      return
    }
    setGuardando(true)
    setErrores([])
    try {
      const res = await costeoReposicionesApi.asignarConsumo([
        {
          idReposicion: fila.idReposicion,
          defectos: forms.map((c, i) => ({
            idReposicionDefecto: fila.defectos[i].idReposicionDefecto,
            idImpresora: c.idImpresora ? Number(c.idImpresora) : undefined,
            idInsumoTela: Number(c.idInsumoTela),
            yardasPapel: Number(c.yardasPapel),
            yardasTela: Number(c.yardasTela),
          })),
        },
      ])
      if (res.fallidas.length > 0) {
        setErrores(res.fallidas.map((f) => f.motivo))
        return
      }
      avisarExito(`${fila.codigo}: consumos asignados.`)
      qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
      qc.invalidateQueries({ queryKey: ['costeo-rollos'] })
      onSiguiente()
    } catch (e) {
      setErrores([e instanceof ApiError ? e.message : 'No se pudieron guardar los consumos'])
    } finally {
      setGuardando(false)
    }
  }

  const sinRollo = (idImpresora: string) =>
    !!idImpresora && !!panelRollos && !panelRollos.find((p) => String(p.impresora.idImpresora) === idImpresora)?.montaje

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-baseline gap-2">
          <span className="font-mono">{fila.codigo}</span>
          {posicion && <span className="text-xs font-normal text-ink-faint">{posicion}</span>}
        </DialogTitle>
        <DialogDescription>
          {fila.cliente ?? '—'}
          {fila.area ? ` · ${fila.area}` : ''}
          {fila.comentario ? ` · ${fila.comentario}` : ''}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-3">
        {fila.defectos.map((d, i) => {
          const c = forms[i]
          const prendas = resumirPrendas(
            fila.prendas
              .filter((p) => p.idReposicionDefecto === d.idReposicionDefecto)
              .map((p) => ({
                producto: etiquetaItem(p.producto, p.item),
                talla: p.talla,
                pieza: p.pieza,
                cantidad: p.cantidad,
              })),
          )
          const id = (campo: string) => `consumo-${d.idReposicionDefecto}-${campo}`
          return (
            <fieldset key={d.idReposicionDefecto} className="min-w-0 space-y-2 rounded-md border p-3">
              <div>
                <p className="text-sm font-semibold text-ink">
                  {d.orden}. {d.defecto} <span className="font-normal text-ink-faint">· {d.departamento}</span>
                </p>
                {prendas && <p className="text-xs break-words text-ink-muted">{prendas}</p>}
              </div>
              <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <div>
                  <Label htmlFor={id('impresora')} className="mb-1 block text-xs">
                    Impresora
                  </Label>
                  <Select value={c.idImpresora} onValueChange={(v) => elegirImpresora(i, v)}>
                    <SelectTrigger id={id('impresora')} className="w-full">
                      <SelectValue placeholder="Seleccionar…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(panelRollos ?? []).map((p) => (
                        <SelectItem key={p.impresora.idImpresora} value={String(p.impresora.idImpresora)}>
                          {p.impresora.codigo}
                          {!p.montaje && ' · sin rollo'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0">
                  <Label htmlFor={id('tela')} className="mb-1 block text-xs">
                    Tela
                  </Label>
                  <Select value={c.idInsumoTela} onValueChange={(v) => cambiar(i, { idInsumoTela: v })}>
                    <SelectTrigger id={id('tela')} className="w-full min-w-0">
                      <SelectValue placeholder="Seleccionar…" />
                    </SelectTrigger>
                    <SelectContent>
                      {telas?.map((t) => (
                        <SelectItem key={t.idInsumo} value={String(t.idInsumo)}>
                          {t.codigo} - {t.descripcion}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor={id('papel')} className="mb-1 block text-xs">
                    Yardas papel
                  </Label>
                  <Input
                    id={id('papel')}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={c.yardasPapel}
                    onChange={(e) =>
                      cambiar(i, {
                        yardasPapel: e.target.value,
                        yardasTela: c.telaTocada ? c.yardasTela : e.target.value,
                      })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor={id('yardasTela')} className="mb-1 block text-xs">
                    Yardas tela
                  </Label>
                  <Input
                    id={id('yardasTela')}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={c.yardasTela}
                    onChange={(e) => cambiar(i, { yardasTela: e.target.value, telaTocada: true })}
                  />
                </div>
              </div>
              {sinRollo(c.idImpresora) && (
                <p className="text-xs text-amber-700 dark:text-amber-400">Esa impresora no tiene rollo montado ahora.</p>
              )}
            </fieldset>
          )
        })}
      </div>

      {!panelRollos && <p className="text-xs text-ink-faint">No se pudo cargar la lista de impresoras.</p>}
      {errores.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            {errores.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
          Cerrar
        </Button>
        {hayMas && (
          <Button variant="outline" onClick={onSiguiente} disabled={guardando}>
            Saltar
          </Button>
        )}
        <Button onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : hayMas ? 'Guardar y siguiente' : 'Guardar'}
        </Button>
      </DialogFooter>
    </>
  )
}
