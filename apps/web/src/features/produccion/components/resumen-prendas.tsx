import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet, Printer } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api'
import { avisarError } from '@/lib/avisos'
import { mesApi } from '../api'
import { imprimirPrendasPorEstacion, imprimirResumenPrendas } from '../imprimir'
import type { EstacionResumen, FiltrosEstaciones, GrupoPrendas } from '../types'
import { tallasResumen } from '../utiles'

function Fila({ nombre, g, total }: { nombre: string; g: GrupoPrendas; total?: boolean }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 sm:grid-cols-[10rem_1fr_auto]">
      <span className={total ? 'font-bold text-ink' : 'font-medium text-ink'}>{nombre}</span>
      <span className="col-span-2 row-start-2 text-ink-muted sm:col-span-1 sm:col-start-2 sm:row-start-1">{tallasResumen(g)}</span>
      <span className="text-right font-bold tabular-nums text-ink">{g.total}</span>
    </div>
  )
}

/** Prendas de una estación por estilo, deporte y talla, con su botón de imprimir. */
export function ResumenPrendas({
  idEstacion,
  filtros,
  alcance,
  children,
}: {
  idEstacion: number
  filtros: FiltrosEstaciones
  /** Los filtros en palabras, para el impreso. */
  alcance: string[]
  /** Lo que va a la izquierda del botón de imprimir. */
  children?: ReactNode
}) {
  const marca = useMarcaEmpresa()
  const { data, isLoading, error } = useQuery({
    queryKey: ['mes', 'resumen-prendas', idEstacion, filtros],
    queryFn: () => mesApi.resumenPrendas(idEstacion, filtros),
    refetchInterval: 60_000,
  })
  const [exportando, setExportando] = useState(false)
  async function exportar() {
    if (!data) return
    setExportando(true)
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })
    try {
      await mesApi.excelResumenPrendas(idEstacion, filtros, alcance, `resumen_prendas_${data.estacion.codigo}_${hoy}.xlsx`)
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo exportar')
    } finally {
      setExportando(false)
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">{children}</div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportar} disabled={!data || data.ordenes === 0 || exportando}>
            <FileSpreadsheet /> {exportando ? 'Exportando…' : 'Excel'}
          </Button>
          <Button onClick={() => data && imprimirResumenPrendas(data, marca, alcance)} disabled={!data || data.ordenes === 0}>
            <Printer /> Imprimir
          </Button>
        </div>
      </div>
      {isLoading && <p className="py-6 text-center text-sm text-ink-faint">Cargando…</p>}
      {error && <p className="py-6 text-center text-sm text-red-600">No se pudo cargar el resumen.</p>}
      {data && (
        <>
          <p className="text-base font-bold text-ink">
            {data.estacion.nombre}: {data.ordenes} OP · {data.piezas} prendas
            {data.yardas > 0 && ` · ${data.yardas} yd de servicio`}
          </p>
          {data.ordenes === 0 && <p className="text-sm text-ink-faint">No hay nada en esta estación.</p>}
          {data.estilos.map((e) => (
            <section key={e.estilo} className="rounded-lg border border-border p-3 text-sm">
              <h3 className="mb-1 font-bold text-ink uppercase">{e.estilo}</h3>
              <div className="space-y-1">
                {e.deportes.map((d) => (
                  <Fila key={d.deporte} nombre={d.deporte} g={d} />
                ))}
              </div>
              <div className="mt-2 border-t border-border pt-1.5">
                <Fila nombre={`Total de ${e.estilo}`} g={e} total />
              </div>
            </section>
          ))}
        </>
      )}
    </>
  )
}

/** Todas las estaciones a la vez, con el código de producto de cada ítem. */
function PrendasTodas({ filtros, alcance, children }: { filtros: FiltrosEstaciones; alcance: string[]; children?: ReactNode }) {
  const marca = useMarcaEmpresa()
  const { data, isLoading, error } = useQuery({
    queryKey: ['mes', 'prendas-por-estacion', filtros],
    queryFn: () => mesApi.prendasPorEstacion(filtros),
    refetchInterval: 60_000,
  })
  const [exportando, setExportando] = useState(false)
  async function exportar() {
    setExportando(true)
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })
    try {
      await mesApi.excelPrendasPorEstacion(filtros, alcance, `prendas_por_estacion_${hoy}.xlsx`)
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo exportar')
    } finally {
      setExportando(false)
    }
  }
  const vacio = !data || data.estaciones.length === 0
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">{children}</div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportar} disabled={vacio || exportando}>
            <FileSpreadsheet /> {exportando ? 'Exportando…' : 'Excel'}
          </Button>
          <Button onClick={() => data && imprimirPrendasPorEstacion(data, marca, alcance)} disabled={vacio}>
            <Printer /> Imprimir
          </Button>
        </div>
      </div>
      {isLoading && <p className="py-6 text-center text-sm text-ink-faint">Cargando…</p>}
      {error && <p className="py-6 text-center text-sm text-red-600">No se pudo cargar el reporte.</p>}
      {data && (
        <>
          <p className="text-base font-bold text-ink">
            Suma de las estaciones: {data.piezas} prendas{data.yardas > 0 && ` · ${data.yardas} yd de servicio`}
          </p>
          <p className="text-xs text-ink-muted">Una OP puede estar en varias estaciones a la vez (por partes, o en Diseño y en Corte desde que se importa), así que las prendas de una estación no se suman con las de otra: el total repite lo que está en dos lugares.</p>
          {vacio && <p className="text-sm text-ink-faint">No hay nada en planta.</p>}
          {data.estaciones.map((e) => (
            <section key={e.idEstacion} className="rounded-lg border border-border p-3 text-sm">
              <h3 className="mb-2 flex flex-wrap items-baseline gap-x-3 font-bold text-ink uppercase">
                {e.nombre}
                <span className="text-xs font-normal normal-case text-ink-muted">
                  {e.ordenes} OP · {e.piezas} prendas{e.yardas > 0 && ` · ${e.yardas} yd`}
                </span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="text-ink-muted">
                    <tr>
                      <th className="py-1 pr-2 font-semibold">Estilo · deporte</th>
                      <th className="py-1 pr-2 font-semibold">Producto</th>
                      <th className="py-1 pr-2 font-semibold">OP · Item</th>
                      <th className="py-1 pr-2 font-semibold">Tallas</th>
                      <th className="py-1 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.items.map((i, n) => {
                      // El estilo y el deporte se escriben una vez por grupo y una línea más gruesa marca dónde cambia.
                      const nuevoGrupo = n === 0 || e.items[n - 1].estilo !== i.estilo || e.items[n - 1].deporte !== i.deporte
                      return (
                      <tr key={`${i.codigoOrden}-${i.codigoLine}`} className={`align-top ${nuevoGrupo ? 'border-t-2 border-border' : 'border-t border-border/50'}`}>
                        <td className="py-1 pr-2">
                          {nuevoGrupo && (
                            <>
                              <b>{i.estilo}</b>
                              <div className="text-ink-faint">{i.deporte}</div>
                            </>
                          )}
                        </td>
                        <td className="py-1 pr-2">
                          <b>{i.producto}</b>
                          <div className="max-w-[18rem] truncate text-ink-faint" title={i.descripcion}>
                            {i.descripcion}
                          </div>
                        </td>
                        <td className="py-1 pr-2">
                          <b>{i.codigoOrden}</b>
                          <div className="text-ink-faint">
                            {i.codigoLine}
                            {i.subestaciones.length > 0 && ` · ${i.subestaciones.join(', ')}`}
                          </div>
                        </td>
                        <td className="py-1 pr-2 text-ink-muted">
                          {i.tallas.length > 0 ? i.tallas.map((t) => `${t.talla} ${t.cantidad}`).join(' · ') : i.unidad === 'yd' ? 'Servicio por yardas' : 'Sin desglose'}
                        </td>
                        <td className="py-1 text-right font-bold tabular-nums">
                          {i.cantidad}
                          {i.unidad === 'yd' && ' yd'}
                        </td>
                      </tr>
                    )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </>
  )
}

const TODAS = 'todas'

/** El resumen desde el encabezado de la página: se elige la estación (o todas). Por defecto, Confección. */
export function ResumenPrendasDialog({
  estaciones,
  filtros,
  alcance,
  onCerrar,
}: {
  estaciones: EstacionResumen[]
  filtros: FiltrosEstaciones
  /** Los filtros en palabras, para el impreso. */
  alcance: string[]
  onCerrar: () => void
}) {
  const [eleccion, setEleccion] = useState(() => String((estaciones.find((e) => e.codigo === 'CON') ?? estaciones[0]).idEstacion))
  const selector = (
    <div className="sm:w-64">
      <Label className="mb-1 block text-xs">Estación</Label>
      <Select value={eleccion} onValueChange={setEleccion}>
        <SelectTrigger className="w-full" aria-label="Estación del resumen">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODAS}>Todas las estaciones</SelectItem>
          {estaciones.map((e) => (
            <SelectItem key={e.idEstacion} value={String(e.idEstacion)}>
              {e.idEstacionPadre ? `↳ ${e.nombre}` : e.nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Resumen de prendas</DialogTitle>
          <DialogDescription>
            {eleccion === TODAS ? 'Lo que hay ahora en cada estación, ítem por ítem, con el código de producto.' : 'Lo que hay ahora en la estación, por estilo, deporte y talla.'} {alcance.join(' · ')}
          </DialogDescription>
        </DialogHeader>
        {eleccion === TODAS ? (
          <PrendasTodas filtros={filtros} alcance={alcance}>
            {selector}
          </PrendasTodas>
        ) : (
          <ResumenPrendas idEstacion={Number(eleccion)} filtros={filtros} alcance={alcance}>
            {selector}
          </ResumenPrendas>
        )}
      </DialogContent>
    </Dialog>
  )
}
