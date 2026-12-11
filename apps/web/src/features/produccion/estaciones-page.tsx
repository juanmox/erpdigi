import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlarmClock, Clock, Flame, Maximize2, Minimize2, RefreshCw, Settings2, Shirt, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuth } from '@/features/auth/auth-context'
import { cantidadCorta } from '@/lib/cantidad-orden'
import { cn } from '@/lib/utils'
import { mesApi } from './api'
import { InsigniaTipo } from './components/insignia-tipo'
import { VistaRacks } from './components/racks'
import { ResumenPrendas, ResumenPrendasDialog } from './components/resumen-prendas'
import type { BultoEnEstacion, CantidadesEstacion, EstacionResumen, FiltrosEstaciones, ResumenEstaciones, SemaforoWip } from './types'
import { conUnidad, dia, haceCuanto, ubicacionTexto } from './utiles'

const TODOS = '__todos__'

/** El servidor decide el semáforo con el límite de horas de cada estación; acá solo se pinta. */
const COLOR_SEMAFORO: Record<SemaforoWip, string> = {
  AL_DIA: 'text-ink-muted',
  POR_VENCER: 'text-amber-600',
  ATRASADO: 'font-semibold text-red-600',
}
const GRAVEDAD: Record<SemaforoWip, number> = { AL_DIA: 0, POR_VENCER: 1, ATRASADO: 2 }
const peor = (xs: (SemaforoWip | null)[]): SemaforoWip | null =>
  xs.reduce<SemaforoWip | null>((p, x) => (x && (!p || GRAVEDAD[x] > GRAVEDAD[p]) ? x : p), null)
const piezasYardas = (c: CantidadesEstacion) => cantidadCorta(c.piezas, c.yardas)
const sumar = (a: CantidadesEstacion, b: CantidadesEstacion): CantidadesEstacion => ({
  bultos: a.bultos + b.bultos,
  piezas: a.piezas + b.piezas,
  yardas: a.yardas + b.yardas,
})

/** "Línea 5 · Tote 12 · Rack A, nivel 3". */
function dondeFisico(b: BultoEnEstacion): string {
  return [
    b.lineaPlanta !== null && `Línea ${b.lineaPlanta}`,
    b.contenedor?.nombre,
    b.contenedor?.ubicacion && ubicacionTexto(b.contenedor.ubicacion),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Una estación con sus subestaciones sumadas (Montaje bajo Diseño). */
interface Grupo {
  estacion: EstacionResumen
  hijas: EstacionResumen[]
  enProceso: CantidadesEstacion
  urgentes: CantidadesEstacion
  vencidos: CantidadesEstacion
  atrasados: CantidadesEstacion
  semaforo: SemaforoWip | null
  masViejoDesde: string | null
  lineas: EstacionResumen['lineas']
  enTote: CantidadesEstacion
  sinTote: CantidadesEstacion
}

/** Las líneas de la estación y sus subestaciones, juntas. */
function juntarLineas(todas: EstacionResumen[]): EstacionResumen['lineas'] {
  const m = new Map<number, EstacionResumen['lineas'][number]>()
  for (const l of todas.flatMap((x) => x.lineas)) {
    const a = m.get(l.idLineaPlanta)
    m.set(
      l.idLineaPlanta,
      a ? { ...a, cantidades: sumar(a.cantidades, l.cantidades), atrasados: sumar(a.atrasados, l.atrasados), semaforo: peor([a.semaforo, l.semaforo])! } : l,
    )
  }
  return [...m.values()].sort((a, b) => (a.numero ?? 1000) - (b.numero ?? 1000))
}

function armarGrupos(estaciones: EstacionResumen[]): { ruta: Grupo[]; aparte: Grupo[] } {
  const hijasDe = (id: number) => estaciones.filter((e) => e.idEstacionPadre === id)
  const masViejo = (xs: EstacionResumen[]) =>
    xs.map((x) => x.masViejoDesde).filter((x): x is string => !!x).sort()[0] ?? null
  const grupo = (e: EstacionResumen): Grupo => {
    const todas = [e, ...hijasDe(e.idEstacion)]
    const suma = (k: 'enProceso' | 'urgentes' | 'vencidos' | 'atrasados' | 'enTote' | 'sinTote') =>
      todas.map((x) => x[k]).reduce(sumar, { bultos: 0, piezas: 0, yardas: 0 })
    return {
      estacion: e,
      hijas: hijasDe(e.idEstacion),
      enProceso: suma('enProceso'),
      urgentes: suma('urgentes'),
      vencidos: suma('vencidos'),
      atrasados: suma('atrasados'),
      semaforo: peor(todas.map((x) => x.semaforo)),
      masViejoDesde: masViejo(todas),
      lineas: juntarLineas(todas),
      enTote: suma('enTote'),
      sinTote: suma('sinTote'),
    }
  }
  const raices = estaciones.filter((e) => e.idEstacionPadre === null).map(grupo)
  // Hold y Devoluciones no son un paso de la ruta: van aparte, como "en espera".
  return { ruta: raices.filter((g) => !g.estacion.fueraDeRuta), aparte: raices.filter((g) => g.estacion.fueraDeRuta) }
}

function Dato({ icono: Icono, texto, className }: { icono: typeof Flame; texto: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold', className)}>
      <Icono className="size-3" aria-hidden />
      {texto}
    </span>
  )
}

function TarjetaEstacion({ g, onAbrir }: { g: Grupo; onAbrir: () => void }) {
  const { estacion: e } = g
  const total = g.enProceso
  const vacia = total.bultos === 0
  const sem = g.semaforo
  return (
    <button
      type="button"
      onClick={onAbrir}
      // Con racks se abre aunque no tenga trabajo: hay totes que mirar.
      disabled={vacia && !e.usaTote}
      data-estacion={e.codigo}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 text-left transition',
        vacia ? 'opacity-55' : 'hover:border-accent-brand hover:shadow-sm focus-visible:ring-2 focus-visible:ring-accent-brand',
        !vacia && (sem === 'ATRASADO' || g.vencidos.bultos > 0) && 'border-red-500/60',
        !vacia && sem === 'POR_VENCER' && g.vencidos.bultos === 0 && 'border-amber-500/60',
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="truncate text-sm font-bold text-ink">{e.nombre}</h3>
        <span className="font-mono text-[10px] text-ink-faint">{e.codigo}</span>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-3xl font-bold tabular-nums text-ink">{vacia ? '0' : piezasYardas(total)}</span>
        <span className="text-xs text-ink-muted">{total.yardas > 0 && total.piezas === 0 ? '' : 'pz'}</span>
      </div>
      <div className="text-xs text-ink-muted">
        {vacia ? 'Sin trabajo' : `${total.bultos} bulto(s)`}
        {!vacia && e.usaTote && ` · en totes ${piezasYardas(g.enTote)}${g.sinTote.bultos > 0 ? `, sin tote ${piezasYardas(g.sinTote)}` : ''}`}
      </div>
      {g.lineas.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label={`Por línea en ${e.nombre}`}>
          {g.lineas.map((l) => (
            <li
              key={l.idLineaPlanta}
              className={cn(
                'rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                l.semaforo === 'ATRASADO' ? 'border-red-500/60 text-red-600' : l.semaforo === 'POR_VENCER' ? 'border-amber-500/60 text-amber-600' : 'border-border text-ink',
              )}
            >
              {l.numero === null ? 'Sin línea' : `L${l.numero}`}: {piezasYardas(l.cantidades)}
            </li>
          ))}
        </ul>
      )}
      {!vacia && (
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1">
          {g.masViejoDesde && (
            <Dato
              icono={Clock}
              texto={`El más viejo: ${haceCuanto(g.masViejoDesde).replace('hace ', '')} · límite ${e.limiteHoras} h`}
              className={sem ? COLOR_SEMAFORO[sem] : 'text-ink-muted'}
            />
          )}
          {g.atrasados.bultos > 0 && <Dato icono={AlarmClock} texto={`${piezasYardas(g.atrasados)} atrasado`} className="text-red-600" />}
          {g.urgentes.bultos > 0 && <Dato icono={Flame} texto={`${piezasYardas(g.urgentes)} urgente`} className="text-red-600" />}
          {g.vencidos.bultos > 0 && <Dato icono={TriangleAlert} texto={`${piezasYardas(g.vencidos)} vencido`} className="text-red-600" />}
        </div>
      )}
      {g.hijas.some((h) => h.enProceso.bultos > 0) && (
        <ul className="border-t border-border pt-1.5 text-[11px] text-ink-muted">
          {g.hijas
            .filter((h) => h.enProceso.bultos > 0)
            .map((h) => (
              <li key={h.idEstacion} className="flex justify-between gap-2">
                <span className="truncate">↳ {h.nombre}</span>
                <span className="tabular-nums">{piezasYardas(h.enProceso)}</span>
              </li>
            ))}
        </ul>
      )}
    </button>
  )
}

/** Lo que salió de una estación y todavía no entró a otra: no hay que escanear nada para que aparezca. */
function TarjetaTransito({ t, onAbrir }: { t: ResumenEstaciones['transito']; onAbrir: () => void }) {
  const vacia = t.cantidades.bultos === 0
  return (
    <button
      type="button"
      onClick={onAbrir}
      disabled={vacia}
      data-estacion="TRANSITO"
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-xl border-2 border-dashed border-border bg-card p-3 text-left transition',
        vacia ? 'opacity-55' : 'hover:border-accent-brand hover:shadow-sm focus-visible:ring-2 focus-visible:ring-accent-brand',
        !vacia && (t.semaforo === 'ATRASADO' || t.vencidos.bultos > 0) && 'border-red-500/60',
      )}
    >
      <h3 className="text-sm font-bold text-ink">En tránsito</h3>
      <div className="flex items-baseline gap-1.5">
        <span className="text-3xl font-bold tabular-nums text-ink">{vacia ? '0' : piezasYardas(t.cantidades)}</span>
        <span className="text-xs text-ink-muted">{t.cantidades.yardas > 0 && t.cantidades.piezas === 0 ? '' : 'pz'}</span>
      </div>
      <div className="text-xs text-ink-muted">
        {vacia ? 'Nada entre estaciones' : `${t.ordenes} OP · ${t.cantidades.bultos} bulto(s) que salieron y no han entrado a otra`}
      </div>
      {!vacia && (
        <>
          <ul className="space-y-0.5 text-[11px] text-ink-muted">
            {t.tramos.slice(0, 5).map((x) => (
              <li key={`${x.de}>${x.a}`} className="flex justify-between gap-2">
                <span className="truncate">
                  {x.de} → {x.a ?? 'sin ruta'}
                </span>
                <span className="tabular-nums">{piezasYardas(x.cantidades)}</span>
              </li>
            ))}
            {t.tramos.length > 5 && <li>y {t.tramos.length - 5} más</li>}
          </ul>
          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1">
            {t.masViejoDesde && (
              <Dato icono={Clock} texto={`El más viejo: ${haceCuanto(t.masViejoDesde).replace('hace ', '')}`} className={t.semaforo ? COLOR_SEMAFORO[t.semaforo] : 'text-ink-muted'} />
            )}
            {t.atrasados.bultos > 0 && <Dato icono={AlarmClock} texto={`${piezasYardas(t.atrasados)} atrasado`} className="text-red-600" />}
            {t.urgentes.bultos > 0 && <Dato icono={Flame} texto={`${piezasYardas(t.urgentes)} urgente`} className="text-red-600" />}
            {t.vencidos.bultos > 0 && <Dato icono={TriangleAlert} texto={`${piezasYardas(t.vencidos)} vencido`} className="text-red-600" />}
          </div>
        </>
      )}
    </button>
  )
}

function DetalleEstacion({
  grupo,
  filtros,
  alcance,
  onCerrar,
}: {
  /** null: el detalle de lo que va en tránsito. */
  grupo: Grupo | null
  filtros: FiltrosEstaciones
  /** Los filtros de la página en palabras, para el resumen impreso. */
  alcance: string[]
  onCerrar: () => void
}) {
  const [vista, setVista] = useState<'bultos' | 'resumen' | 'racks'>('bultos')
  // Una línea dentro de la estación, además de los filtros de la página.
  const [linea, setLinea] = useState<number | undefined>(filtros.idLineaPlanta)
  const delDetalle = { ...filtros, idLineaPlanta: linea }
  const { data, isLoading, error } = useQuery({
    queryKey: ['mes', 'estacion', grupo?.estacion.idEstacion ?? 'transito', delDetalle],
    queryFn: () => (grupo ? mesApi.bultosDeEstacion(grupo.estacion.idEstacion, delDetalle) : mesApi.bultosEnTransito(delDetalle)),
    refetchInterval: 60_000,
  })
  const enTransito = !grupo
  const donde = (b: BultoEnEstacion) => (b.estado === 'TERMINADO' ? `${b.estacion.nombre} → ${b.siguiente ?? 'sin ruta'}` : 'En proceso')
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {grupo ? grupo.estacion.nombre : 'En tránsito'} <span className="font-mono text-xs font-normal text-ink-faint">{grupo?.estacion.codigo}</span>
          </DialogTitle>
          <DialogDescription>
            {vista === 'resumen' && 'Prendas que hay ahora aquí, por estilo, deporte y talla.'}
            {vista === 'racks' && 'Dónde está cada tote y qué lleva.'}
            {vista === 'bultos' && 'Del más viejo al más nuevo: lo que lleva más tiempo ahí se atiende primero.'}
            {vista === 'bultos' && data?.truncado && ` Se muestran los primeros ${data.bultos.length} de ${data.total}: filtrá por cliente o tipo de orden.`}
          </DialogDescription>
        </DialogHeader>
        {grupo && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Vista">
            {(grupo.estacion.usaTote ? (['bultos', 'resumen', 'racks'] as const) : (['bultos', 'resumen'] as const)).map((v) => (
              <Button key={v} size="sm" variant={vista === v ? 'default' : 'outline'} aria-pressed={vista === v} onClick={() => setVista(v)}>
                {{ bultos: 'Bultos', resumen: 'Resumen de prendas', racks: 'Racks y totes' }[v]}
              </Button>
            ))}
          </div>
        )}
        {vista !== 'racks' && grupo && grupo.lineas.length > 1 && filtros.idLineaPlanta === undefined && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Línea">
            <Button size="sm" variant={linea === undefined ? 'default' : 'outline'} aria-pressed={linea === undefined} onClick={() => setLinea(undefined)}>
              Todas
            </Button>
            {grupo.lineas.map((l) => (
              <Button key={l.idLineaPlanta} size="sm" variant={linea === l.idLineaPlanta ? 'default' : 'outline'} aria-pressed={linea === l.idLineaPlanta} onClick={() => setLinea(l.idLineaPlanta)}>
                {l.numero === null ? 'Sin línea' : `Línea ${l.numero}`}
              </Button>
            ))}
          </div>
        )}
        {vista === 'racks' && grupo && <VistaRacks idEstacion={grupo.estacion.idEstacion} filtros={filtros} />}
        {vista === 'resumen' && grupo && (
          <ResumenPrendas
            idEstacion={grupo.estacion.idEstacion}
            filtros={delDetalle}
            alcance={
              // Dentro de la estación se puede elegir una línea además de los filtros de la página.
              linea === undefined || linea === filtros.idLineaPlanta
                ? alcance
                : [...alcance, linea === 0 ? 'Sin línea' : `Línea ${grupo.lineas.find((l) => l.idLineaPlanta === linea)?.numero}`]
            }
          />
        )}
        {vista === 'bultos' && isLoading && <p className="py-6 text-center text-sm text-ink-faint">Cargando…</p>}
        {vista === 'bultos' && error && <p className="py-6 text-center text-sm text-red-600">No se pudo cargar el detalle.</p>}
        {vista === 'bultos' && data && data.bultos.length === 0 && <p className="py-6 text-center text-sm text-ink-faint">Ya no hay nada aquí.</p>}
        {vista === 'bultos' && data && data.bultos.length > 0 && (
          <>
            {/* Tabla desde `lg`; abajo, tarjetas: una tabla de 8 columnas no entra en un teléfono. */}
            <div className="hidden overflow-x-auto rounded-lg border border-border lg:block">
              <table className="w-full text-sm">
                <thead className="bg-black/[0.03] text-left text-[11px] font-semibold text-ink-muted dark:bg-white/[0.04]">
                  <tr>
                    <th className="px-3 py-2">Desde</th>
                    <th className="px-3 py-2">OP</th>
                    <th className="px-3 py-2">Cliente</th>
                    <th className="px-3 py-2">Ítem</th>
                    <th className="px-3 py-2 text-right">Cant.</th>
                    <th className="px-3 py-2">{enTransito ? 'De → a' : 'Estado'}</th>
                    <th className="px-3 py-2">Fecha cliente</th>
                    {filtros.consolidado && <th className="px-3 py-2">Empresa</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.bultos.map((b) => (
                    <tr key={b.idBulto}>
                      <td className={cn('px-3 py-2 whitespace-nowrap', b.semaforo !== 'AL_DIA' && COLOR_SEMAFORO[b.semaforo])}>
                        {haceCuanto(b.desde).replace('hace ', '')}
                        {b.semaforo === 'ATRASADO' && <span className="ml-1 text-[10px] font-semibold">atrasado (límite {b.limiteHoras} h)</span>}
                      </td>
                      <td className="px-3 py-2 font-mono">
                        <Link className="text-accent-brand-strong underline-offset-2 hover:underline" to={`/produccion/seguimiento?op=${b.orden.codigo}`}>
                          {b.orden.codigo}
                        </Link>
                      </td>
                      <td className="max-w-[12rem] truncate px-3 py-2">{b.orden.cliente ?? '—'}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs">{b.item.producto}</span>
                          <InsigniaTipo tipo={b.item.tipoOrden} />
                        </div>
                        <div className="font-mono text-[10px] text-ink-faint">
                          {b.item.codigoLine} · {b.codigoBulto}
                        </div>
                        {dondeFisico(b) && <div className="text-xs font-semibold text-ink-muted">{dondeFisico(b)}</div>}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{conUnidad(b.cantidad, b.unidad)}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-xs">{donde(b)}</td>
                      <td className={cn('px-3 py-2 whitespace-nowrap', b.item.vencido && 'font-semibold text-red-600')}>
                        {dia(b.item.fechaCliente)}
                        {b.item.vencido && ' · vencida'}
                      </td>
                      {filtros.consolidado && <td className="px-3 py-2">{b.empresa ?? '—'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-2 lg:hidden">
              {data.bultos.map((b) => (
                <li key={b.idBulto} className="rounded-lg border border-border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <Link className="font-mono font-bold text-accent-brand-strong" to={`/produccion/seguimiento?op=${b.orden.codigo}`}>
                      {b.orden.codigo}
                    </Link>
                    <span className="font-bold tabular-nums">{conUnidad(b.cantidad, b.unidad)}</span>
                  </div>
                  <div className="truncate text-ink-muted">{b.orden.cliente ?? '—'}</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs">{b.item.producto}</span>
                    <InsigniaTipo tipo={b.item.tipoOrden} />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-muted">
                    <span className={cn(b.semaforo !== 'AL_DIA' && COLOR_SEMAFORO[b.semaforo])}>
                      {donde(b)} · hace {haceCuanto(b.desde).replace('hace ', '')}
                      {b.semaforo === 'ATRASADO' && ` · atrasado (límite ${b.limiteHoras} h)`}
                    </span>
                    <span className={cn(b.item.vencido && 'font-semibold text-red-600')}>Cliente: {dia(b.item.fechaCliente)}</span>
                    {dondeFisico(b) && <span className="font-semibold">{dondeFisico(b)}</span>}
                    {filtros.consolidado && b.empresa && <span>{b.empresa}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Horas de atraso por estación. Vacío = la de la estación madre o la general. */
function ConfigurarAtraso({ estaciones, onCerrar }: { estaciones: EstacionResumen[]; onCerrar: () => void }) {
  const qc = useQueryClient()
  const [valores, setValores] = useState<Record<number, string>>(() =>
    Object.fromEntries(estaciones.map((e) => [e.idEstacion, e.horasAtraso != null ? String(e.horasAtraso) : ''])),
  )
  const [error, setError] = useState<string | null>(null)
  const hijas = new Set(estaciones.filter((e) => e.idEstacionPadre !== null).map((e) => e.idEstacion))
  const cambios = estaciones.filter((e) => (valores[e.idEstacion] ?? '') !== (e.horasAtraso != null ? String(e.horasAtraso) : ''))
  const guardar = useMutation({
    mutationFn: async () => {
      for (const e of cambios) {
        const t = (valores[e.idEstacion] ?? '').trim()
        const n = t === '' ? null : Number(t)
        if (n !== null && (!Number.isInteger(n) || n < 1 || n > 720)) throw new Error(`${e.nombre}: pon un número entero de 1 a 720 horas, o déjalo vacío.`)
        await mesApi.horasAtraso(e.idEstacion, n)
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['mes'] })
      onCerrar()
    },
    onError: (e: Error) => setError(e.message),
  })
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Horas de atraso por estación</DialogTitle>
          <DialogDescription>
            Un bulto que lleva más horas que esto en su estación se marca como atrasado. Vacío = el de la estación madre o el general (24 h). Aplica de inmediato.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-border">
          {estaciones.map((e) => (
            <li key={e.idEstacion} className={cn('flex items-center justify-between gap-3 py-1.5', hijas.has(e.idEstacion) && 'pl-5')}>
              <Label htmlFor={`horas-${e.idEstacion}`} className="min-w-0 flex-1 truncate text-sm font-normal">
                {hijas.has(e.idEstacion) && '↳ '}
                {e.nombre} <span className="font-mono text-[10px] text-ink-faint">{e.codigo}</span>
              </Label>
              <Input
                id={`horas-${e.idEstacion}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={720}
                className="w-28"
                placeholder={`${e.limiteHoras} h`}
                value={valores[e.idEstacion] ?? ''}
                onChange={(ev) => {
                  setError(null)
                  setValores((v) => ({ ...v, [e.idEstacion]: ev.target.value }))
                }}
              />
            </li>
          ))}
        </ul>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button onClick={() => guardar.mutate()} disabled={cambios.length === 0 || guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : cambios.length ? `Guardar (${cambios.length})` : 'Guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Resumen({ titulo, valor, nota, alerta }: { titulo: string; valor: string; nota?: string; alerta?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2">
      <div className="text-[11px] font-semibold text-ink-muted">{titulo}</div>
      <div className={cn('text-xl font-bold tabular-nums text-ink', alerta && 'text-red-600')}>{valor}</div>
      {nota && <div className="text-[11px] text-ink-faint">{nota}</div>}
    </div>
  )
}

/**
 * Qué hay en cada estación ahora: tarjetas en el orden de la ruta con lo que tienen, lo más
 * viejo, lo urgente y lo vencido; un clic abre la lista de bultos. Solo lectura.
 */
export function EstacionesPage() {
  const { tienePermiso } = useAuth()
  const puedeConsolidado = tienePermiso('produccion.consolidado.ver')
  const puedeConfigurar = tienePermiso('produccion.configurar')
  const [idCliente, setIdCliente] = useState('')
  const [idTipoOrden, setIdTipoOrden] = useState('')
  const [consolidado, setConsolidado] = useState(false)
  const [abierta, setAbierta] = useState<number | 'transito' | null>(null)
  const [soloAtrasados, setSoloAtrasados] = useState(false)
  const [linea, setLinea] = useState('')
  const [configurando, setConfigurando] = useState(false)
  const [resumiendo, setResumiendo] = useState(false)
  // Pantalla de planta (TV): ocupa todo, sin filtros, y se refresca más seguido.
  const [pantalla, setPantalla] = useState(false)
  useEffect(() => {
    const salir = () => {
      if (!document.fullscreenElement) setPantalla(false)
    }
    document.addEventListener('fullscreenchange', salir)
    return () => document.removeEventListener('fullscreenchange', salir)
  }, [])
  const entrarPantalla = () => {
    setPantalla(true)
    void document.documentElement.requestFullscreen?.().catch(() => undefined)
  }
  const salirPantalla = () => {
    setPantalla(false)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  }

  const filtros: FiltrosEstaciones = {
    idCliente: idCliente ? Number(idCliente) : undefined,
    idTipoOrden: idTipoOrden ? Number(idTipoOrden) : undefined,
    soloAtrasados: soloAtrasados || undefined,
    idLineaPlanta: linea === '' ? undefined : Number(linea),
    consolidado: puedeConsolidado && consolidado,
  }
  const { data, isFetching, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ['mes', 'estaciones', filtros],
    queryFn: () => mesApi.estaciones(filtros),
    refetchInterval: pantalla ? 30_000 : 60_000,
    placeholderData: (previo) => previo,
  })
  const { ruta, aparte } = useMemo(() => armarGrupos(data?.estaciones ?? []), [data])
  const grupoAbierto = [...ruta, ...aparte].find((g) => g.estacion.idEstacion === abierta) ?? null
  const enPlanta = data ? sumar(data.total.enProceso, data.total.transito) : null
  const alcance = [
    data?.opciones.clientes.find((c) => String(c.idCliente) === idCliente)?.nombre,
    data?.opciones.tiposOrden.find((x) => String(x.idTipoOrden) === idTipoOrden)?.nombre,
    soloAtrasados ? 'Solo atrasados' : undefined,
    linea === '0' ? 'Sin línea' : linea ? `Línea ${data?.opciones.lineas.find((l) => String(l.idLineaPlanta) === linea)?.numero}` : undefined,
    filtros.consolidado ? 'Las dos empresas' : undefined,
  ].filter((x): x is string => !!x)

  return (
    <div className={cn(pantalla ? 'fixed inset-0 z-50 overflow-auto bg-background p-6' : 'mx-auto max-w-7xl p-4')} data-pantalla={pantalla || undefined}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-ink">{pantalla ? 'Planta ahora' : 'Estaciones'}</h1>
          <p className="text-sm text-ink-faint">
            Qué hay en cada estación ahora. Se actualiza solo cada {pantalla ? '30 segundos' : 'minuto'}.
            {dataUpdatedAt ? ` Actualizado ${haceCuanto(new Date(dataUpdatedAt).toISOString())}.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!pantalla && data && (
            <Button variant="outline" size="sm" onClick={() => setResumiendo(true)}>
              <Shirt className="size-4" aria-hidden />
              Resumen de prendas
            </Button>
          )}
          {puedeConfigurar && !pantalla && data && (
            <Button variant="outline" size="sm" onClick={() => setConfigurando(true)}>
              <Settings2 className="size-4" aria-hidden />
              Horas de atraso
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={cn('size-4', isFetching && 'animate-spin')} aria-hidden />
            Actualizar
          </Button>
          <Button variant="outline" size="sm" onClick={pantalla ? salirPantalla : entrarPantalla}>
            {pantalla ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            {pantalla ? 'Salir de pantalla completa' : 'Pantalla completa'}
          </Button>
        </div>
      </div>

      <div className={cn('mb-4 flex flex-wrap items-end gap-3', pantalla && 'hidden')}>
        <div className="min-w-0 sm:w-56">
          <Label className="mb-1 block text-xs">Cliente</Label>
          <Select value={idCliente || TODOS} onValueChange={(v) => setIdCliente(v === TODOS ? '' : v)}>
            <SelectTrigger className="w-full" aria-label="Cliente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos</SelectItem>
              {data?.opciones.clientes.map((c) => (
                <SelectItem key={c.idCliente} value={String(c.idCliente)}>
                  {c.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 sm:w-48">
          <Label className="mb-1 block text-xs">Tipo de orden</Label>
          <Select value={idTipoOrden || TODOS} onValueChange={(v) => setIdTipoOrden(v === TODOS ? '' : v)}>
            <SelectTrigger className="w-full" aria-label="Tipo de orden">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos</SelectItem>
              {data?.opciones.tiposOrden.map((t) => (
                <SelectItem key={t.idTipoOrden} value={String(t.idTipoOrden)}>
                  {t.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 sm:w-40">
          <Label className="mb-1 block text-xs">Línea</Label>
          <Select value={linea || TODOS} onValueChange={(v) => setLinea(v === TODOS ? '' : v)}>
            <SelectTrigger className="w-full" aria-label="Línea">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas</SelectItem>
              {data?.opciones.lineas.map((l) => (
                <SelectItem key={l.idLineaPlanta} value={String(l.idLineaPlanta)}>
                  Línea {l.numero}
                  {l.nombre ? ` · ${l.nombre}` : ''}
                </SelectItem>
              ))}
              <SelectItem value="0">Sin línea</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Checkbox checked={soloAtrasados} onCheckedChange={(v) => setSoloAtrasados(v === true)} />
          Solo atrasados
        </label>
        {puedeConsolidado && (
          <label className="flex items-center gap-2 pb-2 text-sm">
            <Checkbox checked={consolidado} onCheckedChange={(v) => setConsolidado(v === true)} />
            Las dos empresas
          </label>
        )}
        {(idCliente || idTipoOrden || soloAtrasados || linea) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setIdCliente('')
              setIdTipoOrden('')
              setSoloAtrasados(false)
              setLinea('')
            }}
          >
            Limpiar filtros
          </Button>
        )}
      </div>

      {error && <p className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700">No se pudo cargar. Se reintenta en un minuto.</p>}

      {data && enPlanta && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Resumen titulo="En planta" valor={piezasYardas(enPlanta)} nota={`${enPlanta.bultos} bulto(s) · ${data.ordenes} OP`} />
            <Resumen titulo="En tránsito" valor={piezasYardas(data.total.transito)} nota={`${data.total.transito.bultos} bulto(s) entre estaciones`} />
            <Resumen titulo="Atrasados" valor={piezasYardas(data.total.atrasados)} nota={`${data.total.atrasados.bultos} bulto(s) pasaron el límite de su estación`} alerta={data.total.atrasados.bultos > 0} />
            <Resumen titulo="Urgentes" valor={piezasYardas(data.total.urgentes)} nota={`${data.total.urgentes.bultos} bulto(s)`} alerta={data.total.urgentes.bultos > 0} />
            <Resumen titulo="Fecha del cliente vencida" valor={piezasYardas(data.total.vencidos)} nota={`${data.total.vencidos.bultos} bulto(s)`} alerta={data.total.vencidos.bultos > 0} />
          </div>

          {enPlanta.bultos === 0 && (
            <p className="mb-4 rounded-md border border-border bg-card p-3 text-sm text-ink-muted">
              {soloAtrasados ? 'Ningún bulto está atrasado' : 'Todavía no hay nada en las estaciones'}{idCliente || idTipoOrden || linea ? ' con estos filtros' : ''}. Los bultos aparecen aquí en cuanto se escanea su ingreso.
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {ruta.map((g) => (
              <TarjetaEstacion key={g.estacion.idEstacion} g={g} onAbrir={() => setAbierta(g.estacion.idEstacion)} />
            ))}
          </div>

          <h2 className="mt-6 mb-2 text-sm font-bold text-ink">En tránsito, en espera y fuera de ruta</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <TarjetaTransito t={data.transito} onAbrir={() => setAbierta('transito')} />
            {aparte.map((g) => (
              <TarjetaEstacion key={g.estacion.idEstacion} g={g} onAbrir={() => setAbierta(g.estacion.idEstacion)} />
            ))}
          </div>
        </>
      )}

      {resumiendo && data && (
        <ResumenPrendasDialog
          estaciones={data.estaciones}
          filtros={filtros}
          alcance={alcance}
          onCerrar={() => setResumiendo(false)}
        />
      )}
      {configurando && data && <ConfigurarAtraso estaciones={data.estaciones} onCerrar={() => setConfigurando(false)} />}
      {(grupoAbierto || abierta === 'transito') && <DetalleEstacion grupo={grupoAbierto} filtros={filtros} alcance={alcance} onCerrar={() => setAbierta(null)} />}
    </div>
  )
}
