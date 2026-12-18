import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Kpi({ titulo, valor, nota, tono }: { titulo: string; valor: string; nota?: ReactNode; tono?: 'critico' | 'normal' }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-xs font-medium text-ink-muted">{titulo}</div>
      <div className={cn('mt-0.5 text-2xl font-bold tabular-nums text-ink', tono === 'critico' && 'text-red-600')}>{valor}</div>
      {nota && <div className="mt-0.5 text-xs text-ink-faint">{nota}</div>}
    </div>
  )
}

/** La frase con que abre cada pestaña: lo que hay que entender antes de mirar los números. */
export function Frase({ texto }: { texto: string }) {
  return (
    <p className="mb-4 rounded-lg border-l-4 border-[var(--accent-brand)] bg-[var(--accent-brand-soft)] px-4 py-3 text-sm font-medium text-ink">{texto}</p>
  )
}

export function Seccion({ titulo, nota, acciones, children }: { titulo: string; nota?: ReactNode; acciones?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-ink">{titulo}</h2>
          {nota && <p className="text-xs text-ink-faint">{nota}</p>}
        </div>
        {acciones}
      </div>
      {children}
    </section>
  )
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed border-border bg-card p-4 text-center text-sm text-ink-muted">{children}</p>
}

/** Dos o tres opciones excluyentes, en una sola pieza. */
export function Selector<T extends string>({ valor, opciones, onCambiar, etiqueta }: { valor: T; opciones: { valor: T; texto: string }[]; onCambiar: (v: T) => void; etiqueta: string }) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex rounded-md border border-border bg-card p-0.5">
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => onCambiar(o.valor)}
          className={cn('rounded px-3 py-1 text-xs font-medium transition-colors', valor === o.valor ? 'bg-[var(--accent-brand)] text-white' : 'text-ink-muted hover:text-ink')}
        >
          {o.texto}
        </button>
      ))}
    </div>
  )
}

export function Leyenda({ items }: { items: { color: string; texto: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
      {items.map((i) => (
        <li key={i.texto} className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.texto}
        </li>
      ))}
    </ul>
  )
}
