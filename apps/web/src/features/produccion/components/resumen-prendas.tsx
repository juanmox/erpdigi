import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, FileSpreadsheet, Printer } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api'
import { avisarError } from '@/lib/avisos'
import { mesApi } from '../api'
import { imprimirPrendasPorEstacion, imprimirResumenPrendas } from '../imprimir'
import type { EstacionResumen, FilaPrendasEstacion, FiltrosEstaciones, GrupoPrendas, PrendasPorEstacion } from '../types'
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

type EstacionTodas = PrendasPorEstacion['estaciones'][number]
type FilaTodas = FilaPrendasEstacion

interface GrupoDeporte {
  deporte: string
  items: FilaTodas[]
}
interface GrupoEstilo {
  estilo: string
  deportes: GrupoDeporte[]
  items: FilaTodas[]
}

/** Los ítems ya vienen ordenados por estilo y deporte: aquí solo se agrupan, sin reordenar. */
function agruparPorEstilo(items: FilaTodas[]): GrupoEstilo[] {
  const estilos: GrupoEstilo[] = []
  for (const i of items) {
    let e = estilos[estilos.length - 1]
    if (!e || e.estilo !== i.estilo) {
      e = { estilo: i.estilo, deportes: [], items: [] }
      estilos.push(e)
    }
    let d = e.deportes[e.deportes.length - 1]
    if (!d || d.deporte !== i.deporte) {
      d = { deporte: i.deporte, items: [] }
      e.deportes.push(d)
    }
    d.items.push(i)
    e.items.push(i)
  }
  return estilos
}

/** «12 ítems · 340 prendas · 80 yd» de un grupo. */
function totalesDe(items: FilaTodas[]) {
  const prendas = items.filter((i) => i.unidad === 'pz').reduce((s, i) => s + i.cantidad, 0)
  const yardas = items.filter((i) => i.unidad === 'yd').reduce((s, i) => s + i.cantidad, 0)
  const partes = [`${items.length} ${items.length === 1 ? 'ítem' : 'ítems'}`]
  if (prendas > 0 || yardas === 0) partes.push(`${prendas} prendas`)
  if (yardas > 0) partes.push(`${yardas} yd`)
  return partes.join(' · ')
}

/** Una estación con pocos ítems se ve completa; una grande abre hasta los deportes y deja los ítems cerrados. */
const ITEMS_PARA_CERRAR = 25

const kEstacion = (e: EstacionTodas) => `e:${e.idEstacion}`
const kEstilo = (e: EstacionTodas, estilo: string) => `s:${e.idEstacion}|${estilo}`
const kDeporte = (e: EstacionTodas, estilo: string, deporte: string) => `d:${e.idEstacion}|${estilo}|${deporte}`

function Encabezado({ abierto, nivel, titulo, detalle, onClick }: { abierto: boolean; nivel: 0 | 1 | 2; titulo: string; detalle: string; onClick: () => void }) {
  const Icono = abierto ? ChevronDown : ChevronRight
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={abierto}
      className={`flex w-full items-center gap-2 py-1.5 text-left hover:bg-muted/60 ${nivel === 0 ? 'px-0' : nivel === 1 ? 'bg-muted/40 px-2' : 'px-2 pl-7'}`}
    >
      <Icono className="size-4 shrink-0 text-ink-muted" aria-hidden />
      <span className={nivel === 0 ? 'font-bold text-ink uppercase' : nivel === 1 ? 'font-bold text-ink uppercase' : 'font-semibold text-ink'}>{titulo}</span>
      <span className="text-xs font-normal normal-case text-ink-muted">{detalle}</span>
    </button>
  )
}

/** Todas las estaciones a la vez, con el código de producto de cada ítem. Se contrae por estación, estilo y deporte. */
function PrendasTodas({ filtros, alcance, children }: { filtros: FiltrosEstaciones; alcance: string[]; children?: ReactNode }) {
  const marca = useMarcaEmpresa()
  const { data, isLoading, error } = useQuery({
    queryKey: ['mes', 'prendas-por-estacion', filtros],
    queryFn: () => mesApi.prendasPorEstacion(filtros),
    refetchInterval: 60_000,
  })
  const [exportando, setExportando] = useState(false)
  // Solo lo que la persona abrió o cerró a mano; lo demás sale de la regla de ITEMS_PARA_CERRAR.
  const [manual, setManual] = useState<Record<string, boolean>>({})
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
  const grandes = (e: EstacionTodas) => e.items.length > ITEMS_PARA_CERRAR
  const abierto = (clave: string, porDefecto: boolean) => manual[clave] ?? porDefecto
  const alternar = (clave: string, porDefecto: boolean) => setManual((m) => ({ ...m, [clave]: !(m[clave] ?? porDefecto) }))

  /** 0 = todo abierto · 1 = estaciones abiertas y estilos cerrados · 2 = solo las estaciones. */
  function aplicar(nivel: 0 | 1 | 2) {
    if (!data) return
    const m: Record<string, boolean> = {}
    for (const e of data.estaciones) {
      m[kEstacion(e)] = nivel < 2
      for (const s of agruparPorEstilo(e.items)) {
        m[kEstilo(e, s.estilo)] = nivel === 0
        for (const d of s.deportes) m[kDeporte(e, s.estilo, d.deporte)] = nivel === 0
      }
    }
    setManual(m)
  }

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
          {!vacio && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-ink-muted">Ver:</span>
              <Button size="sm" variant="outline" onClick={() => aplicar(0)}>Todo abierto</Button>
              <Button size="sm" variant="outline" onClick={() => aplicar(1)}>Por estilo</Button>
              <Button size="sm" variant="outline" onClick={() => aplicar(2)}>Solo estaciones</Button>
              <span className="text-ink-faint">o abrí y cerrá cada estación, estilo y deporte con un clic.</span>
            </div>
          )}
          {data.estaciones.map((e) => {
            const abiertaE = abierto(kEstacion(e), true)
            return (
              <section key={e.idEstacion} className="rounded-lg border border-border px-3 py-1 text-sm">
                <Encabezado
                  abierto={abiertaE}
                  nivel={0}
                  titulo={e.nombre}
                  detalle={`${e.ordenes} OP · ${e.piezas} prendas${e.yardas > 0 ? ` · ${e.yardas} yd` : ''}`}
                  onClick={() => alternar(kEstacion(e), true)}
                />
                {abiertaE && (
                  <div className="overflow-x-auto pb-2">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="text-ink-muted">
                        <tr>
                          <th className="py-1 pr-2 font-semibold">Producto</th>
                          <th className="py-1 pr-2 font-semibold">OP · Item</th>
                          <th className="py-1 pr-2 font-semibold">Tallas</th>
                          <th className="py-1 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {agruparPorEstilo(e.items).map((s) => {
                          const abiertoS = abierto(kEstilo(e, s.estilo), true)
                          return (
                            <Fragment key={s.estilo}>
                              <tr className="border-t-2 border-border">
                                <td colSpan={4} className="p-0">
                                  <Encabezado abierto={abiertoS} nivel={1} titulo={s.estilo} detalle={totalesDe(s.items)} onClick={() => alternar(kEstilo(e, s.estilo), true)} />
                                </td>
                              </tr>
                              {abiertoS &&
                                s.deportes.map((d) => {
                                  const abiertoD = abierto(kDeporte(e, s.estilo, d.deporte), !grandes(e))
                                  return (
                                    <Fragment key={d.deporte}>
                                      <tr className="border-t border-border/60">
                                        <td colSpan={4} className="p-0">
                                          <Encabezado abierto={abiertoD} nivel={2} titulo={d.deporte} detalle={totalesDe(d.items)} onClick={() => alternar(kDeporte(e, s.estilo, d.deporte), !grandes(e))} />
                                        </td>
                                      </tr>
                                      {abiertoD &&
                                        d.items.map((i) => (
                                          <tr key={`${i.codigoOrden}-${i.codigoLine}`} className="border-t border-border/40 align-top">
                                            <td className="py-1 pr-2 pl-7">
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
                                        ))}
                                    </Fragment>
                                  )
                                })}
                            </Fragment>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )
          })}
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
