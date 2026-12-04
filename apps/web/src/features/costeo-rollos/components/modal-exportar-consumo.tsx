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
import { costeoRollosApi } from '../api'
import type { FiltrosExportarConsumo, OpcionesExportarConsumo } from '../types'

const TODOS = '__todos__'

const ESTADOS_ROLLO = [
  { valor: 'EN_BODEGA', etiqueta: 'En bodega' },
  { valor: 'MONTADO', etiqueta: 'Montado' },
  { valor: 'AGOTADO', etiqueta: 'Agotado' },
  { valor: 'DESCARTADO', etiqueta: 'Descartado' },
  { valor: 'CONSUMIDO_FUERA', etiqueta: 'Consumido fuera del ERP' },
]

const hoyGT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })

/** Primer día del mes de `aaaa-mm-dd`, desplazado `meses` meses. Sin pasar por Date local. */
function primerDiaDelMes(dia: string, meses = 0) {
  const [a, m] = dia.split('-').map(Number)
  const total = a * 12 + (m - 1) + meses
  const aa = Math.floor(total / 12)
  const mm = (total % 12) + 1
  return `${aa}-${String(mm).padStart(2, '0')}-01`
}

/** Último día del mes de `aaaa-mm-dd`. */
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

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * `completo`: el informe de administradores. `consumos`: el reporte «Consumos»,
   * solo yardas, sin los filtros de montaje porque sus hojas no hablan de montajes.
   */
  variante?: 'completo' | 'consumos'
}

/**
 * Filtros de los informes de consumo de papel y descarga del Excel. Los filtros se
 * aplican al presionar "Exportar": con fechas, recargar en cada tecla dispararía
 * consultas contra rangos a medio escribir.
 */
export function ModalExportarConsumo({ open, onOpenChange, variante = 'completo' }: Props) {
  const completo = variante === 'completo'
  const [f, setF] = useState<FiltrosExportarConsumo>({})
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: opciones, isLoading } = useQuery({
    queryKey: ['costeo-rollos', 'exportar-consumo', 'opciones', variante],
    queryFn: async (): Promise<
      Pick<OpcionesExportarConsumo, 'tiposPapel' | 'impresoras'> & Partial<OpcionesExportarConsumo>
    > => (completo ? costeoRollosApi.opcionesExportarConsumo() : costeoRollosApi.opcionesConsumos()),
    enabled: open,
    staleTime: 60_000,
  })

  useEffect(() => {
    if (open) {
      setF({})
      setError(null)
    }
  }, [open])

  const poner = <K extends keyof FiltrosExportarConsumo>(k: K, v: FiltrosExportarConsumo[K]) =>
    setF((x) => ({ ...x, [k]: v }))
  const ponerSelect = (k: keyof FiltrosExportarConsumo) => (v: string) =>
    setF((x) => ({ ...x, [k]: v === TODOS ? undefined : v }))

  const periodo = (desde?: string, hasta?: string) => setF((x) => ({ ...x, desde, hasta }))
  const hoy = hoyGT()

  const rangoInvalido = !!f.desde && !!f.hasta && f.desde > f.hasta

  async function exportar() {
    setError(null)
    setExportando(true)
    try {
      await (completo ? costeoRollosApi.exportarConsumo(f) : costeoRollosApi.exportarConsumos(f))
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
          <DialogTitle>{completo ? 'Exportar consumo de papel a Excel' : 'Consumos de papel'}</DialogTitle>
          <DialogDescription>
            {completo
              ? 'Montajes, rollos, tipos de papel, impresoras, operarios y el detalle de cada consumo.'
              : 'Yardas consumidas por impresora y por día, con el detalle de cada consumo.'}{' '}
            Sin filtros exporta todo lo registrado.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <section className="space-y-2">
            <h3 className="text-ink text-xs font-semibold uppercase tracking-wide">Período</h3>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Desde (fecha de impresión)">
                <Input
                  type="date"
                  value={f.desde ?? ''}
                  onChange={(e) => poner('desde', e.target.value || undefined)}
                />
              </Campo>
              <Campo etiqueta="Hasta (fecha de impresión)">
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
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => periodo(primerDiaDelMes(hoy), hoy)}
              >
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
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => periodo(undefined, undefined)}
              >
                Todo el historial
              </Button>
            </div>
            {rangoInvalido && (
              <p className="text-destructive text-xs">"Desde" no puede ser posterior a "hasta".</p>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-ink text-xs font-semibold uppercase tracking-wide">Papel e impresora</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Campo etiqueta="Tipo de papel">
                <Select value={f.idTipoPapel ?? TODOS} onValueChange={ponerSelect('idTipoPapel')}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TODOS}>Todos</SelectItem>
                    {opciones?.tiposPapel.map((t) => (
                      <SelectItem key={t.idTipoPapel} value={String(t.idTipoPapel)}>
                        {t.nombre}
                        {!t.activo ? ' (inactivo)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo etiqueta="Impresora">
                <Select value={f.idImpresora ?? TODOS} onValueChange={ponerSelect('idImpresora')}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TODOS}>Todas</SelectItem>
                    {opciones?.impresoras.map((i) => (
                      <SelectItem key={i.idImpresora} value={String(i.idImpresora)}>
                        {i.codigo}
                        {!i.activo ? ' (inactiva)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo etiqueta="Tipo de consumo">
                <Select value={f.origen ?? TODOS} onValueChange={ponerSelect('origen')}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TODOS}>Todos</SelectItem>
                    <SelectItem value="PRODUCCION">Impresión</SelectItem>
                    <SelectItem value="REPOSICION">Reposición</SelectItem>
                    <SelectItem value="EN_BLANCO">Papel en blanco</SelectItem>
                  </SelectContent>
                </Select>
              </Campo>
            </div>
          </section>

          {completo && (
            <section className="space-y-2">
              <h3 className="text-ink text-xs font-semibold uppercase tracking-wide">Montajes</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Campo etiqueta="Quién montó">
                  <Select value={f.montadoPor ?? TODOS} onValueChange={ponerSelect('montadoPor')}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={TODOS}>Cualquiera</SelectItem>
                      {opciones?.usuarios?.map((u) => (
                        <SelectItem key={u.idUsuario} value={String(u.idUsuario)}>
                          {u.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo etiqueta="Quién desmontó">
                  <Select value={f.desmontadoPor ?? TODOS} onValueChange={ponerSelect('desmontadoPor')}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={TODOS}>Cualquiera</SelectItem>
                      {opciones?.usuarios?.map((u) => (
                        <SelectItem key={u.idUsuario} value={String(u.idUsuario)}>
                          {u.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo etiqueta="Situación del montaje">
                  <Select
                    value={f.estadoMontaje ?? TODOS}
                    onValueChange={(v) =>
                      poner('estadoMontaje', v === TODOS ? undefined : (v as 'abiertos' | 'cerrados'))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={TODOS}>Todos</SelectItem>
                      <SelectItem value="abiertos">Abiertos (siguen en la impresora)</SelectItem>
                      <SelectItem value="cerrados">Cerrados (ya desmontados)</SelectItem>
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo etiqueta="Estado del rollo hoy">
                  <Select value={f.estadoRollo ?? TODOS} onValueChange={ponerSelect('estadoRollo')}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={TODOS}>Todos</SelectItem>
                      {ESTADOS_ROLLO.map((e) => (
                        <SelectItem key={e.valor} value={e.valor}>
                          {e.etiqueta}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Campo>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={f.soloCambioTurno === true}
                  onCheckedChange={(v) => poner('soloCambioTurno', v === true ? true : undefined)}
                  className="mt-0.5"
                />
                <span>
                  Solo cambios de turno
                  <span className="text-ink-faint block text-xs">
                    Montajes que cerró una persona distinta de la que los montó.
                  </span>
                </span>
              </label>
            </section>
          )}

          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={f.incluirAnulados === true}
              onCheckedChange={(v) => poner('incluirAnulados', v === true ? true : undefined)}
              className="mt-0.5"
            />
            <span>
              Incluir registros anulados en el detalle
              <span className="text-ink-faint block text-xs">
                Salen marcados y nunca suman en los totales.
              </span>
            </span>
          </label>

          <details className="text-ink-muted rounded-md border border-border p-2.5 text-xs">
            <summary className="text-ink cursor-pointer font-medium">¿Qué trae el archivo?</summary>
            {completo ? (
              <ul className="mt-2 list-disc space-y-1 pl-4">
                <li>
                  <strong>Resumen</strong>: totales, alertas y cómo leer el informe.
                </li>
                <li>
                  <strong>Por montaje</strong>: quién montó y desmontó, horas, yardas al montar y al
                  desmontar, la diferencia entre montado y desmontado, y el consumo por concepto.
                </li>
                <li>
                  <strong>Por rollo</strong>, <strong>Por tipo de papel</strong>,{' '}
                  <strong>Por impresora</strong>, <strong>Por día</strong> y{' '}
                  <strong>Por operario</strong>.
                </li>
                <li>
                  <strong>Detalle de consumo</strong>: una fila por registro (OP, producto, talla,
                  rollo, quién lo envió).
                </li>
                <li>Los costos y valores en quetzales solo salen si tu rol puede ver información financiera.</li>
              </ul>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-4">
                <li>
                  <strong>Por impresora</strong> y <strong>Por día</strong>: yardas por concepto
                  (impresión, enguiamiento, papel en blanco y reposiciones).
                </li>
                <li>
                  <strong>Detalle de consumo</strong>: una fila por registro (OP, producto, talla,
                  rollo, quién lo envió).
                </li>
                <li>
                  <strong>Resumen</strong>: el período y los totales.
                </li>
              </ul>
            )}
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
