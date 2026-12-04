import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { ItemParaMover, Seleccion } from '../types'
import { claveBulto, estadoTexto, sePuedeMarcar, tallasTexto } from '../utiles'
import { InsigniaTipo } from './insignia-tipo'

/** Un ítem leído, con sus bultos: cuáles se mueven y cuánto de cada uno. */
export function TarjetaItem({
  item,
  tipo,
  seleccion,
  onCambiar,
}: {
  item: ItemParaMover
  tipo: 'OP' | 'BULTO'
  seleccion: Seleccion
  onCambiar: (clave: string, valor: Seleccion[string]) => void
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <b className="text-ink">{item.codigoLine}</b>
        <span className="text-sm text-ink">{item.producto}</span>
        <InsigniaTipo tipo={item.tipoOrden} />
        <span className="ml-auto text-xs text-ink-muted">{item.ruta ? `Ruta ${item.ruta.numero}` : 'Sin ruta'}</span>
      </div>
      <div className="text-xs break-words text-ink-faint">{tallasTexto(item)}</div>
      {item.descuadre > 0 && (
        <div className="mt-1 text-xs font-semibold text-red-600">
          La cantidad del ítem bajó: en el MES sobran {item.descuadre}.
        </div>
      )}
      {item.bultos.length === 0 && <div className="mt-2 text-sm text-ink-faint">El ítem no tiene cantidad.</div>}
      <ul className="mt-2 space-y-1.5">
        {item.bultos.map((b) => {
          const clave = claveBulto(item.idLinea, b.idBulto)
          const valor = seleccion[clave]
          const posible = sePuedeMarcar(tipo, b.nivel)
          const cantidad = Number(valor?.cantidad)
          const parcial = valor?.marcado && cantidad > 0 && cantidad < b.cantidad
          return (
            <li
              key={clave}
              className={cn(
                'rounded-lg border p-2',
                valor?.marcado ? (b.nivel === 'OK' ? 'border-emerald-600/60 bg-emerald-500/10' : 'border-amber-500 bg-amber-500/15') : 'border-border',
                !posible && 'opacity-55',
              )}
            >
              <div className="flex items-center gap-3">
                <Checkbox
                  className="size-6"
                  checked={!!valor?.marcado}
                  disabled={!posible}
                  aria-label={`Mover ${b.codigo ?? 'lo por iniciar'} de ${item.codigoLine}`}
                  onCheckedChange={(v) => onCambiar(clave, { ...valor, marcado: v === true })}
                />
                <label className="min-w-0 flex-1 text-sm">
                  <span className="font-semibold text-ink">{estadoTexto(b.estado, b.estacion)}</span>
                  {b.codigo && <span className="ml-1 font-mono text-xs text-ink-faint">{b.codigo}</span>}
                </label>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={b.cantidad}
                  disabled={!posible}
                  value={valor?.cantidad ?? ''}
                  aria-label={`Cantidad de ${item.codigoLine}`}
                  aria-invalid={valor?.marcado && !(Number.isInteger(cantidad) && cantidad >= 1 && cantidad <= b.cantidad)}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => onCambiar(clave, { marcado: true, cantidad: e.target.value })}
                  className="h-10 w-20 text-right text-base font-bold"
                />
                <span className="w-12 text-sm text-ink-muted">
                  / {b.cantidad}
                  {item.unidad === 'yd' ? ' yd' : ''}
                </span>
              </div>
              {b.mensaje && (
                <div className={cn('mt-1 pl-9 text-xs font-medium', b.nivel === 'AVISO' ? 'text-amber-700 dark:text-amber-400' : 'text-ink-muted')}>
                  {b.mensaje}
                </div>
              )}
              {parcial && (
                <div className="mt-1 pl-9 text-xs text-ink-muted">
                  Se separa: quedan {b.cantidad - cantidad} donde está y sale un bulto con etiqueta.
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
