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
import { imprimirResumenPrendas } from '../imprimir'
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

/** El resumen desde el encabezado de la página: se elige la estación. Por defecto, Confección. */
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
  const [idEstacion, setIdEstacion] = useState(
    () => (estaciones.find((e) => e.codigo === 'CON') ?? estaciones[0]).idEstacion,
  )
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Resumen de prendas</DialogTitle>
          <DialogDescription>Lo que hay ahora en la estación, por estilo, deporte y talla. {alcance.join(' · ')}</DialogDescription>
        </DialogHeader>
        <ResumenPrendas idEstacion={idEstacion} filtros={filtros} alcance={alcance}>
          <div className="sm:w-64">
            <Label className="mb-1 block text-xs">Estación</Label>
            <Select value={String(idEstacion)} onValueChange={(v) => setIdEstacion(Number(v))}>
              <SelectTrigger className="w-full" aria-label="Estación del resumen">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {estaciones.map((e) => (
                  <SelectItem key={e.idEstacion} value={String(e.idEstacion)}>
                    {e.idEstacionPadre ? `↳ ${e.nombre}` : e.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </ResumenPrendas>
      </DialogContent>
    </Dialog>
  )
}
