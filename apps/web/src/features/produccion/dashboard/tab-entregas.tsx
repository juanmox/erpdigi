import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { dashboardApi } from './api'
import { Frase, Leyenda, Seccion, Selector, Vacio } from './componentes'
import { COLOR, diaCorto, diaLargo, numero, textoDias } from './formato'
import type { EntregasDashboard, FiltrosDashboard, TramoVencimiento } from './types'

const TRAMOS: Record<TramoVencimiento, { texto: string; color: string }> = {
  VENCIDA: { texto: 'Vencidas', color: COLOR.critico },
  HOY: { texto: 'Vencen hoy', color: COLOR.grave },
  UNO_A_TRES: { texto: 'En 1 a 3 días', color: COLOR.alerta },
  CUATRO_A_SIETE: { texto: 'En 4 a 7 días', color: COLOR.azul },
  MAS_DE_SIETE: { texto: 'En más de 7 días', color: COLOR.azulClaro },
}

type Modo = 'grafico' | 'tabla'

/** Cuántas filas de "las más urgentes" se dibujan de una vez: 300 filas harían la página interminable. */
const PAGINA = 20

export function TabEntregas({ filtros, refrescar }: { filtros: FiltrosDashboard; refrescar: number }) {
  const [modo, setModo] = useState<Modo>('grafico')
  const [visibles, setVisibles] = useState(PAGINA)
  const { data, error, isLoading } = useQuery({
    queryKey: ['mes', 'dashboard', 'entregas', filtros, refrescar],
    queryFn: () => dashboardApi.entregas(filtros),
    placeholderData: (previo) => previo,
  })

  if (error) return <p className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700">{error instanceof ApiError ? error.message : 'No se pudo cargar.'}</p>
  if (isLoading || !data) return <p className="py-8 text-center text-sm text-ink-muted">Cargando…</p>

  const maxVencidasEn = Math.max(1, ...data.vencidasEn.map((v) => v.ordenes))
  const sinPendientes = data.tramos.every((t) => t.ordenes === 0)

  return (
    <div>
      <Frase texto={data.frase} />

      <Seccion titulo="Lo que falta por exportar, según cuánto falta para la entrega" nota="Órdenes con la fecha del cliente en el rango que todavía no salen. Una orden con ítems en varias fechas se cuenta en cada tramo.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {data.tramos.map((t) => {
            const def = TRAMOS[t.tramo]
            return (
              <div key={t.tramo} className="rounded-lg border border-border border-l-4 bg-card p-3" style={{ borderLeftColor: def.color }}>
                <div className="text-xs font-medium text-ink-muted">{def.texto}</div>
                <div className="mt-0.5 text-2xl font-bold tabular-nums text-ink">{numero(t.ordenes)}</div>
                <div className="text-xs text-ink-faint">{numero(t.piezas)} piezas</div>
              </div>
            )
          })}
        </div>
        {data.antesDelRango.ordenes > 0 && (
          <p className="mt-2 text-xs text-ink-muted">
            Además hay <strong className="text-red-600">{numero(data.antesDelRango.ordenes)} órdenes vencidas</strong> ({numero(data.antesDelRango.piezas)} piezas) con fecha de entrega anterior a este rango. Amplía el rango para verlas.
          </p>
        )}
      </Seccion>

      {sinPendientes && data.totales.ordenes === 0 ? (
        <Vacio>No hay órdenes con fecha de entrega en este rango.</Vacio>
      ) : (
        <>
          <Seccion
            titulo="Entregas por día"
            nota="Órdenes que se debían entregar cada día y cómo van."
            acciones={
              <Selector
                etiqueta="Forma de ver"
                valor={modo}
                onCambiar={setModo}
                opciones={[
                  { valor: 'grafico', texto: 'Gráfico' },
                  { valor: 'tabla', texto: 'Tabla' },
                ]}
              />
            }
          >
            {modo === 'grafico' ? <ColumnasPorDia datos={data} /> : <TablaPorDia datos={data} />}
          </Seccion>

          <Seccion titulo="Dónde están las vencidas" nota="La estación del bulto más viejo de cada ítem vencido. “Sin iniciar” es lo que todavía no se ha escaneado.">
            {data.vencidasEn.length === 0 ? (
              <Vacio>No hay órdenes vencidas en este rango.</Vacio>
            ) : (
              <ul className="space-y-1.5">
                {data.vencidasEn.map((v) => (
                  <li key={v.donde} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[14rem_1fr_auto]">
                    <span className="truncate text-ink" title={v.donde}>{v.donde}</span>
                    <div className="order-3 col-span-2 h-4 overflow-hidden rounded bg-muted sm:order-none sm:col-span-1" role="img" aria-label={`${v.donde}: ${v.ordenes} órdenes vencidas`}>
                      <div className="h-full rounded-sm" style={{ width: `${(v.ordenes / maxVencidasEn) * 100}%`, background: v.sinIniciar ? COLOR.gris : COLOR.critico }} />
                    </div>
                    <span className="text-xs tabular-nums text-ink-muted sm:order-none">{numero(v.ordenes)} OP · {numero(v.piezas)} pzs</span>
                  </li>
                ))}
              </ul>
            )}
          </Seccion>

          <Seccion titulo="Las más urgentes" nota="Ítems sin exportar vencidos, que vencen hoy o dentro de 3 días; la fecha más antigua primero.">
            {data.criticas.filas.length === 0 ? (
              <Vacio>No hay ítems críticos en este rango.</Vacio>
            ) : (
              <div className="max-h-[32rem] overflow-auto rounded-lg border border-border bg-card">
                <table className="w-full min-w-[50rem] text-sm">
                  <thead className="sticky top-0 z-10 bg-card text-xs text-ink-muted shadow-[0_1px_0_var(--border)]">
                    <tr className="text-left">
                      <th className="px-3 py-2 font-medium">Orden</th>
                      <th className="px-3 py-2 font-medium">Ítem</th>
                      <th className="px-3 py-2 font-medium">Cliente</th>
                      <th className="px-3 py-2 font-medium">Tipo</th>
                      <th className="px-3 py-2 font-medium">Estilo</th>
                      <th className="px-3 py-2 font-medium">Entrega</th>
                      <th className="px-3 py-2 font-medium">Dónde está</th>
                      <th className="px-3 py-2 text-right font-medium">Piezas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.criticas.filas.slice(0, visibles).map((c) => {
                      const t = textoDias(c.dias)
                      return (
                        <tr key={`${c.op}-${c.item}`} className="border-t border-border">
                          <td className="px-3 py-1.5 whitespace-nowrap">
                            <Link className="font-medium text-[var(--accent-brand)] underline-offset-2 hover:underline" to={`/produccion/seguimiento?op=${c.op}`}>{c.op}</Link>
                          </td>
                          <td className="px-3 py-1.5 whitespace-nowrap text-ink-muted">{c.item}</td>
                          <td className="px-3 py-1.5">{c.cliente}</td>
                          <td className="px-3 py-1.5">{c.tipo}</td>
                          <td className="px-3 py-1.5">{c.estilo ?? '—'}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap">
                            <span className="tabular-nums">{diaLargo(c.fechaCliente)}</span>{' '}
                            <span className={cn('text-xs', t.clase)}>{t.texto}</span>
                          </td>
                          <td className="px-3 py-1.5">{c.donde}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums">{numero(c.piezas)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {data.criticas.filas.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-ink-faint">
                <span>
                  Mostrando {Math.min(visibles, data.criticas.filas.length)} de {numero(data.criticas.total)}.
                  {data.criticas.truncado && ' El tablero trae los 300 más antiguos: acota el rango o filtra por cliente para ver el resto.'}
                </span>
                {visibles < data.criticas.filas.length && (
                  <button type="button" className="font-medium text-[var(--accent-brand)] hover:underline" onClick={() => setVisibles((v) => v + PAGINA)}>
                    Mostrar {Math.min(PAGINA, data.criticas.filas.length - visibles)} más
                  </button>
                )}
              </div>
            )}
          </Seccion>
        </>
      )}
    </div>
  )
}

const SERIES: { clave: 'aTiempo' | 'pendiente' | 'tarde' | 'vencida'; texto: string; color: string }[] = [
  { clave: 'aTiempo', texto: 'Exportadas a tiempo', color: COLOR.bien },
  { clave: 'pendiente', texto: 'Pendientes', color: COLOR.azul },
  { clave: 'tarde', texto: 'Exportadas tarde', color: COLOR.grave },
  { clave: 'vencida', texto: 'Vencidas sin exportar', color: COLOR.critico },
]

/** Columnas apiladas, una por día de entrega. El detalle sale al pasar el mouse o con el foco. */
function ColumnasPorDia({ datos }: { datos: EntregasDashboard }) {
  const total = (d: EntregasDashboard['porDia'][number]) => SERIES.reduce((s, x) => s + d[x.clave].ordenes, 0)
  const maximo = Math.max(1, ...datos.porDia.map(total))
  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="flex h-44 items-end gap-1.5" style={{ minWidth: `${datos.porDia.length * 2.6}rem` }}>
          {datos.porDia.map((d) => {
            const t = total(d)
            const { letra, numero: n } = diaCorto(d.dia)
            return (
              <div key={d.dia} className="group relative flex h-full min-w-8 flex-1 flex-col justify-end" tabIndex={0} aria-label={`${diaLargo(d.dia)}: ${t} órdenes`}>
                <span className="mb-0.5 text-center text-xs font-medium tabular-nums text-ink-muted">{t || ''}</span>
                <div className="flex flex-col-reverse gap-0.5" style={{ height: `${(t / maximo) * 100}%`, minHeight: t ? 4 : 0 }}>
                  {SERIES.map((s) =>
                    d[s.clave].ordenes > 0 ? <div key={s.clave} className="w-full rounded-sm" style={{ background: s.color, flexGrow: d[s.clave].ordenes }} /> : null,
                  )}
                </div>
                <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden w-52 -translate-x-1/2 rounded-md border border-border bg-popover p-2 text-xs text-popover-foreground shadow-md group-hover:block group-focus:block">
                  <div className="mb-1 font-semibold">{diaLargo(d.dia)}</div>
                  {SERIES.map((s) => (
                    <div key={s.clave} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <span className="inline-block size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
                        {s.texto}
                      </span>
                      <span className="tabular-nums">{d[s.clave].ordenes} OP · {numero(d[s.clave].piezas)} pzs</span>
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-center text-xs text-ink-muted">
                  <div>{letra}</div>
                  <div className="tabular-nums">{n}</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="mt-2">
        <Leyenda items={SERIES.map((s) => ({ color: s.color, texto: s.texto }))} />
      </div>
    </div>
  )
}

function TablaPorDia({ datos }: { datos: EntregasDashboard }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[34rem] text-sm">
        <thead className="text-xs text-ink-muted">
          <tr className="text-right">
            <th className="px-3 py-2 text-left font-medium">Día de entrega</th>
            {SERIES.map((s) => (
              <th key={s.clave} className="px-3 py-2 font-medium">{s.texto}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.porDia.map((d) => (
            <tr key={d.dia} className="border-t border-border text-right tabular-nums">
              <td className="px-3 py-1.5 text-left">{diaLargo(d.dia)}</td>
              {SERIES.map((s) => (
                <td key={s.clave} className="px-3 py-1.5">{d[s.clave].ordenes || '·'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

