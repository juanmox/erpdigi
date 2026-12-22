import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/features/auth/auth-context'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { fuentePapelApi } from '../fuente-papel-api'

const TOPE = 100
const yd = (n: number | null) => (n === null ? '—' : n.toFixed(4))
const total = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('es-GT', { maximumFractionDigits: 2 })} yd`

/** Receta contra Consumo Estándar, y el interruptor que decide cuál usa el rollo. */
export function ModalComparacionReceta({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { tienePermiso } = useAuth()
  const puedeConfigurar = tienePermiso('costeo.consumo.configurar_fuente')
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: ['costeo', 'comparacion-receta'],
    queryFn: fuentePapelApi.comparacion,
    enabled: open,
  })
  const { data: estado } = useQuery({
    queryKey: ['costeo', 'fuente-papel'],
    queryFn: fuentePapelApi.estado,
    enabled: open,
  })
  const [soloLiberadas, setSoloLiberadas] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const q = busqueda.trim().toLowerCase()
  const filas = (data?.filas ?? []).filter(
    (f) => (!soloLiberadas || f.liberada) && (!q || `${f.producto} ${f.desarrollo}`.toLowerCase().includes(q)),
  )

  async function cambiar(activo: boolean) {
    setError(null)
    setOcupado(true)
    try {
      await fuentePapelApi.cambiar(activo)
      setConfirmar(false)
      queryClient.invalidateQueries({ queryKey: ['costeo'] })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cambiar')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-5xl grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Receta vs Consumo Estándar</DialogTitle>
        </DialogHeader>

        <div
          className={cn('space-y-2 rounded-md border p-3 text-sm', estado?.activo && 'border-accent-brand bg-muted')}
        >
          <p className="font-semibold">
            El rollo descuenta hoy según:{' '}
            {estado?.activo
              ? 'la receta en las tallas liberadas, y Consumo Estándar en las demás'
              : 'Consumo Estándar (siempre)'}
          </p>
          {data && (
            <p className="text-muted-foreground">
              {data.resumen.tallasLiberadas} talla(s) liberada(s) en {data.resumen.productosLiberados} producto(s). Con
              lo enviado en los últimos {data.dias} días, esas tallas habrían descontado{' '}
              <strong>{total(data.resumen.ydCambioLiberadas)}</strong> de diferencia.
            </p>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {puedeConfigurar &&
            estado &&
            (!confirmar ? (
              <Button size="sm" variant={estado.activo ? 'outline' : 'default'} onClick={() => setConfirmar(true)}>
                {estado.activo ? 'Volver a usar solo Consumo Estándar' : 'Usar las recetas liberadas en esta empresa'}
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  {estado.activo
                    ? 'Los envíos nuevos vuelven a Consumo Estándar. Lo ya enviado no cambia.'
                    : 'Desde ahora, las tallas liberadas descuentan del rollo lo que dice su receta. Lo ya enviado no cambia.'}
                </span>
                <Button size="sm" disabled={ocupado} onClick={() => cambiar(!estado.activo)}>
                  Confirmar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmar(false)}>
                  Cancelar
                </Button>
              </div>
            ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Input
            className="max-w-xs"
            placeholder="Buscar producto…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <Checkbox
              id="solo-liberadas"
              checked={soloLiberadas}
              onCheckedChange={(v) => setSoloLiberadas(v === true)}
            />
            <Label htmlFor="solo-liberadas" className="text-sm font-normal">
              Solo liberadas
            </Label>
          </div>
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => fuentePapelApi.excel()}>
            Exportar a Excel
          </Button>
        </div>

        <div className="min-w-0 overflow-x-auto rounded-md border">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead>Talla</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Receta (yd)</TableHead>
                <TableHead className="text-right">Estándar (yd)</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
                <TableHead className="text-right">Piezas</TableHead>
                <TableHead className="text-right">Cambio (yd)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.slice(0, TOPE).map((f) => (
                <TableRow key={`${f.producto}|${f.talla}`}>
                  <TableCell className="font-medium">{f.producto}</TableCell>
                  <TableCell>{f.talla}</TableCell>
                  <TableCell>
                    {f.liberada ? (
                      'Liberada'
                    ) : f.porRevisar > 0 ? (
                      <span className="text-amber-700">Sin revisar</span>
                    ) : (
                      'Sin liberar'
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{yd(f.ydReceta)}</TableCell>
                  <TableCell className="text-right tabular-nums">{yd(f.ydEstandar)}</TableCell>
                  <TableCell
                    className={cn(
                      'text-right tabular-nums',
                      f.desvio !== null && Math.abs(f.desvio) > 0.15 && 'text-destructive font-semibold',
                    )}
                  >
                    {f.desvio === null ? '—' : `${f.desvio > 0 ? '+' : ''}${Math.round(f.desvio * 100)} %`}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{f.piezas || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.ydCambio ? total(f.ydCambio) : '—'}</TableCell>
                </TableRow>
              ))}
              {data && filas.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-muted-foreground text-center">
                    Ninguna receta con papel de rollo coincide
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground text-xs">
          {data ? `${Math.min(filas.length, TOPE)} de ${filas.length} filas (el Excel trae todas)` : 'Cargando…'}
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
