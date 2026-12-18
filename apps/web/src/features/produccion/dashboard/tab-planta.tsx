import { useQuery } from '@tanstack/react-query'
import { AlarmClock } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { dashboardApi } from './api'
import { Frase, Kpi, Leyenda, Seccion, Selector, Vacio } from './componentes'
import { COLOR, diaCorto, diaLargo, intensidad, numero, RAMPA } from './formato'
import type { FilaEstacionDashboard, FiltrosDashboard } from './types'

type Vista = 'flujo' | 'cierre'

export function TabPlanta({ filtros, refrescar }: { filtros: FiltrosDashboard; refrescar: number }) {
  const [vista, setVista] = useState<Vista>('flujo')
  const [celda, setCelda] = useState<{ vista: Vista; dia: string; estacion: FilaEstacionDashboard } | null>(null)
  const { data, error, isLoading } = useQuery({
    queryKey: ['mes', 'dashboard', 'planta', filtros, refrescar],
    queryFn: () => dashboardApi.planta(filtros),
    placeholderData: (previo) => previo,
  })

  if (error) return <p className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700">{error instanceof ApiError ? error.message : 'No se pudo cargar.'}</p>
  if (isLoading || !data) return <p className="py-8 text-center text-sm text-ink-muted">Cargando…</p>

  const atrasadas = data.estaciones.reduce((s, e) => s + e.ahora.atrasadas, 0)
  const matriz = data.estaciones.map((e) => ({ ...e, valores: vista === 'flujo' ? e.flujo : e.cierre }))
  const maximo = Math.max(0, ...matriz.flatMap((f) => f.valores.map((v) => v ?? 0)))
  const totalDias = vista === 'flujo' ? data.totalFlujo : data.totalCierre
  const maxAhora = Math.max(1, ...data.estaciones.map((e) => e.ahora.ordenes))
  const conAhora = data.estaciones.filter((e) => e.ahora.ordenes > 0)

  return (
    <div>
      <Frase texto={data.frase} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Órdenes en planta" valor={numero(data.kpis.enPlantaOrdenes)} nota={`${numero(data.kpis.enPlantaPiezas)} piezas · ${numero(data.kpis.enTransitoOrdenes)} en tránsito`} />
        <Kpi titulo="Entraron a planta" valor={numero(data.kpis.ingresaronRango)} nota="Primera lectura dentro del rango" />
        <Kpi titulo="Exportadas" valor={numero(data.kpis.exportadasRango)} nota="Órdenes completas que salieron en el rango" />
        <Kpi titulo="Atrasadas ahora" valor={numero(atrasadas)} nota="Pasaron el límite de horas de su estación" tono={atrasadas > 0 ? 'critico' : 'normal'} />
      </div>

      {!data.hayLecturas ? (
        <Vacio>Sin lecturas del MES en este rango. Las estaciones se llenan cuando la planta escanea el ingreso de las órdenes.</Vacio>
      ) : (
        <>
          <Seccion
            titulo={vista === 'flujo' ? 'Órdenes que pasaron por cada estación' : 'Órdenes que había en cada estación al cierre del día'}
            nota={vista === 'flujo' ? 'Cuántas órdenes distintas ingresaron a la estación cada día. Clic en un número para ver cuáles.' : 'Foto del final de cada día (lo que ya salió o está en tránsito no cuenta). Clic en un número para ver cuáles.'}
            acciones={
              <Selector
                etiqueta="Qué contar"
                valor={vista}
                onCambiar={setVista}
                opciones={[
                  { valor: 'flujo', texto: 'Pasaron' },
                  { valor: 'cierre', texto: 'Al cierre' },
                ]}
              />
            }
          >
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-xs text-ink-muted">
                    <th scope="col" className="sticky left-0 z-10 min-w-36 bg-card px-3 py-2 text-left font-medium">Estación</th>
                    {data.dias.map((d) => {
                      const { letra, numero: n } = diaCorto(d)
                      const finDeSemana = letra === 'S' || letra === 'D'
                      return (
                        <th key={d} scope="col" className={cn('min-w-10 px-1 py-2 text-center font-medium', finDeSemana && 'text-ink-faint', d === data.hoy && 'text-[var(--accent-brand)]')} title={diaLargo(d)}>
                          <div>{letra}</div>
                          <div className={cn('tabular-nums', d === data.hoy && 'font-bold')}>{n}</div>
                        </th>
                      )
                    })}
                    {vista === 'flujo' && <th scope="col" className="min-w-14 px-3 py-2 text-right font-medium">Total</th>}
                  </tr>
                </thead>
                <tbody>
                  {matriz.map((f) => (
                    <tr key={f.idEstacion} className="border-t border-border">
                      <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-1.5 text-left font-medium text-ink" title={f.subestaciones.length ? `Incluye: ${f.subestaciones.join(', ')}` : undefined}>
                        {f.nombre}
                        {f.fueraDeRuta && <span className="ml-1 text-xs font-normal text-ink-faint">(aparte)</span>}
                      </th>
                      {f.valores.map((v, i) => {
                        const dia = data.dias[i]
                        const color = v ? intensidad(v, maximo) : null
                        return (
                          <td key={dia} className="p-0.5 text-center">
                            {v === null ? (
                              <span className="text-ink-faint">—</span>
                            ) : v > 0 ? (
                              <button
                                type="button"
                                onClick={() => setCelda({ vista, dia, estacion: f })}
                                className="h-8 w-full min-w-9 rounded tabular-nums font-medium hover:ring-2 hover:ring-[var(--accent-brand)] focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none"
                                style={{ background: color?.fondo, color: color?.texto }}
                                aria-label={`${f.nombre}, ${diaLargo(dia)}: ${v} órdenes`}
                              >
                                {v}
                              </button>
                            ) : (
                              <span className="text-ink-faint">·</span>
                            )}
                          </td>
                        )
                      })}
                      {vista === 'flujo' && <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{numero(f.flujoTotal)}</td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border text-xs">
                    <th scope="row" className="sticky left-0 bg-card px-3 py-2 text-left font-semibold text-ink">{vista === 'flujo' ? 'Órdenes distintas' : 'Órdenes en planta'}</th>
                    {totalDias.map((v, i) => (
                      <td key={data.dias[i]} className="px-1 py-2 text-center font-semibold tabular-nums">{v === null ? '—' : v}</td>
                    ))}
                    {vista === 'flujo' && <td className="px-3 py-2 text-right font-semibold tabular-nums">{numero(data.totalFlujoRango)}</td>}
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted" aria-label="Cómo leer los colores">
              <span>Menos órdenes</span>
              <span className="flex gap-0.5" aria-hidden>
                {RAMPA.map((c) => (
                  <span key={c.fondo} className="inline-block h-3 w-6 rounded-sm" style={{ background: c.fondo }} />
                ))}
              </span>
              <span>Más órdenes{maximo > 0 ? ` (el máximo de esta tabla es ${numero(maximo)})` : ''}</span>
              <span className="text-ink-faint">· Sin color: ninguna</span>
            </div>
            <p className="mt-1.5 text-xs text-ink-faint">
              {vista === 'flujo'
                ? 'Una orden que pasa por varias estaciones se cuenta en cada una; el total de la fila de abajo no la repite. Montaje se suma a Diseño.'
                : 'Una orden se cuenta en la estación donde estaba escaneada a las 11:59 p. m. de ese día.'}
            </p>
          </Seccion>

          <Seccion titulo="Dónde está el trabajo ahora" nota="Órdenes en cada estación en este momento; en rojo, las que ya pasaron el límite de horas de la estación.">
            {conAhora.length === 0 ? (
              <Vacio>No hay nada en las estaciones ahora.</Vacio>
            ) : (
              <>
                <ul className="space-y-1.5">
                  {conAhora.map((e) => (
                    <li key={e.idEstacion} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[10rem_1fr_auto]">
                      <span className="truncate text-ink">{e.nombre}</span>
                      <div className="order-3 col-span-2 h-4 overflow-hidden rounded bg-muted sm:order-none sm:col-span-1" role="img" aria-label={`${e.nombre}: ${e.ahora.ordenes} órdenes, ${e.ahora.atrasadas} atrasadas`}>
                        <div className="flex h-full gap-0.5" style={{ width: `${(e.ahora.ordenes / maxAhora) * 100}%` }}>
                          <div className="h-full rounded-sm" style={{ background: COLOR.azul, flexGrow: e.ahora.ordenes - e.ahora.atrasadas }} />
                          {e.ahora.atrasadas > 0 && <div className="h-full rounded-sm" style={{ background: COLOR.critico, flexGrow: e.ahora.atrasadas }} />}
                        </div>
                      </div>
                      <span className="flex items-center gap-2 text-xs tabular-nums text-ink-muted">
                        {numero(e.ahora.ordenes)} OP · {numero(e.ahora.piezas)} pzs
                        {e.ahora.atrasadas > 0 && (
                          <span className="flex items-center gap-1 font-semibold text-red-600">
                            <AlarmClock className="size-3.5" aria-hidden />
                            {e.ahora.atrasadas} atrasada{e.ahora.atrasadas === 1 ? '' : 's'}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2">
                  <Leyenda items={[{ color: COLOR.azul, texto: 'Al día o por vencer' }, { color: COLOR.critico, texto: 'Atrasadas' }]} />
                </div>
              </>
            )}
          </Seccion>
        </>
      )}

      {celda && <DetalleCelda filtros={filtros} celda={celda} onCerrar={() => setCelda(null)} />}
    </div>
  )
}

function DetalleCelda({ filtros, celda, onCerrar }: { filtros: FiltrosDashboard; celda: { vista: Vista; dia: string; estacion: FilaEstacionDashboard }; onCerrar: () => void }) {
  const { data, error, isLoading } = useQuery({
    queryKey: ['mes', 'dashboard', 'celda', filtros, celda.vista, celda.dia, celda.estacion.idEstacion],
    queryFn: () => dashboardApi.celda(filtros, celda.vista, celda.dia, celda.estacion.idEstacion),
  })
  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-hidden">
        <div className="flex max-h-[80vh] min-w-0 flex-col">
          <DialogHeader>
            <DialogTitle>
              {celda.estacion.nombre} · {diaLargo(celda.dia)}
            </DialogTitle>
            <p className="text-sm text-ink-muted">{celda.vista === 'flujo' ? 'Órdenes que ingresaron ese día' : 'Órdenes que había al cierre del día'}</p>
          </DialogHeader>
          {isLoading && <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p>}
          {error && <p className="py-6 text-center text-sm text-red-600">No se pudo cargar.</p>}
          {data && (
            <div className="min-h-0 overflow-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-ink-muted">
                  <tr className="text-left">
                    <th className="px-2 py-1.5 font-medium">OP</th>
                    <th className="px-2 py-1.5 font-medium">Cliente</th>
                    <th className="px-2 py-1.5 font-medium">Tipo</th>
                    <th className="px-2 py-1.5 text-right font-medium">Piezas</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ordenes.map((o) => (
                    <tr key={o.op} className="border-t border-border">
                      <td className="px-2 py-1.5">
                        <Link className="font-medium text-[var(--accent-brand)] underline-offset-2 hover:underline" to={`/produccion/seguimiento?op=${o.op}`}>{o.op}</Link>
                      </td>
                      <td className="px-2 py-1.5">{o.cliente}</td>
                      <td className="px-2 py-1.5">{o.tipo}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{numero(o.piezas)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.truncado && <p className="py-2 text-center text-xs text-ink-faint">Se muestran las primeras {data.ordenes.length} de {numero(data.total)} órdenes.</p>}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
