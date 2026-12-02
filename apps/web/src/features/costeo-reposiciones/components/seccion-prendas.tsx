import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ItemDisponible, Pieza } from '../types'

/** Una prenda ya agregada a un defecto: ÍTEM + talla + pieza + cantidad. */
export interface LineaPrenda {
  idLineaProduccion: number
  /** El Item de la OP (`7013425919-2`). */
  codigoLine: string
  codigo: string
  idTalla: number
  talla: string
  idPieza: number
  pieza: string
  cantidad: number
}

const clave = (p: { idLineaProduccion: number; idTalla: number; idPieza: number }) =>
  `${p.idLineaProduccion}:${p.idTalla}:${p.idPieza}`

/** `7013425919-2 · BSNS-VB-0003W · XS 3 · S 8 · M 3`: lo que se ve en la OP impresa. */
function textoItem(i: ItemDisponible): string {
  const tallas = i.tallas.map((t) => `${t.nombre} ${t.cantidadPedida}`).join(' · ')
  return `${i.codigoLine} · ${i.codigo}${tallas ? ` · ${tallas}` : ''}`
}

/**
 * Qué se repuso en UN defecto: ÍTEM de la orden + talla + PIEZA + cantidad ("de la talla L del
 * ítem -2, 3 mangas").
 *
 * Se elige UN ítem y UNA pieza y se teclea la cantidad de cada talla que se repuso, todas de una
 * vez; para otra pieza se vuelve a agregar. "PRENDA COMPLETA" es una pieza más del catálogo. Se
 * elige por ÍTEM y no por producto porque el mismo producto aparece en varios ítems de una orden
 * (con tallas y cantidades distintas) y por producto no se sabe de cuál salió la prenda. Solo se
 * ofrece lo que la orden tiene: el servidor valida lo mismo.
 *
 * Las yardas de papel y tela son del defecto y NO se reparten entre prendas ni piezas: aquí solo
 * se dice qué y cuántas.
 */
export function SeccionPrendas({
  disponibles,
  piezas,
  tieneItems,
  obligatorio,
  prendas,
  onChange,
  onAdministrarPiezas,
  disabled,
}: {
  disponibles: ItemDisponible[]
  piezas: Pieza[]
  tieneItems: boolean
  /** En MATERIALES las prendas son opcionales: reponer una etiqueta no reemplaza la prenda. */
  obligatorio: boolean
  prendas: LineaPrenda[]
  onChange: (prendas: LineaPrenda[]) => void
  /** Si viene, se ofrece abrir el mantenimiento del catálogo de piezas. */
  onAdministrarPiezas?: () => void
  disabled?: boolean
}) {
  const [idLinea, setIdLinea] = useState('')
  const [idPieza, setIdPieza] = useState('')
  // Cantidades tecleadas por talla del ítem elegido (texto: vacío ≠ 0).
  const [cantidades, setCantidades] = useState<Record<number, string>>({})
  const [aviso, setAviso] = useState<string | null>(null)

  if (!tieneItems) {
    return (
      <p className="text-ink-faint rounded-md border border-dashed border-border p-3 text-xs">
        Esta orden no tiene ítems cargados (es de las migradas del legacy), así que la reposición se
        registra sin indicar prendas.
      </p>
    )
  }

  const item = disponibles.find((d) => String(d.idLineaProduccion) === idLinea)
  const pieza = piezas.find((p) => String(p.idPieza) === idPieza)

  function agregar() {
    if (!item) {
      setAviso('Elegí un ítem de la orden.')
      return
    }
    if (!pieza) {
      setAviso('Elegí la pieza repuesta (si fue toda la prenda, "PRENDA COMPLETA").')
      return
    }
    const nuevas: LineaPrenda[] = []
    for (const t of item.tallas) {
      const texto = (cantidades[t.idTalla] ?? '').trim()
      if (!texto) continue
      const n = Number(texto)
      if (!Number.isInteger(n) || n < 1) {
        setAviso(`La cantidad de ${t.nombre} tiene que ser un número entero de 1 o más.`)
        return
      }
      nuevas.push({
        idLineaProduccion: item.idLineaProduccion,
        codigoLine: item.codigoLine,
        codigo: item.codigo,
        idTalla: t.idTalla,
        talla: t.nombre,
        idPieza: pieza.idPieza,
        pieza: pieza.nombre,
        cantidad: n,
      })
    }
    if (nuevas.length === 0) {
      setAviso('Anotá la cantidad de al menos una talla.')
      return
    }
    // Mismo ítem + talla + pieza ya agregado: se suman, porque el servidor rechaza la
    // combinación repetida y el operario no tiene por qué saberlo.
    const resultado = [...prendas]
    for (const n of nuevas) {
      const i = resultado.findIndex((x) => clave(x) === clave(n))
      if (i >= 0) resultado[i] = { ...resultado[i], cantidad: resultado[i].cantidad + n.cantidad }
      else resultado.push(n)
    }
    onChange(resultado)
    // Se conserva el ítem (lo normal es reponer varias piezas del mismo) y se limpia lo demás
    // para que no se agregue dos veces sin querer.
    setCantidades({})
    setIdPieza('')
    setAviso(null)
  }

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label className="mb-1 block text-xs">Ítem de la orden</Label>
          <Select
            value={idLinea}
            onValueChange={(v) => {
              setIdLinea(v)
              setCantidades({})
              setAviso(null)
            }}
            disabled={disabled}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Elegir el ítem repuesto…" />
            </SelectTrigger>
            <SelectContent>
              {disponibles.map((d) => (
                <SelectItem key={d.idLineaProduccion} value={String(d.idLineaProduccion)}>
                  {textoItem(d)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {item && (
            <p className="text-ink-faint mt-1 text-[11px]">
              {item.estilo ? `${item.estilo} · ` : ''}
              {item.descripcion ?? item.codigo}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <div className="mb-1 flex items-center justify-between gap-2">
            <Label className="text-xs">Pieza</Label>
            {onAdministrarPiezas && (
              <button
                type="button"
                className="text-ink-faint text-xs underline underline-offset-2 hover:text-ink"
                onClick={onAdministrarPiezas}
              >
                Administrar piezas
              </button>
            )}
          </div>
          <Select
            value={idPieza}
            onValueChange={(v) => {
              setIdPieza(v)
              setAviso(null)
            }}
            disabled={disabled}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Elegir la pieza…" />
            </SelectTrigger>
            <SelectContent>
              {piezas.map((p) => (
                <SelectItem key={p.idPieza} value={String(p.idPieza)}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {item && (
        <div>
          <Label className="mb-1 block text-xs">Cantidad repuesta por talla</Label>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {item.tallas.map((t) => (
              <div key={t.idTalla} className="rounded border border-border p-1.5">
                <div className="flex items-baseline justify-between gap-1 text-xs">
                  <span className="font-medium text-ink">{t.nombre}</span>
                  <span className="text-ink-faint" title="Prendas pedidas en este ítem">
                    pedidas: {t.cantidadPedida}
                  </span>
                </div>
                <Input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  placeholder="0"
                  aria-label={`Cantidad de ${t.nombre}`}
                  value={cantidades[t.idTalla] ?? ''}
                  onChange={(e) => {
                    setCantidades((prev) => ({ ...prev, [t.idTalla]: e.target.value }))
                    setAviso(null)
                  }}
                  disabled={disabled}
                  className="mt-1 h-8"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={agregar} disabled={disabled}>
          Agregar
        </Button>
      </div>

      {aviso && <p className="text-destructive text-xs">{aviso}</p>}

      {prendas.length === 0 ? (
        <p className="text-ink-faint text-xs">
          {obligatorio
            ? 'Todavía no agregaste nada. Esta orden tiene ítems, así que cada defecto necesita al menos una prenda con su pieza.'
            : 'Opcional: si lo repuesto no es una prenda (una etiqueta, por ejemplo), no hace falta agregar nada.'}
        </p>
      ) : (
        <ul className="space-y-1">
          {prendas.map((p) => (
            <li
              key={clave(p)}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-border px-2 py-1.5 text-sm"
            >
              <span className="min-w-0 flex-1">
                <span className="font-mono text-xs">
                  {p.codigoLine} · {p.codigo}
                </span>{' '}
                · talla {p.talla} · <span className="font-medium">{p.pieza}</span>
              </span>
              <span className="tabular-nums">× {p.cantidad}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => onChange(prendas.filter((x) => clave(x) !== clave(p)))}
              >
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
