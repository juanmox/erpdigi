import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api'
import { costeoReposicionesApi, type FiltrosReporteAuditoria } from '../api'

const TODOS = '__todos__'

const hoyGT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })

/** Primer día del mes de `aaaa-mm-dd`, desplazado `meses` meses. Sin pasar por Date local. */
function primerDiaDelMes(dia: string, meses = 0) {
  const [a, m] = dia.split('-').map(Number)
  const total = a * 12 + (m - 1) + meses
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

function ultimoDiaDelMes(dia: string) {
  const [a, m] = dia.split('-').map(Number)
  const d = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <Label className="mb-1 block text-xs">{etiqueta}</Label>
      {children}
    </div>
  )
}

function Lista({
  valor,
  onCambio,
  todos,
  items,
}: {
  valor: string | undefined
  onCambio: (v: string) => void
  todos: string
  items: { id: number; etiqueta: string }[]
}) {
  return (
    <Select value={valor ?? TODOS} onValueChange={onCambio}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{todos}</SelectItem>
        {items.map((i) => (
          <SelectItem key={i.id} value={String(i.id)}>
            {i.etiqueta}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * Filtros y descarga del reporte de reposiciones para auditoría: el detalle de cada
 * reposición (una fila por reposición) con su subcliente. Los filtros se aplican al
 * presionar "Exportar": con fechas, recargar en cada tecla dispararía consultas contra
 * rangos a medio escribir.
 */
export function ModalReporteAuditoria({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [f, setF] = useState<FiltrosReporteAuditoria>({})
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: opciones, isLoading } = useQuery({
    queryKey: ['costeo-reposiciones', 'reporte-auditoria', 'opciones'],
    queryFn: () => costeoReposicionesApi.opcionesReporteAuditoria(),
    enabled: open,
    staleTime: 60_000,
  })

  useEffect(() => {
    if (open) {
      setF({})
      setError(null)
    }
  }, [open])

  const poner = <K extends keyof FiltrosReporteAuditoria>(k: K, v: FiltrosReporteAuditoria[K]) =>
    setF((x) => ({ ...x, [k]: v }))
  const ponerSelect = (k: keyof FiltrosReporteAuditoria) => (v: string) =>
    setF((x) => ({ ...x, [k]: v === TODOS ? undefined : v }))
  const periodo = (desde?: string, hasta?: string) => setF((x) => ({ ...x, desde, hasta }))
  const hoy = hoyGT()
  const rangoInvalido = !!f.desde && !!f.hasta && f.desde > f.hasta

  // Con un cliente elegido, el selector de subcliente ofrece solo los suyos.
  const clienteElegido = opciones?.clientes.find((c) => String(c.idCliente) === f.idCliente)
  const subclientes = (opciones?.subclientes ?? []).filter(
    (s) => !clienteElegido || s.cliente === clienteElegido.nombre,
  )

  async function exportar() {
    setError(null)
    setExportando(true)
    try {
      await costeoReposicionesApi.exportarReporteAuditoria(f)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo generar el Excel')
    } finally {
      setExportando(false)
    }
  }

  const hayFiltros = Object.values(f).some((v) => v !== undefined && v !== '' && v !== false)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Reporte de reposiciones para auditoría</DialogTitle>
          <DialogDescription>
            El detalle de cada reposición (una fila por reposición) con su cliente, subcliente, planta, estado y quién
            la registró. Sin filtros exporta todas las autorizadas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <section className="space-y-2">
            <h3 className="text-ink text-xs font-semibold uppercase tracking-wide">Período</h3>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Desde (fecha de la reposición)">
                <Input
                  type="date"
                  value={f.desde ?? ''}
                  onChange={(e) => poner('desde', e.target.value || undefined)}
                />
              </Campo>
              <Campo etiqueta="Hasta (fecha de la reposición)">
                <Input
                  type="date"
                  value={f.hasta ?? ''}
                  onChange={(e) => poner('hasta', e.target.value || undefined)}
                />
              </Campo>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="xs" variant="outline" onClick={() => periodo(hoy, hoy)}>
                Hoy
              </Button>
              <Button type="button" size="xs" variant="outline" onClick={() => periodo(primerDiaDelMes(hoy), hoy)}>
                Este mes
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  const ant = primerDiaDelMes(hoy, -1)
                  periodo(ant, ultimoDiaDelMes(ant))
                }}
              >
                Mes anterior
              </Button>
              <Button type="button" size="xs" variant="outline" onClick={() => periodo(undefined, undefined)}>
                Todo el historial
              </Button>
            </div>
            {rangoInvalido && <p className="text-destructive text-xs">"Desde" no puede ser posterior a "hasta".</p>}
          </section>

          <section className="space-y-2">
            <h3 className="text-ink text-xs font-semibold uppercase tracking-wide">Cliente y planta</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Campo etiqueta="Cliente">
                <Select
                  value={f.idCliente ?? TODOS}
                  onValueChange={(v) =>
                    // Cambiar de cliente deja sin efecto un subcliente que era de otro.
                    setF((x) => ({
                      ...x,
                      idCliente: v === TODOS ? undefined : v,
                      idSubcliente: undefined,
                    }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TODOS}>Todos</SelectItem>
                    {opciones?.clientes.map((c) => (
                      <SelectItem key={c.idCliente} value={String(c.idCliente)}>
                        {c.nombre}
                        {!c.activo ? ' (inactivo)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo etiqueta="Subcliente">
                <Lista
                  valor={f.idSubcliente}
                  onCambio={ponerSelect('idSubcliente')}
                  todos="Todos"
                  items={subclientes.map((s) => ({
                    id: s.idSubcliente,
                    etiqueta: clienteElegido ? s.nombre : `${s.nombre} (${s.cliente})`,
                  }))}
                />
              </Campo>
              <Campo etiqueta="Planta">
                <Lista
                  valor={f.idArea}
                  onCambio={ponerSelect('idArea')}
                  todos="Todas"
                  items={(opciones?.areas ?? []).map((a) => ({
                    id: a.idArea,
                    etiqueta: `${a.codigo} · ${a.nombre}`,
                  }))}
                />
              </Campo>
            </div>
            <p className="text-ink-faint text-xs">
              El subcliente sale de las prendas repuestas: una reposición sin prendas (las anteriores al detalle por
              prenda) no lo trae y no entra si filtrás por uno.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-ink text-xs font-semibold uppercase tracking-wide">Reposición</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Campo etiqueta="Departamento">
                <Lista
                  valor={f.idDepartamento}
                  onCambio={ponerSelect('idDepartamento')}
                  todos="Todos"
                  items={(opciones?.departamentos ?? []).map((d) => ({
                    id: d.idDepartamento,
                    etiqueta: d.nombre + (d.activo ? '' : ' (retirado)'),
                  }))}
                />
              </Campo>
              <Campo etiqueta="Defecto">
                <Lista
                  valor={f.idDefecto}
                  onCambio={ponerSelect('idDefecto')}
                  todos="Todos"
                  items={(opciones?.defectos ?? []).map((d) => ({
                    id: d.idDefecto,
                    etiqueta: d.nombre + (d.activo ? '' : ' (retirado)'),
                  }))}
                />
              </Campo>
              <Campo etiqueta="Impresora">
                <Lista
                  valor={f.idImpresora}
                  onCambio={ponerSelect('idImpresora')}
                  todos="Todas"
                  items={(opciones?.impresoras ?? []).map((i) => ({
                    id: i.idImpresora,
                    etiqueta: i.codigo + (i.activo ? '' : ' (inactiva)'),
                  }))}
                />
              </Campo>
              <Campo etiqueta="Qué lleva">
                <Select
                  value={f.tipo ?? TODOS}
                  onValueChange={(v) => poner('tipo', v === TODOS ? undefined : (v as 'REIMPRESION' | 'MATERIALES'))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TODOS}>Todas</SelectItem>
                    <SelectItem value="REIMPRESION">Papel y tela (reimpresión)</SelectItem>
                    <SelectItem value="MATERIALES">Con materiales (solos o junto a la tela)</SelectItem>
                  </SelectContent>
                </Select>
              </Campo>
            </div>
          </section>

          <section className="space-y-2">
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={f.estado === 'todas'}
                onCheckedChange={(v) => poner('estado', v === true ? 'todas' : undefined)}
                className="mt-0.5"
              />
              <span>
                Incluir las que todavía esperan validación o fueron devueltas
                <span className="text-ink-faint block text-xs">
                  Por defecto solo salen las autorizadas, que son las que ya consumieron.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={f.incluirAnuladas === true}
                onCheckedChange={(v) => poner('incluirAnuladas', v === true ? true : undefined)}
                className="mt-0.5"
              />
              <span>
                Incluir reposiciones anuladas
                <span className="text-ink-faint block text-xs">Salen marcadas como «Anulada», con su motivo.</span>
              </span>
            </label>
          </section>

          <details className="text-ink-muted rounded-md border border-border p-2.5 text-xs">
            <summary className="text-ink cursor-pointer font-medium">¿Qué trae el archivo?</summary>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>
                Una hoja, <strong>Detalle reposiciones</strong>: una fila por reposición, con fecha y hora, OP, cliente,
                subcliente, planta, estado, departamento, defecto, responsable, impresora, papel, rollo, tela,
                materiales, prendas, bodega SAC, quién la registró, comentario y motivo de anulación.
              </li>
              <li>
                Con varios defectos, los valores van juntos en la celda, separados por «|»; las yardas son las del
                total.
              </li>
              <li>Los materiales no suman a ninguna columna de yardas: cada uno trae su unidad.</li>
            </ul>
          </details>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="flex-row flex-wrap justify-between gap-2 sm:justify-between">
          <Button type="button" variant="ghost" size="sm" disabled={!hayFiltros} onClick={() => setF({})}>
            Limpiar filtros
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={exportar} disabled={exportando || rangoInvalido || isLoading}>
              {exportando ? 'Generando…' : 'Exportar a Excel'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
