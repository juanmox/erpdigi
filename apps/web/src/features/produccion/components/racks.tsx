import { useQuery } from '@tanstack/react-query'
import { cantidadCorta } from '@/lib/cantidad-orden'
import { cn } from '@/lib/utils'
import { mesApi } from '../api'
import type { FiltrosEstaciones } from '../types'

/** Los racks de Supermercado o Pre-confección: qué tote hay en cada nivel y qué lleva. */
export function VistaRacks({ idEstacion, filtros }: { idEstacion: number; filtros: FiltrosEstaciones }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['mes', 'racks', idEstacion, filtros.consolidado],
    queryFn: () => mesApi.racks(idEstacion, { consolidado: filtros.consolidado }),
    refetchInterval: 60_000,
  })
  if (isLoading) return <p className="py-6 text-center text-sm text-ink-faint">Cargando…</p>
  if (error || !data) return <p className="py-6 text-center text-sm text-red-600">No se pudieron cargar los racks.</p>
  if (data.racks.length === 0)
    return <p className="py-6 text-center text-sm text-ink-faint">Esta estación no tiene racks. Se agregan en Configuración de planta.</p>
  return (
    <div className="space-y-4">
      {data.racks.map((r) => (
        <section key={r.codigo}>
          <h3 className="mb-1 text-sm font-bold text-ink">
            Rack {r.codigo}
            {r.nombre && <span className="font-normal text-ink-muted"> · {r.nombre}</span>}
          </h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {r.niveles.map((n) => (
              <li key={n.numero} className="flex flex-wrap items-center gap-2 p-2">
                <span className="w-16 shrink-0 text-xs font-semibold text-ink-muted">Nivel {n.numero}</span>
                {n.totes.length === 0 && <span className="text-xs text-ink-faint">Libre</span>}
                {n.totes.map((t) => (
                  <span
                    key={t.numero}
                    title={t.ordenes.join(', ')}
                    className={cn('rounded-md border px-2 py-1 text-xs', t.bultos > 0 ? 'border-accent-brand bg-accent-brand-soft text-ink' : 'border-dashed border-border text-ink-faint')}
                  >
                    <b>Tote {t.numero}</b>
                    {t.bultos > 0 ? ` · ${cantidadCorta(t.piezas, t.yardas)}${t.yardas > 0 && t.piezas === 0 ? '' : ' pz'} · ${t.ordenes.length === 1 ? t.ordenes[0] : `${t.ordenes.length} OP`}` : ' · vacío'}
                  </span>
                ))}
              </li>
            ))}
            {r.niveles.length === 0 && <li className="p-2 text-xs text-ink-faint">Sin niveles</li>}
          </ul>
        </section>
      ))}
    </div>
  )
}
