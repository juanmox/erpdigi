import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Pregunta si las requisiciones SALIERON impresas, justo después de abrir el diálogo de
 * impresión del navegador. El navegador no avisa si la persona imprimió o cerró ese
 * diálogo (Esc, clic afuera), así que lo confirma ella: hasta entonces las requisiciones
 * quedan numeradas en "Por imprimir" y no pasan a bodega.
 *
 * No se cierra con Esc ni con un clic afuera (justo lo que causaba el problema): hay que
 * elegir. «Decidir después» las deja en la cola, ya numeradas, para confirmarlas o
 * volver a imprimirlas más tarde.
 */
export function DialogoConfirmarImpresion({
  cantidad,
  etiquetas,
  pendiente,
  onSalieron,
  onReimprimir,
  onDespues,
}: {
  /** Cuántas se mandaron a imprimir (0 = cerrado). */
  cantidad: number
  etiquetas: string[]
  pendiente: boolean
  onSalieron: () => void
  onReimprimir: () => void
  onDespues: () => void
}) {
  return (
    <Dialog open={cantidad > 0}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[85svh] max-w-md overflow-y-auto"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {cantidad === 1 ? '¿Salió la requisición?' : `¿Salieron las ${cantidad} requisiciones?`}
          </DialogTitle>
          <DialogDescription>
            El navegador no avisa si se imprimió o se canceló. Confirmalo acá: si salieron bien, pasan a bodega; si no,
            siguen en «Por imprimir» con el mismo número y las podés mandar de nuevo sin que cuenten como copia.
          </DialogDescription>
        </DialogHeader>
        <p className="max-h-32 overflow-y-auto break-words font-mono text-xs text-ink-muted">{etiquetas.join(' · ')}</p>
        <DialogFooter className="sm:flex-wrap">
          <Button variant="ghost" onClick={onDespues} disabled={pendiente}>
            Decidir después
          </Button>
          <Button variant="outline" onClick={onReimprimir} disabled={pendiente}>
            No salieron, imprimir de nuevo
          </Button>
          <Button onClick={onSalieron} disabled={pendiente}>
            {pendiente ? 'Aplicando…' : cantidad === 1 ? 'Sí, salió bien' : 'Sí, salieron bien'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
