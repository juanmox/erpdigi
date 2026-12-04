import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/features/auth/auth-context'
import { ApiError } from '@/lib/api'
import { avisarExito } from '@/lib/avisos'
import { costeoReposicionesApi } from '../api'
import type { FilaSeguimiento, Reposicion } from '../types'

const SELECT = 'h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-ink'

interface Props {
  fila: FilaSeguimiento | null
  onCerrar: () => void
  onGuardada: () => void
}

/**
 * Corrección de datos por un administrador: solo lo que no mueve papel ni tela. Para
 * yardas, prendas u OP se anula y se registra de nuevo.
 */
export function ModalEditarDatos({ fila, onCerrar, onGuardada }: Props) {
  const { data: reposicion, error } = useQuery({
    queryKey: ['costeo-reposiciones', 'obtener', fila?.idReposicion],
    queryFn: () => costeoReposicionesApi.obtener(fila!.idReposicion),
    enabled: !!fila,
    // El formulario se arma con lo último guardado, no con una copia vieja.
    gcTime: 0,
  })

  return (
    <Dialog open={!!fila} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-lg overflow-y-auto">
        {fila && (
          <>
            <DialogHeader>
              <DialogTitle>Editar {fila.codigo}</DialogTitle>
              <DialogDescription>
                Solo los datos que no mueven papel ni tela. Para cambiar yardas, prendas u OP, anulala y registrala de nuevo.
              </DialogDescription>
            </DialogHeader>
            {fila.papelDescontado && (
              <Alert className="border-amber-500/40 bg-amber-500/10">
                <AlertDescription>
                  Ya se envió a Google Sheets y allá no cambia sola: corregí también esa fila a mano.
                </AlertDescription>
              </Alert>
            )}
            {error ? (
              <p className="text-sm text-destructive">No se pudo cargar la reposición.</p>
            ) : reposicion ? (
              <Formulario key={reposicion.idReposicion} reposicion={reposicion} codigo={fila.codigo} onCerrar={onCerrar} onGuardada={onGuardada} />
            ) : (
              <p className="text-sm text-ink-faint">Cargando…</p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Formulario({
  reposicion: r,
  codigo,
  onCerrar,
  onGuardada,
}: {
  reposicion: Reposicion
  codigo: string
  onCerrar: () => void
  onGuardada: () => void
}) {
  const { idEmpresa } = useAuth()
  const { data: areas } = useQuery({
    queryKey: ['costeo-reposiciones', 'areas', idEmpresa],
    queryFn: () => costeoReposicionesApi.areas(),
  })
  const { data: calandras } = useQuery({ queryKey: ['costeo-reposiciones', 'calandras'], queryFn: () => costeoReposicionesApi.calandras() })
  const { data: defectos } = useQuery({ queryKey: ['costeo-reposiciones', 'defectos'], queryFn: () => costeoReposicionesApi.defectos() })
  const { data: departamentos } = useQuery({
    queryKey: ['costeo-reposiciones', 'departamentos'],
    queryFn: () => costeoReposicionesApi.departamentos(),
  })

  const [idArea, setIdArea] = useState(r.area?.idArea ?? null)
  const [idCalandra, setIdCalandra] = useState(r.calandra ? String(r.calandra.idCalandra) : '')
  const [bodegaSac, setBodegaSac] = useState(r.bodegaSac ?? '')
  const [comentario, setComentario] = useState(r.comentario ?? '')
  const [lineas, setLineas] = useState(() =>
    r.defectos.map((d) => ({
      idReposicionDefecto: d.idReposicionDefecto,
      idDefecto: d.defecto.idDefecto,
      idDepartamento: d.departamento.idDepartamento,
      // Lo actual, por si ya está retirado y no viene en los catálogos.
      defecto: d.defecto,
      departamento: d.departamento,
    })),
  )
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cambiar = (i: number, cambio: { idDefecto?: number; idDepartamento?: number }) =>
    setLineas((l) => l.map((x, j) => (j === i ? { ...x, ...cambio } : x)))

  async function guardar() {
    if (motivo.trim().length < 5) {
      setError('Explicá en pocas palabras por qué se edita.')
      return
    }
    setGuardando(true)
    setError(null)
    try {
      await costeoReposicionesApi.editarDatos(r.idReposicion, {
        motivo: motivo.trim(),
        idArea: idArea ?? undefined,
        idCalandra: idCalandra ? Number(idCalandra) : undefined,
        bodegaSac: bodegaSac.trim() || undefined,
        comentario: comentario.trim() || undefined,
        defectos: lineas.map(({ idReposicionDefecto, idDefecto, idDepartamento }) => ({ idReposicionDefecto, idDefecto, idDepartamento })),
      })
      avisarExito(`Reposición ${codigo} actualizada.`)
      onGuardada()
      onCerrar()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo guardar')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      {!!areas?.length && (
        <div>
          <Label className="mb-1 block text-xs">Planta</Label>
          <div className="flex gap-2" role="group" aria-label="Planta">
            {areas.map((a) => (
              <Button
                key={a.idArea}
                type="button"
                variant={idArea === a.idArea ? 'default' : 'outline'}
                aria-pressed={idArea === a.idArea}
                title={a.nombre}
                className="min-w-20"
                onClick={() => setIdArea(a.idArea)}
              >
                {a.codigo}
              </Button>
            ))}
          </div>
        </div>
      )}
      {lineas.map((l, i) => (
        <div key={l.idReposicionDefecto} className="grid gap-2 rounded-md border p-2 sm:grid-cols-2">
          <label className="min-w-0 text-xs">
            Defecto{lineas.length > 1 ? ` ${i + 1}` : ''}
            <select className={SELECT} value={l.idDefecto} onChange={(e) => cambiar(i, { idDefecto: Number(e.target.value) })}>
              {!defectos?.some((d) => d.idDefecto === l.defecto.idDefecto) && <option value={l.defecto.idDefecto}>{l.defecto.nombre}</option>}
              {defectos?.map((d) => (
                <option key={d.idDefecto} value={d.idDefecto}>
                  {d.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 text-xs">
            Departamento
            <select className={SELECT} value={l.idDepartamento} onChange={(e) => cambiar(i, { idDepartamento: Number(e.target.value) })}>
              {!departamentos?.some((d) => d.idDepartamento === l.departamento.idDepartamento) && (
                <option value={l.departamento.idDepartamento}>{l.departamento.nombre}</option>
              )}
              {departamentos?.map((d) => (
                <option key={d.idDepartamento} value={d.idDepartamento}>
                  {d.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
      ))}
      <div className="grid gap-2 sm:grid-cols-2">
        {r.tipo === 'REIMPRESION' && (
          <label className="min-w-0 text-xs">
            Calandra
            <select className={SELECT} value={idCalandra} onChange={(e) => setIdCalandra(e.target.value)}>
              <option value="">Sin calandra</option>
              {r.calandra && !calandras?.some((c) => c.idCalandra === r.calandra!.idCalandra) && (
                <option value={r.calandra.idCalandra}>{r.calandra.codigo}</option>
              )}
              {calandras?.map((c) => (
                <option key={c.idCalandra} value={c.idCalandra}>
                  {c.codigo}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="min-w-0 text-xs">
          Bodega SAC
          <Input value={bodegaSac} maxLength={20} onChange={(e) => setBodegaSac(e.target.value)} />
        </label>
      </div>
      <label className="block text-xs">
        Comentario
        <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </label>
      <label className="block text-xs">
        Motivo de la edición (obligatorio)
        <Input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: era de la planta DT2" />
      </label>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button disabled={guardando} onClick={guardar}>
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </DialogFooter>
    </div>
  )
}
