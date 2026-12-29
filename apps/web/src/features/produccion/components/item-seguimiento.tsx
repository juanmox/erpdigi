import { Printer } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import type { BultoMes, Estacion, ItemSeguimiento } from '../types'
import { conUnidad, dia, estadoTexto, fechaHora, haceCuanto, nombreTipoContenedor, tallasTexto, ubicacionTexto } from '../utiles'
import { InsigniaTipo } from './insignia-tipo'

/** La ruta del ítem con cuántas prendas hay hoy en cada paso. */
function Recorrido({ item, estaciones }: { item: ItemSeguimiento; estaciones: Estacion[] }) {
  if (!item.ruta) return <div className="text-xs text-ink-faint">Sin ruta: se sigue sin validar secuencia.</div>
  const porId = new Map(estaciones.map((e) => [e.idEstacion, e]))
  const pasos = item.ruta.pasos
  const pasoDe = (b: BultoMes) => {
    if (b.idEstacion === null) return null
    if (pasos.includes(b.idEstacion)) return b.idEstacion
    const padre = porId.get(b.idEstacion)?.idEstacionPadre
    return padre && pasos.includes(padre) ? padre : null
  }
  const aqui = new Map<number, number>()
  for (const b of item.bultos) {
    const p = pasoDe(b)
    if (p !== null) aqui.set(p, (aqui.get(p) ?? 0) + b.cantidad)
  }
  const masLejos = Math.max(-1, ...item.bultos.map((b) => (b.idEstacionRuta ? pasos.indexOf(b.idEstacionRuta) : -1)))
  return (
    <ol className="flex flex-wrap gap-1" aria-label={`Ruta ${item.ruta.numero}`}>
      {pasos.map((id, i) => {
        const cantidad = aqui.get(id)
        return (
          <li
            key={id}
            title={porId.get(id)?.nombre}
            className={cn(
              'flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold',
              cantidad
                ? 'border-accent-brand bg-accent-brand text-white'
                : i <= masLejos
                  ? 'border-emerald-600/40 bg-emerald-500/15 text-ink'
                  : 'border-border text-ink-faint',
            )}
          >
            {porId.get(id)?.codigo}
            {cantidad ? <span className="rounded bg-white/25 px-1">{cantidad}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}

export function TarjetaSeguimiento({
  item,
  estaciones,
  puedeCapturar,
  puedeCorregir,
  ocupado,
  onEtiqueta,
  onUnir,
  onAjustar,
  onCambiarLinea,
}: {
  item: ItemSeguimiento
  estaciones: Estacion[]
  puedeCapturar: boolean
  puedeCorregir: boolean
  ocupado: boolean
  onEtiqueta: (b: BultoMes) => void
  onUnir: (bultos: BultoMes[]) => void
  onAjustar: (b: BultoMes) => void
  onCambiarLinea?: (b: BultoMes) => void
}) {
  const [marcados, setMarcados] = useState<number[]>([])
  const elegidos = item.bultos.filter((b) => b.idBulto !== null && marcados.includes(b.idBulto))
  const mismoLugar = elegidos.every(
    (b) =>
      b.estado === elegidos[0].estado &&
      b.idEstacion === elegidos[0].idEstacion &&
      b.idLineaPlanta === elegidos[0].idLineaPlanta &&
      b.contenedor?.idContenedor === elegidos[0].contenedor?.idContenedor,
  )
  const puedeUnir = puedeCapturar && item.bultos.filter((b) => b.idBulto !== null).length > 1
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <b className="text-ink">{item.codigoLine}</b>
        <span className="text-sm text-ink">{item.producto}</span>
        <InsigniaTipo tipo={item.tipoOrden} />
        {item.fechaExportacion && (
          <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
            Exportado {fechaHora(item.fechaExportacion)}
          </span>
        )}
        <span className="ml-auto text-xs text-ink-muted">
          {item.ruta ? `Ruta ${item.ruta.numero} (${item.ruta.nombre}) · ` : ''}Cliente {dia(item.fechaCliente)}
        </span>
      </div>
      <div className="text-xs break-words text-ink-muted">{item.descripcion}</div>
      <div className="text-xs break-words text-ink-faint">
        {tallasTexto(item)}
        {item.impresion && ` · Impreso ${fechaHora(item.impresion.fecha)} en ${item.impresion.impresora} por ${item.impresion.usuario ?? '—'}`}
      </div>
      <Recorrido item={item} estaciones={estaciones} />
      {item.descuadre > 0 && (
        <div className="rounded-lg border border-red-600 bg-red-500/10 p-2 text-xs font-semibold text-red-700 dark:text-red-400">
          La cantidad del ítem bajó y en el MES sobran {item.descuadre}.
          {puedeCorregir ? ' Usá "Ajustar" en el bulto del que sobran.' : ' Pedile a supervisión que lo ajuste.'}
        </div>
      )}
      <ul className="divide-y divide-border">
        {item.bultos.map((b) => (
          <li key={b.idBulto ?? 'nuevo'} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm">
            {puedeUnir && (
              <Checkbox
                disabled={b.idBulto === null}
                checked={b.idBulto !== null && marcados.includes(b.idBulto)}
                aria-label={`Elegir ${b.codigo ?? 'por iniciar'} para unir`}
                onCheckedChange={(v) => setMarcados((m) => (v === true ? [...m, b.idBulto!] : m.filter((x) => x !== b.idBulto)))}
              />
            )}
            <b className="min-w-12 text-right tabular-nums">{conUnidad(b.cantidad, item.unidad)}</b>
            <span className="min-w-0 flex-1">
              {b.pista === 'CORTE' && <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[11px] font-bold text-ink-muted">Tela</span>}
              <span className="font-medium text-ink">{estadoTexto(b.estado, b.estacion, b.pista)}</span>
              {b.desde && <span className="ml-2 text-xs text-ink-faint">{haceCuanto(b.desde)}</span>}
              {b.lineaPlanta !== null && <span className="ml-2 text-xs font-bold text-ink">Línea {b.lineaPlanta}</span>}
              {b.contenedor && (
                <span className="ml-2 text-xs font-semibold text-ink-muted">
                  {nombreTipoContenedor(b.contenedor.tipo)} {b.contenedor.numero}
                  {b.contenedor.ubicacion && ` · ${ubicacionTexto(b.contenedor.ubicacion)}`}
                </span>
              )}
              {b.codigo && (
                <span className="ml-2 font-mono text-xs text-ink-faint">
                  {b.codigo}
                  {b.codigoOrigen && ` (de ${b.codigoOrigen})`}
                </span>
              )}
            </span>
            {puedeCapturar && onCambiarLinea && b.idBulto !== null && b.estado !== 'EXPORTADO' && (
              <Button variant="ghost" size="sm" onClick={() => onCambiarLinea(b)}>
                Cambiar línea
              </Button>
            )}
            {b.idBulto !== null && (
              <Button variant="ghost" size="sm" onClick={() => onEtiqueta(b)}>
                <Printer /> Etiqueta
              </Button>
            )}
            {puedeCorregir && item.descuadre > 0 && b.idBulto !== null && (
              <Button variant="outline" size="sm" onClick={() => onAjustar(b)}>
                Ajustar
              </Button>
            )}
          </li>
        ))}
      </ul>
      {elegidos.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={!mismoLugar || ocupado}
            onClick={() => {
              onUnir(elegidos)
              setMarcados([])
            }}
          >
            Unir {elegidos.length} bultos
          </Button>
          {!mismoLugar && <span className="text-xs text-ink-muted">Solo se unen los que están en el mismo lugar, estado, línea y tote.</span>}
        </div>
      )}
    </div>
  )
}
