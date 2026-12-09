import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export type ItemTalonario = {
  idReposicion: number
  /** Lo que identifica la reposición en la lista (código de la reposición o su RQ). */
  etiqueta: string
  /** Para corregir: el número que ya tiene. */
  valorInicial?: string | null
}

/**
 * Pide SOLO el número del talonario físico, uno por reposición. Se usa al imprimir la
 * requisición por primera vez (paso 7) y para anotarlo o corregirlo después.
 *
 * Todos los números son obligatorios para continuar. Cerrarlo (Esc, clic afuera,
 * Cancelar) no hace nada: la impresión no sigue, y el número también se puede
 * anotar luego con la acción "Talonario" de Seguimiento.
 */
export function DialogoTalonario({
  items,
  titulo,
  descripcion,
  textoConfirmar,
  pendiente,
  onCerrar,
  onConfirmar,
}: {
  items: ItemTalonario[] | null
  titulo: string
  descripcion: string
  textoConfirmar: string
  pendiente: boolean
  onCerrar: () => void
  onConfirmar: (numeros: { idReposicion: number; numeroTalonario: string }[]) => void
}) {
  const [valores, setValores] = useState<Record<number, string>>({})

  // Cada vez que se abre arranca con lo que ya tenían (o vacío).
  useEffect(() => {
    setValores(Object.fromEntries((items ?? []).map((i) => [i.idReposicion, i.valorInicial ?? ''])))
  }, [items])

  const lista = items ?? []
  const completo = lista.length > 0 && lista.every((i) => (valores[i.idReposicion] ?? '').trim() !== '')

  function confirmar() {
    if (!completo || pendiente) return
    onConfirmar(lista.map((i) => ({ idReposicion: i.idReposicion, numeroTalonario: valores[i.idReposicion].trim() })))
  }

  return (
    <Dialog open={items != null} onOpenChange={(v) => !v && !pendiente && onCerrar()}>
      <DialogContent className="max-h-[85svh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descripcion}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            confirmar()
          }}
        >
          {lista.map((i, n) => (
            <div key={i.idReposicion} className="grid grid-cols-[8rem_1fr] items-center gap-2">
              <span className="truncate font-mono text-xs" title={i.etiqueta}>
                {i.etiqueta}
              </span>
              <Input
                value={valores[i.idReposicion] ?? ''}
                onChange={(e) => setValores((v) => ({ ...v, [i.idReposicion]: e.target.value }))}
                placeholder="Nº de talonario"
                maxLength={30}
                autoFocus={n === 0}
                aria-label={`Nº de talonario de ${i.etiqueta}`}
              />
            </div>
          ))}
          {/* Para que Enter envíe también cuando hay un solo campo. */}
          <button type="submit" hidden />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={pendiente}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={!completo || pendiente}>
            {pendiente ? 'Aplicando…' : textoConfirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
