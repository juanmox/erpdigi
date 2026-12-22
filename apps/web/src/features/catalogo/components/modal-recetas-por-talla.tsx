import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ImportPreviewDialog } from '@/components/shared/import-preview-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/features/auth/auth-context'
import { ApiError } from '@/lib/api'
import { recetaTallaApi, type RecetaPendiente, type ResumenPrellenado } from '../receta-talla-api'
import { ModalRecetaDesarrollo } from './modal-receta-desarrollo'

const PASO = 50

/** Recetas por completar, primero las que más se producen. */
export function ModalRecetasPorTalla({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { tienePermiso } = useAuth()
  const puedeEditar = tienePermiso('recetas.recetas.editar')
  const queryClient = useQueryClient()
  const { data: filas } = useQuery({
    queryKey: ['catalogo', 'receta-talla', 'pendientes'],
    queryFn: () => recetaTallaApi.pendientes(),
    enabled: open,
  })
  const [busqueda, setBusqueda] = useState('')
  const [soloPendientes, setSoloPendientes] = useState(true)
  const [mostrar, setMostrar] = useState(PASO)
  const [abierta, setAbierta] = useState<RecetaPendiente | null>(null)
  const [prellenado, setPrellenado] = useState<ResumenPrellenado | null>(null)
  const [importar, setImportar] = useState(false)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['catalogo'] })
    queryClient.invalidateQueries({ queryKey: ['recetas'] })
  }

  async function hacer(accion: () => Promise<void>) {
    setMensaje(null)
    setOcupado(true)
    try {
      await accion()
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof ApiError ? e.message : 'No se pudo completar' })
    } finally {
      setOcupado(false)
    }
  }

  const q = busqueda.trim().toLowerCase()
  const visibles = (filas ?? []).filter(
    (f) =>
      (!q || `${f.codigo} ${f.descripcion} ${f.producto ?? ''}`.toLowerCase().includes(q)) &&
      (!soloPendientes || f.porLlenar > 0 || f.porRevisar > 0 || f.liberadas < f.tallas),
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-6xl grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Recetas por talla</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">
          Ordenadas de mayor a menor cantidad de prendas (columna «Prendas»), contando las que tienen fecha de entrega en
          los últimos 90 días o más adelante. Llenando desde arriba empiezas por los productos que más se fabrican.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="max-w-xs"
            placeholder="Buscar producto o desarrollo…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <Checkbox
              id="solo-pendientes"
              checked={soloPendientes}
              onCheckedChange={(v) => setSoloPendientes(v === true)}
            />
            <Label htmlFor="solo-pendientes" className="text-sm font-normal">
              Solo con algo pendiente
            </Label>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {puedeEditar && (
              <Button
                variant="outline"
                size="sm"
                disabled={ocupado}
                onClick={() => hacer(async () => setPrellenado(await recetaTallaApi.previewPrellenar()))}
              >
                Prellenar sugeridos…
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={ocupado}
              onClick={() => hacer(() => recetaTallaApi.exportar())}
            >
              Exportar 100 pendientes
            </Button>
            {puedeEditar && (
              <Button variant="outline" size="sm" onClick={() => setImportar(true)}>
                Importar Excel
              </Button>
            )}
          </div>
        </div>

        {mensaje && (
          <Alert variant={mensaje.tipo === 'error' ? 'destructive' : 'default'}>
            <AlertDescription>{mensaje.texto}</AlertDescription>
          </Alert>
        )}

        {prellenado && (
          <div className="space-y-2 rounded-md border p-3 text-sm">
            <p className="font-semibold">Prellenar como “sugerido” las telas y el papel que faltan</p>
            <p>
              Se crearían <strong>{prellenado.valores.toLocaleString('es-GT')} valores</strong> en {prellenado.lineas}{' '}
              insumos de {prellenado.recetas} recetas. No cambia ningún costo de hoy, no pisa nada ya cargado y no
              libera ninguna talla: quedan en amarillo hasta que alguien los revise.
            </p>
            <ul className="text-muted-foreground list-disc pl-5 text-xs">
              {prellenado.sinTallaBase.length > 0 && (
                <li>{prellenado.sinTallaBase.length} receta(s) sin talla base: no se tocan.</li>
              )}
              {prellenado.sinCorrido.length > 0 && (
                <li>
                  {prellenado.sinCorrido.length} receta(s) sin más tallas conocidas (ni Consumo Estándar ni órdenes): no
                  se tocan.
                </li>
              )}
              {prellenado.sinReferencia > 0 && (
                <li>{prellenado.sinReferencia} valor(es) sin referencia para sugerir: quedan vacíos.</li>
              )}
            </ul>
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={ocupado || prellenado.valores === 0}
                onClick={() =>
                  hacer(async () => {
                    const r = await recetaTallaApi.prellenar()
                    setPrellenado(null)
                    setMensaje({ tipo: 'ok', texto: `${r.valores} valores sugeridos en ${r.recetas} recetas` })
                    invalidar()
                  })
                }
              >
                Prellenar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPrellenado(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        )}

        <div className="min-w-0 overflow-x-auto rounded-md border">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead>Producto / desarrollo</TableHead>
                <TableHead className="text-right">Prendas</TableHead>
                <TableHead>Base</TableHead>
                <TableHead className="text-right">Tallas</TableHead>
                <TableHead className="text-right">Por llenar</TableHead>
                <TableHead className="text-right">Por revisar</TableHead>
                <TableHead className="text-right">Liberadas</TableHead>
                <TableHead>Papel</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibles.slice(0, mostrar).map((f) => (
                <TableRow key={f.idDesarrollo}>
                  <TableCell className="max-w-72 whitespace-normal">
                    <span className="font-medium">{f.producto ?? '(sin producto)'}</span>
                    <span className="text-muted-foreground block text-xs">
                      {f.codigo} · {f.descripcion}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{f.piezas.toLocaleString('es-GT')}</TableCell>
                  <TableCell>{f.tallaBase ?? <span className="text-destructive">falta</span>}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.tallas}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.porLlenar || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.porRevisar || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {f.liberadas} de {f.tallas}
                  </TableCell>
                  <TableCell>{f.tienePapel ? 'Sí' : <span className="text-destructive">falta</span>}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setAbierta(f)}>
                      Abrir
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filas && visibles.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-muted-foreground text-center">
                    Ninguna receta coincide
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <div className="text-muted-foreground flex items-center gap-3 text-xs">
          <span>{filas ? `${Math.min(mostrar, visibles.length)} de ${visibles.length} recetas` : 'Cargando…'}</span>
          {visibles.length > mostrar && (
            <Button size="sm" variant="ghost" onClick={() => setMostrar(mostrar + PASO)}>
              Mostrar más
            </Button>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>

        {abierta && (
          <ModalRecetaDesarrollo
            desarrollo={abierta}
            open
            inicial="talla"
            onOpenChange={(v) => {
              if (!v) {
                setAbierta(null)
                invalidar()
              }
            }}
          />
        )}

        <ImportPreviewDialog
          open={importar}
          onOpenChange={setImportar}
          titulo="Importar recetas por talla"
          getKey={(f) => f.fila}
          getError={(f) => f.error}
          columnas={[
            { key: 'fila', header: 'Fila', render: (f) => f.fila },
            { key: 'des', header: 'Desarrollo', render: (f) => f.desarrollo },
            { key: 'insumo', header: 'Insumo', render: (f) => `${f.insumo}${f.area ? ` · ${f.area}` : ''}` },
            {
              key: 'cambios',
              header: 'Qué cambia',
              className: 'whitespace-normal',
              render: (f) => (
                <span className="text-xs">
                  {f.error && <span className="text-destructive block">{f.error}</span>}
                  {f.cambios.map((c) => `${c.talla}: ${c.antes ?? '—'} → ${c.despues}`).join(' · ')}
                  {f.validados > 0 && ` · ${f.validados} sugerido(s) quedan revisados`}
                  {f.avisos.map((a) => (
                    <span key={a} className="block text-amber-700">
                      {a}
                    </span>
                  ))}
                </span>
              ),
            },
          ]}
          onArchivoElegido={recetaTallaApi.previewImportar}
          onAplicar={async (validas) => {
            const r = await recetaTallaApi.aplicarImportar(validas)
            invalidar()
            return `${r.valores} valores guardados en ${r.recetas} receta(s)`
          }}
          textoBotonAplicar="Guardar"
          onDescargarPlantilla={() => recetaTallaApi.exportar()}
        />
      </DialogContent>
    </Dialog>
  )
}
