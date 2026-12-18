import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { haceCuanto } from '../utiles'
import { dashboardApi } from './api'
import { diaMes } from './formato'
import { TabEntregas } from './tab-entregas'
import { TabPlanta } from './tab-planta'
import { TabTipos } from './tab-tipos'
import type { FiltrosDashboard } from './types'

const TODOS = '__todos__'
type Periodo = 'actual' | 'anterior' | 'proxima' | 'rango'

const PERIODOS: { valor: Periodo; texto: string }[] = [
  { valor: 'actual', texto: 'Semana actual' },
  { valor: 'anterior', texto: 'Semana anterior' },
  { valor: 'proxima', texto: 'Próxima semana' },
  { valor: 'rango', texto: 'Rango de fechas' },
]

/**
 * Dashboard Prod.: la historia del MES en tres páginas. Planta (qué pasó en las
 * estaciones), Entregas (qué se vence) y Tipos y exportación (qué clase de
 * trabajo es y qué sale). Los filtros viven en la URL: el enlace se comparte tal cual.
 */
export function DashboardProdPage() {
  const [params, setParams] = useSearchParams()
  const [refrescar, setRefrescar] = useState(0)
  const [ultima, setUltima] = useState(() => new Date().toISOString())

  const periodo = (params.get('periodo') as Periodo | null) ?? 'actual'
  const tab = params.get('tab') ?? 'planta'
  const opciones = useQuery({ queryKey: ['mes', 'dashboard', 'opciones'], queryFn: dashboardApi.opciones, staleTime: 5 * 60_000 })
  const op = opciones.data

  const cambiar = (cambios: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null || v === '') n.delete(k)
      else n.set(k, v)
    }
    setParams(n, { replace: true })
  }

  const semana = op ? (periodo === 'rango' ? null : op.semanas[periodo]) : null
  const desde = periodo === 'rango' ? (params.get('desde') ?? op?.semanas.actual.desde) : semana?.desde
  const hasta = periodo === 'rango' ? (params.get('hasta') ?? op?.semanas.actual.hasta) : semana?.hasta
  const consolidado = !!op?.puedeConsolidado && params.get('consolidado') === 'true'
  const idCliente = params.get('cliente')
  const deporte = params.get('deporte')
  const idEstilo = params.get('estilo')

  const filtros: FiltrosDashboard | null =
    desde && hasta
      ? {
          desde,
          hasta,
          idCliente: idCliente ? Number(idCliente) : undefined,
          deporte: deporte || undefined,
          idEstilo: idEstilo ? Number(idEstilo) : undefined,
          consolidado,
        }
      : null

  const hayFiltros = !!(idCliente || deporte || idEstilo)
  const actualizar = () => {
    setRefrescar((n) => n + 1)
    setUltima(new Date().toISOString())
  }

  return (
    <div className="mx-auto max-w-7xl p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-ink">Dashboard Prod.</h1>
          <p className="text-sm text-ink-faint">
            {semana
              ? `Semana ${semana.semana} · ${diaMes(semana.desde)} al ${diaMes(semana.hasta)} de ${semana.anio}`
              : desde && hasta
                ? `Del ${diaMes(desde)} al ${diaMes(hasta)}`
                : 'Cargando…'}
            {' · '}Actualizado {haceCuanto(ultima)}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={actualizar}>
          <RefreshCw className="size-4" aria-hidden />
          Actualizar
        </Button>
      </div>

      <div className="mb-4 space-y-3 rounded-lg border border-border bg-card p-3">
        <div role="group" aria-label="Período" className="flex flex-wrap gap-1.5">
          {PERIODOS.map((p) => (
            <button
              key={p.valor}
              type="button"
              aria-pressed={periodo === p.valor}
              onClick={() => cambiar({ periodo: p.valor === 'actual' ? null : p.valor, ...(p.valor === 'rango' ? {} : { desde: null, hasta: null }) })}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                periodo === p.valor ? 'border-[var(--accent-brand)] bg-[var(--accent-brand)] text-white' : 'border-border text-ink-muted hover:text-ink',
              )}
            >
              {p.texto}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {periodo === 'rango' && (
            <>
              <div>
                <Label className="mb-1 block text-xs">Desde</Label>
                <Input type="date" className="w-40" value={desde ?? ''} onChange={(e) => cambiar({ desde: e.target.value })} />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Hasta</Label>
                <Input type="date" className="w-40" value={hasta ?? ''} onChange={(e) => cambiar({ hasta: e.target.value })} />
              </div>
            </>
          )}
          <Filtro etiqueta="Cliente" ancho="sm:w-56" valor={idCliente} onCambiar={(v) => cambiar({ cliente: v })} opciones={op?.clientes.map((c) => ({ valor: String(c.id), texto: c.nombre })) ?? []} />
          <Filtro etiqueta="Deporte" ancho="sm:w-44" valor={deporte} onCambiar={(v) => cambiar({ deporte: v })} opciones={op?.deportes.map((d) => ({ valor: d, texto: d })) ?? []} />
          <Filtro etiqueta="Estilo" ancho="sm:w-44" valor={idEstilo} onCambiar={(v) => cambiar({ estilo: v })} opciones={op?.estilos.map((e) => ({ valor: String(e.id), texto: e.nombre })) ?? []} />
          {op?.puedeConsolidado && (
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Checkbox checked={consolidado} onCheckedChange={(v) => cambiar({ consolidado: v === true ? 'true' : null })} />
              Las dos empresas
            </label>
          )}
          {hayFiltros && (
            <Button variant="ghost" size="sm" onClick={() => cambiar({ cliente: null, deporte: null, estilo: null })}>
              Limpiar filtros
            </Button>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => cambiar({ tab: v === 'planta' ? null : v })}>
        <TabsList>
          <TabsTrigger value="planta">Planta</TabsTrigger>
          <TabsTrigger value="entregas">Entregas</TabsTrigger>
          <TabsTrigger value="tipos">Tipos y exportación</TabsTrigger>
        </TabsList>
        {filtros && (
          <>
            <TabsContent value="planta" className="pt-2">
              <TabPlanta filtros={filtros} refrescar={refrescar} />
            </TabsContent>
            <TabsContent value="entregas" className="pt-2">
              <TabEntregas filtros={filtros} refrescar={refrescar} />
            </TabsContent>
            <TabsContent value="tipos" className="pt-2">
              <TabTipos filtros={filtros} refrescar={refrescar} />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  )
}

function Filtro({ etiqueta, ancho, valor, onCambiar, opciones }: { etiqueta: string; ancho: string; valor: string | null; onCambiar: (v: string | null) => void; opciones: { valor: string; texto: string }[] }) {
  return (
    <div className={cn('min-w-0', ancho)}>
      <Label className="mb-1 block text-xs">{etiqueta}</Label>
      <Select value={valor || TODOS} onValueChange={(v) => onCambiar(v === TODOS ? null : v)}>
        <SelectTrigger className="w-full" aria-label={etiqueta}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODOS}>Todos</SelectItem>
          {opciones.map((o) => (
            <SelectItem key={o.valor} value={o.valor}>
              {o.texto}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
