import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api'
import { avisarExito } from '@/lib/avisos'
import { etiquetaItem, resumirPrendas } from '@/lib/prendas'
import { costeoReposicionesApi } from '../api'
import { CamposConsumo } from '../components/campos-consumo'
import {
  algunDefectoConPapel,
  camposFaltantesConsumo,
  conImpresoraElegida,
  consumoParaEnviar,
  type ConsumoForm,
  type PanelRollos,
} from '../components/consumo-form'
import type { FilaSeguimiento } from '../types'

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

/** Lo mismo que exige el servidor, para decirlo antes de enviar. */
function loQueFalta(forms: ConsumoForm[]): string[] {
  const faltan: string[] = []
  forms.forEach((c, i) => {
    const campos = camposFaltantesConsumo(c)
    if (campos.length > 0) faltan.push(`Defecto ${i + 1}: falta ${campos.join(', ')}.`)
  })
  if (faltan.length === 0 && !algunDefectoConPapel(forms))
    faltan.push('Al menos un defecto tiene que haber gastado papel.')
  return faltan
}

/**
 * - `asignar`: el equipo de impresión carga impresora, tela y yardas de cada defecto, de una
 *   reposición a la vez (con varias seleccionadas se recorren en orden).
 * - `sinValidacion`: una reposición registrada CON validaciones que debía ir sin ellas. Los
 *   mismos consumos, más el motivo; al guardar se autoriza, descuenta el papel y copia a
 *   Sheets en el acto.
 * - `corregirConsumo`: Auditoría o Administración corrigen el consumo ya cargado de una reposición
 *   que sigue en validación, SIN devolverla: las validaciones hechas siguen valiendo. Con motivo.
 */
export type ModoDialogoConsumo = 'asignar' | 'sinValidacion' | 'corregirConsumo'

export function DialogoConsumo({
  filas,
  panelRollos,
  modo = 'asignar',
  onCerrar,
}: {
  /** Las elegidas al abrir; el diálogo trabaja sobre esta foto. */
  filas: FilaSeguimiento[]
  panelRollos: PanelRollos | undefined
  modo?: ModoDialogoConsumo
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
          modo={modo}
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
  modo,
  posicion,
  hayMas,
  panelRollos,
  onSiguiente,
  onCerrar,
}: {
  fila: FilaSeguimiento
  modo: ModoDialogoConsumo
  posicion: string | null
  hayMas: boolean
  panelRollos: PanelRollos | undefined
  onSiguiente: () => void
  onCerrar: () => void
}) {
  const qc = useQueryClient()
  const sinValidar = modo === 'sinValidacion'
  const corregir = modo === 'corregirConsumo'
  // En estos dos modos el motivo es obligatorio y queda en la línea de tiempo.
  const pideMotivo = sinValidar || corregir
  // Una reposición de materiales no lleva papel ni tela: solo se pasa de ruta.
  const conConsumo = fila.tipo === 'REIMPRESION'
  const [forms, setForms] = useState(() => formularioDe(fila))
  const [motivo, setMotivo] = useState('')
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

  function elegirImpresora(i: number, idImpresora: string) {
    setForms((prev) => conImpresoraElegida(prev, i, idImpresora))
    setErrores([])
  }

  async function guardar() {
    const faltan = [
      ...(conConsumo ? loQueFalta(forms) : []),
      ...(pideMotivo && motivo.trim().length < 3 ? ['Escribí el motivo (mínimo 3 letras).'] : []),
    ]
    if (faltan.length > 0) {
      setErrores(faltan)
      return
    }
    setGuardando(true)
    setErrores([])
    const defectos = forms.map((c, i) => ({
      idReposicionDefecto: fila.defectos[i].idReposicionDefecto,
      ...consumoParaEnviar(c),
    }))
    try {
      if (sinValidar) {
        await costeoReposicionesApi.pasarSinValidacion(fila.idReposicion, {
          motivo: motivo.trim(),
          defectos: conConsumo ? defectos : undefined,
        })
        avisarExito(`${fila.codigo}: pasada a sin validaciones.`)
      } else {
        const res = await costeoReposicionesApi.asignarConsumo(
          [{ idReposicion: fila.idReposicion, defectos }],
          corregir ? motivo.trim() : undefined,
        )
        if (res.fallidas.length > 0) {
          setErrores(res.fallidas.map((f) => f.motivo))
          return
        }
        avisarExito(corregir ? `${fila.codigo}: consumo corregido.` : `${fila.codigo}: consumos asignados.`)
      }
      qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
      qc.invalidateQueries({ queryKey: ['costeo-rollos'] })
      onSiguiente()
    } catch (e) {
      setErrores([e instanceof ApiError ? e.message : 'No se pudo guardar'])
    } finally {
      setGuardando(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-baseline gap-2">
          <span className="font-mono">{fila.codigo}</span>
          {sinValidar && <span className="text-sm font-normal text-ink-muted">· pasar a sin validaciones</span>}
          {corregir && <span className="text-sm font-normal text-ink-muted">· corregir consumo</span>}
          {posicion && <span className="text-xs font-normal text-ink-faint">{posicion}</span>}
        </DialogTitle>
        <DialogDescription>
          {fila.cliente ?? '—'}
          {fila.area ? ` · ${fila.area}` : ''}
          {fila.comentario ? ` · ${fila.comentario}` : ''}
        </DialogDescription>
      </DialogHeader>

      {sinValidar && (
        <Alert className="border-amber-500/40 bg-amber-500/10">
          <AlertDescription>
            Se registró <b>con validaciones</b>. Al guardar se autoriza de una vez
            {conConsumo ? ', el papel sale del rollo montado ahora y se copia a Google Sheets' : ''}. Eso <b>no se
            puede deshacer</b> desde acá: si algo sale mal se corrige anulando la reposición.
          </AlertDescription>
        </Alert>
      )}

      {corregir && (
        <Alert className="border-sky-500/40 bg-sky-500/10">
          <AlertDescription>
            La reposición <b>no se devuelve</b>: sigue en el paso donde está y las validaciones ya hechas siguen
            valiendo. El cambio queda en su línea de tiempo con tu nombre y el motivo.
          </AlertDescription>
        </Alert>
      )}

      {conConsumo && (
        <div className="space-y-3">
          {fila.defectos.map((d, i) => {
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
            return (
              <fieldset key={d.idReposicionDefecto} className="min-w-0 space-y-2 rounded-md border p-3">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {d.orden}. {d.defecto} <span className="font-normal text-ink-faint">· {d.departamento}</span>
                  </p>
                  {prendas && <p className="text-xs break-words text-ink-muted">{prendas}</p>}
                </div>
                <CamposConsumo
                  idBase={`consumo-${d.idReposicionDefecto}`}
                  valor={forms[i]}
                  onCambiar={(parche) => cambiar(i, parche)}
                  onElegirImpresora={(v) => elegirImpresora(i, v)}
                  panelRollos={panelRollos}
                  telas={telas}
                />
              </fieldset>
            )
          })}
        </div>
      )}

      {pideMotivo && (
        <div>
          <Label htmlFor="motivo-sin-validacion" className="mb-1 block text-xs">
            Motivo
          </Label>
          <Textarea
            id="motivo-sin-validacion"
            value={motivo}
            rows={2}
            maxLength={1000}
            placeholder={corregir ? 'Qué estaba mal en el consumo y por qué cambia' : 'Por qué se pasa a sin validaciones'}
            onChange={(e) => {
              setMotivo(e.target.value)
              setErrores([])
            }}
          />
        </div>
      )}

      {conConsumo && !panelRollos && <p className="text-xs text-ink-faint">No se pudo cargar la lista de impresoras.</p>}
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
          {guardando
            ? 'Guardando…'
            : sinValidar
              ? 'Pasar a sin validaciones'
              : corregir
                ? 'Guardar corrección'
                : hayMas
                  ? 'Guardar y siguiente'
                  : 'Guardar'}
        </Button>
      </DialogFooter>
    </>
  )
}
