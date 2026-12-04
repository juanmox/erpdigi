import { cn } from '@/lib/utils'

/** El tipo de orden; "Normal" no se marca. */
export function InsigniaTipo({ tipo }: { tipo: { codigo: string; nombre: string } }) {
  if (tipo.codigo === 'NORMAL') return null
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-bold',
        tipo.codigo === 'RUSH' ? 'bg-red-600 text-white' : 'bg-accent-brand-soft text-accent-brand-strong',
      )}
    >
      {tipo.nombre}
    </span>
  )
}
