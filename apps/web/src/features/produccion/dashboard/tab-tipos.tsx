import { useQuery } from '@tanstack/react-query'
import { Flame } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { dashboardApi } from './api'
import { Frase, Kpi, Leyenda, Seccion, Vacio } from './componentes'
import { COLOR, diaLargo, numero, textoDias } from './formato'
import type { FiltrosDashboard } from './types'

export function TabTipos({ filtros, refrescar }: { filtros: FiltrosDashboard; refrescar: number }) {
  const { data, error, isLoading } = useQuery({
    queryKey: ['mes', 'dashboard', 'tipos', filtros, refrescar],
    queryFn: () => dashboardApi.tipos(filtros),
    placeholderData: (previo) => previo,
  })

  if (error) return <p className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700">{error instanceof ApiError ? error.message : 'No se pudo cargar.'}</p>
  if (isLoading || !data) return <p className="py-8 text-center text-sm text-ink-muted">Cargando…</p>

  const k = data.kpis
  const maximo = Math.max(1, ...data.porTipo.map((t) => t.ordenes))

  return (
    <div>
      <Frase texto={data.frase} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Por exportar" valor={numero(k.aExportarOrdenes)} nota={`${numero(k.aExportarPiezas)} piezas con entrega en el rango`} />
        <Kpi titulo="Exportadas en el rango" valor={numero(k.exportadasOrdenes)} nota={`${numero(k.exportadasPiezas)} piezas que salieron esos días`} />
        <Kpi
          titulo="Salieron a tiempo"
          valor={k.aTiempoPct === null ? '—' : `${Math.round(k.aTiempoPct)} %`}
          nota="De lo exportado, lo que salió en o antes de la fecha del cliente"
          tono={k.aTiempoPct !== null && k.aTiempoPct < 90 ? 'critico' : 'normal'}
        />
        <Kpi titulo="Tiempo promedio en planta" valor={k.leadTimeDias === null ? '—' : `${k.leadTimeDias.toLocaleString('es-GT')} días`} nota="Desde que se creó la orden hasta que se exportó" />
      </div>

      <Seccion titulo="Qué clase de trabajo es" nota="Órdenes con fecha de entrega en el rango, por tipo.">
        {data.porTipo.length === 0 ? (
          <Vacio>No hay órdenes con fecha de entrega en este rango.</Vacio>
        ) : (
          <>
            <ul className="space-y-2">
              {data.porTipo.map((t) => (
                <li key={t.tipo} className="grid grid-cols-[6.5rem_1fr] items-center gap-3 text-sm sm:grid-cols-[9rem_1fr_17rem]">
                  <span className="flex items-center gap-1.5 font-medium text-ink">
                    {t.tipo === 'RUSH' && <Flame className="size-4 text-red-600" aria-hidden />}
                    {t.nombre}
                  </span>
                  <div className="h-5 overflow-hidden rounded bg-muted" role="img" aria-label={`${t.nombre}: ${t.pendientes.ordenes} por exportar y ${t.exportadas.ordenes} exportadas`}>
                    <div className="flex h-full gap-0.5" style={{ width: `${(t.ordenes / maximo) * 100}%` }}>
                      {t.exportadas.ordenes > 0 && <div className="h-full rounded-sm" style={{ background: COLOR.bien, flexGrow: t.exportadas.ordenes }} />}
                      {t.pendientes.ordenes > 0 && <div className="h-full rounded-sm" style={{ background: COLOR.azul, flexGrow: t.pendientes.ordenes }} />}
                    </div>
                  </div>
                  <span className="col-span-2 text-xs tabular-nums text-ink-muted sm:col-span-1">
                    {numero(t.ordenes)} OP · {numero(t.piezas)} pzs — <strong className="text-ink">{numero(t.pendientes.ordenes)}</strong> por exportar
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-2">
              <Leyenda items={[{ color: COLOR.azul, texto: 'Por exportar' }, { color: COLOR.bien, texto: 'Ya exportadas' }]} />
            </div>
          </>
        )}
      </Seccion>

      <Seccion titulo="Rush pendientes" nota="Las órdenes urgentes con entrega en el rango que todavía no salen.">
        {data.rush.length === 0 ? (
          <Vacio>No hay órdenes Rush pendientes en este rango.</Vacio>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="text-xs text-ink-muted">
                <tr className="text-left">
                  <th className="px-3 py-2 font-medium">Orden</th>
                  <th className="px-3 py-2 font-medium">Ítem</th>
                  <th className="px-3 py-2 font-medium">Cliente</th>
                  <th className="px-3 py-2 font-medium">Estilo</th>
                  <th className="px-3 py-2 font-medium">Entrega</th>
                  <th className="px-3 py-2 font-medium">Dónde está</th>
                  <th className="px-3 py-2 text-right font-medium">Piezas</th>
                </tr>
              </thead>
              <tbody>
                {data.rush.map((r) => {
                  const t = textoDias(r.dias)
                  return (
                    <tr key={`${r.op}-${r.item}`} className="border-t border-border">
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        <Link className="font-medium text-[var(--accent-brand)] underline-offset-2 hover:underline" to={`/produccion/seguimiento?op=${r.op}`}>{r.op}</Link>
                      </td>
                      <td className="px-3 py-1.5 whitespace-nowrap text-ink-muted">{r.item}</td>
                      <td className="px-3 py-1.5">{r.cliente}</td>
                      <td className="px-3 py-1.5">{r.estilo ?? '—'}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        <span className="tabular-nums">{diaLargo(r.fechaCliente)}</span> <span className={cn('text-xs', t.clase)}>{t.texto}</span>
                      </td>
                      <td className="px-3 py-1.5">{r.donde}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{numero(r.piezas)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>
    </div>
  )
}
