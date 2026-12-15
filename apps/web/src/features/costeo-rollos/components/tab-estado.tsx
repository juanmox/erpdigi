import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito } from '@/lib/avisos'
import { costeoRollosApi } from '../api'
import type { EstadoEditable, EstadoRollo, RolloParaEstado } from '../types'

const NOMBRE: Record<EstadoRollo, string> = {
  EN_BODEGA: 'En bodega',
  MONTADO: 'Montado',
  AGOTADO: 'Agotado',
  DESCARTADO: 'Descartado',
  CONSUMIDO_FUERA: 'Consumido fuera del ERP',
}

const EDITABLES: { estado: EstadoEditable; texto: string }[] = [
  { estado: 'EN_BODEGA', texto: 'Regresa a bodega' },
  { estado: 'AGOTADO', texto: 'Agotado' },
  { estado: 'DESCARTADO', texto: 'Descartado' },
]

const yd = (n: number | null) => (n == null ? '—' : n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })

/** Por qué un rollo no se cambia desde aquí, o null si sí se puede. */
function bloqueo(estado: EstadoRollo): string | null {
  if (estado === 'MONTADO') return 'Se elige al desmontarlo, en Montaje'
  if (estado === 'CONSUMIDO_FUERA') return 'Se revierte en Corregir ingreso'
  return null
}

function DialogoEstado({ rollo, onCerrar }: { rollo: RolloParaEstado; onCerrar: () => void }) {
  const qc = useQueryClient()
  const [estado, setEstado] = useState<EstadoEditable | null>(null)
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!estado) return
    setGuardando(true)
    try {
      await costeoRollosApi.cambiarEstado(rollo.idRolloPapel, estado, motivo.trim())
      avisarExito(`${rollo.codigo}: ${NOMBRE[estado].toLowerCase()}`)
      await qc.invalidateQueries({ queryKey: ['costeo-rollos'] })
      onCerrar()
    } catch (err) {
      avisarError(err instanceof ApiError ? err.message : 'No se pudo cambiar el estado')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !guardando && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-mono">{rollo.codigo}</DialogTitle>
          <DialogDescription>
            Hoy está <b>{NOMBRE[rollo.estado].toLowerCase()}</b> y según los consumos registrados le quedan {yd(rollo.yardasRestantes)} yd. No cambia ningún consumo.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="space-y-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Nuevo estado">
            {EDITABLES.filter((o) => o.estado !== rollo.estado).map((o) => (
              <Button key={o.estado} type="button" variant={estado === o.estado ? 'default' : 'outline'} aria-pressed={estado === o.estado} onClick={() => setEstado(o.estado)}>
                {o.texto}
              </Button>
            ))}
          </div>
          <div>
            <Label htmlFor="estado-motivo" className="mb-1 block text-xs">
              Por qué se corrige
            </Label>
            <Input id="estado-motivo" value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se marcó agotado por error" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!estado || motivo.trim().length < 3 || guardando}>
              {guardando ? 'Guardando…' : 'Cambiar estado'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Corregir el estado de un rollo, por ejemplo uno desmontado como Agotado que en
 * realidad regresaba a bodega. Queda en la bitácora con quién y por qué.
 */
export function TabEstado() {
  const [texto, setTexto] = useState('')
  const [buscado, setBuscado] = useState('')
  const [editando, setEditando] = useState<number | null>(null)
  const { data, isFetching, error } = useQuery({
    queryKey: ['costeo-rollos', 'estado', buscado],
    queryFn: () => costeoRollosApi.buscarParaEstado(buscado),
    enabled: buscado.length >= 2,
  })
  const rollos = data?.rollos ?? []
  const enEdicion = rollos.find((r) => r.idRolloPapel === editando)

  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setBuscado(texto.trim())
        }}
      >
        <div className="w-full sm:w-96">
          <Label htmlFor="estado-buscar" className="mb-1 block text-xs">
            Código del rollo o número de factura
          </Label>
          <Input id="estado-buscar" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="3636611969-60-59" autoComplete="off" />
        </div>
        <Button type="submit" disabled={texto.trim().length < 2}>
          <Search /> Buscar
        </Button>
      </form>

      {isFetching && <p className="text-sm text-ink-faint">Buscando…</p>}
      {error && <p className="text-sm text-red-600">{error instanceof ApiError ? error.message : 'No se pudo buscar'}</p>}
      {data && rollos.length === 0 && <p className="text-sm text-ink-faint">No hay ningún rollo con «{buscado}».</p>}

      {rollos.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {rollos.map((r) => (
            <li key={r.idRolloPapel} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm">
              <div className="min-w-0 flex-1 basis-56">
                <div className="font-mono font-semibold break-all text-ink">{r.codigo}</div>
                <div className="text-xs text-ink-muted">{r.tipoPapel}</div>
              </div>
              <Badge variant={r.estado === 'EN_BODEGA' ? 'default' : 'outline'}>{NOMBRE[r.estado]}</Badge>
              <div className="text-xs text-ink-muted tabular-nums">
                Quedan <b className="text-ink">{yd(r.yardasRestantes)}</b> de {yd(r.yardasIniciales)} yd
              </div>
              <div className="basis-40 text-xs text-ink-muted">
                {r.ultimoMontaje
                  ? `${r.ultimoMontaje.impresora} · ${r.ultimoMontaje.desmontadoEn ? `desmontado ${fecha(r.ultimoMontaje.desmontadoEn)}` : `montado ${fecha(r.ultimoMontaje.montadoEn)}`}`
                  : 'Nunca se montó'}
              </div>
              <div className="sm:w-60 sm:text-right">
                {bloqueo(r.estado) ? (
                  <span className="text-xs text-ink-faint">{bloqueo(r.estado)}</span>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setEditando(r.idRolloPapel)} aria-label={`Cambiar el estado de ${r.codigo}`}>
                    <Pencil /> Cambiar estado
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {enEdicion && <DialogoEstado rollo={enEdicion} onCerrar={() => setEditando(null)} />}
    </div>
  )
}
