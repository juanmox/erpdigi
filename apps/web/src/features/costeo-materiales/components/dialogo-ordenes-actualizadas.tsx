import { useQuery } from '@tanstack/react-query'
import { useDeferredValue, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { costeoMaterialesApi } from '../api'
import type { PlanificacionResumen } from '../types'

/** yyyy-mm-dd -> dd/mm/aaaa, sin pasar por Date (evita el corrimiento de zona). */
const fechaCorta = (dia: string) => {
  const [a, m, d] = dia.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

const rango = (desde: string, hasta: string) =>
  desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} a ${fechaCorta(hasta)}`

/** Lo mismo que dice el reporte: una fecha, un rango o «Pendiente». */
function despachoTexto(p: PlanificacionResumen): string {
  if (!p.despachoDesde || !p.despachoHasta) return 'Pendiente'
  const fechas = rango(p.despachoDesde, p.despachoHasta)
  return p.pendientes > 0 ? `${fechas} · ${p.pendientes} pendiente${p.pendientes === 1 ? '' : 's'}` : fechas
}

/**
 * «Órdenes actualizadas»: elegir una planificación cargada en Ingresos x
 * Planificador y descargar su libro (una hoja por deporte, secciones, ENTREGAS
 * con firma). Funciona con cualquier planificación, no solo la última.
 */
export function DialogoOrdenesActualizadas({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const [texto, setTexto] = useState('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [elegida, setElegida] = useState<string | null>(null)
  const [descargando, setDescargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // No consultar en cada tecla: se espera a que el texto se asiente.
  const q = useDeferredValue(texto.trim())

  const { data, isLoading, isError } = useQuery({
    queryKey: ['costeo', 'planificaciones', q, desde, hasta],
    queryFn: () => costeoMaterialesApi.planificaciones({ q: q || undefined, desde: desde || undefined, hasta: hasta || undefined }),
    enabled: abierto,
  })
  const lista = data?.planificaciones ?? []
  const seleccionada = lista.find((p) => p.codigo === elegida) ?? null

  async function descargar() {
    if (!seleccionada) return
    setDescargando(true)
    setError(null)
    try {
      await costeoMaterialesApi.ordenesActualizadas(seleccionada.codigo)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo generar el reporte')
    } finally {
      setDescargando(false)
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Órdenes actualizadas por planificación</DialogTitle>
          <DialogDescription>
            Elegí la planificación y se descarga el libro: una hoja por deporte con sus secciones, el detalle de todas las OP y la hoja ENTREGAS
            para firmar. Incluye la fecha del planificador y las fechas en que se despachó.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-[1fr_9rem_9rem]">
          <div>
            <Label className="mb-1 block text-xs">Planificación</Label>
            <Input value={texto} placeholder="Número, ej. 298 o 26P0000298" onChange={(e) => setTexto(e.target.value)} />
          </div>
          <div>
            <Label className="mb-1 block text-xs">Planificada desde</Label>
            <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
          <div>
            <Label className="mb-1 block text-xs">Planificada hasta</Label>
            <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
        </div>

        <div className="max-h-[22rem] overflow-y-auto rounded-md border">
          {isLoading && <p className="text-muted-foreground p-4 text-sm">Cargando planificaciones…</p>}
          {isError && <p className="text-destructive p-4 text-sm">No se pudieron cargar las planificaciones.</p>}
          {!isLoading && !isError && lista.length === 0 && (
            <p className="text-muted-foreground p-4 text-sm">No hay planificaciones cargadas con ese filtro.</p>
          )}
          <ul className="divide-y">
            {lista.map((p) => {
              const activa = p.codigo === elegida
              return (
                <li key={p.codigo}>
                  <button
                    type="button"
                    aria-pressed={activa}
                    onClick={() => setElegida(p.codigo)}
                    className={cn(
                      'flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-left text-sm',
                      activa ? 'bg-accent-brand/10' : 'hover:bg-muted/50',
                    )}
                  >
                    <span className="w-28 font-medium">{p.codigo}</span>
                    <span className="text-muted-foreground w-40 text-xs">
                      Planificada {rango(p.fechaPlanificadorDesde, p.fechaPlanificadorHasta)}
                    </span>
                    <span className="text-xs">
                      {p.ops} OP · {p.items} ítems
                    </span>
                    <span className="ml-auto flex flex-wrap items-center gap-1">
                      <Badge variant={p.despachoDesde && p.pendientes === 0 ? 'secondary' : 'outline'} className="font-normal">
                        Despacho: {despachoTexto(p)}
                      </Badge>
                      {p.opsSinCargar > 0 && (
                        <Badge variant="outline" className="border-amber-500 font-normal text-amber-700">
                          {p.opsSinCargar} OP sin cargar en Órdenes
                        </Badge>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {data?.truncado && (
            <p className="text-muted-foreground border-t p-2 text-xs">Se muestran las 200 más recientes: usá el filtro para encontrar una anterior.</p>
          )}
        </div>

        {seleccionada && seleccionada.opsSinCargar > 0 && (
          <p className="text-xs text-amber-700">
            {seleccionada.opsSinCargar} OP de esta planificación todavía no están cargadas en Órdenes: no tendrán ítems en el libro (quedan
            anotadas en la hoja «Avisos»).
          </p>
        )}
        {error && <p className="text-destructive text-sm">{error}</p>}

        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar}>
            Cerrar
          </Button>
          <Button disabled={!seleccionada || descargando} onClick={() => void descargar()}>
            {descargando ? 'Generando…' : seleccionada ? `Descargar ${seleccionada.codigo}` : 'Descargar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
