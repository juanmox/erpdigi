import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Printer, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/auth-context'
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito } from '@/lib/avisos'
import { cn } from '@/lib/utils'
import { mesConfigApi } from './api'
import { imprimirCartelesLineas, imprimirEtiquetasPlanta } from './imprimir'
import type { ConfiguracionAcceso, ConfiguracionContenedores, ConfiguracionLineas, RutaConfigurable, TipoContenedor } from './types'
import { nombreTipoContenedor, ubicacionTexto } from './utiles'

type Linea = ConfiguracionLineas['lineas'][number]
type Rack = ConfiguracionContenedores['racks'][number]
type Contenedor = ConfiguracionContenedores['contenedores'][number]

/** Una acción de configuración con su aviso; al terminar se recarga todo lo del MES. */
function useAccion() {
  const qc = useQueryClient()
  const [ocupado, setOcupado] = useState(false)
  async function hacer(accion: () => Promise<unknown>, exito?: string): Promise<boolean> {
    setOcupado(true)
    try {
      await accion()
      if (exito) avisarExito(exito)
      return true
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo completar')
      return false
    } finally {
      await Promise.all([qc.invalidateQueries({ queryKey: ['produccion'] }), qc.invalidateQueries({ queryKey: ['mes'] })])
      setOcupado(false)
    }
  }
  return { ocupado, hacer }
}

type Accion = ReturnType<typeof useAccion>

/** Quitar pide confirmar: lo que nunca se usó se borra de verdad. */
function Confirmar({ pregunta, onConfirmar, onCerrar, ocupado, boton = 'Quitar' }: { pregunta: { titulo: string; detalle: string } | null; onConfirmar: () => void; onCerrar: () => void; ocupado: boolean; boton?: string }) {
  return (
    <Dialog open={!!pregunta} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{pregunta?.titulo}</DialogTitle>
          <DialogDescription>{pregunta?.detalle}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button variant={boton === 'Quitar' ? 'destructive' : 'default'} onClick={onConfirmar} disabled={ocupado}>
            {boton}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const imprimir = (etiquetas: Parameters<typeof imprimirEtiquetasPlanta>[0]) =>
  imprimirEtiquetasPlanta(etiquetas).catch(() => avisarError('No se pudieron generar las etiquetas'))

const imprimirLineas = (lineas: { numero: number; nombre: string | null; estilos: string[] }[]) =>
  imprimirCartelesLineas(lineas).catch(() => avisarError('No se pudieron generar los carteles'))

const cartelDe = (l: Linea) => ({ numero: l.numero, nombre: l.nombre, estilos: l.etiquetas })

// ── Líneas ───────────────────────────────────────────────────────────────────

type Opciones = Pick<ConfiguracionLineas, 'estilos' | 'deportes'>

/** Un estilo de la línea: marcado, y opcionalmente solo de algunos deportes. */
function EstiloDeLinea({
  nombre,
  marcado,
  deportes,
  elegidos,
  onMarcar,
  onDeportes,
}: {
  nombre: string
  marcado: boolean
  deportes: Opciones['deportes']
  elegidos: number[]
  onMarcar: (marcado: boolean) => void
  onDeportes: (deportes: number[]) => void
}) {
  const libres = deportes.filter((d) => !elegidos.includes(d.idDeporte))
  return (
    <div className={cn('rounded-lg border p-2', marcado ? 'border-accent-brand/40' : 'border-border')}>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <Checkbox checked={marcado} onCheckedChange={(v) => onMarcar(v === true)} />
        {nombre}
      </label>
      {marcado && (
        <div className="mt-2 flex flex-wrap items-center gap-1 pl-6">
          {elegidos.length === 0 && <span className="mr-1 text-xs text-ink-muted">Todos los deportes</span>}
          {deportes
            .filter((d) => elegidos.includes(d.idDeporte))
            .map((d) => (
              <button
                key={d.idDeporte}
                type="button"
                className="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-ink hover:bg-muted"
                aria-label={`Quitar ${d.nombre} de ${nombre}`}
                onClick={() => onDeportes(elegidos.filter((i) => i !== d.idDeporte))}
              >
                {d.nombre} <X className="size-3" />
              </button>
            ))}
          <Select value="" onValueChange={(v) => onDeportes([...elegidos, Number(v)])}>
            <SelectTrigger size="sm" className="h-7 text-xs" aria-label={`Limitar ${nombre} a un deporte`}>
              <SelectValue placeholder={elegidos.length === 0 ? 'Solo un deporte…' : 'Otro deporte…'} />
            </SelectTrigger>
            <SelectContent>
              {libres.map((d) => (
                <SelectItem key={d.idDeporte} value={String(d.idDeporte)}>
                  {d.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  )
}

function EditarLinea({ linea, opciones, accion, onCerrar }: { linea: Linea; opciones: Opciones; accion: Accion; onCerrar: () => void }) {
  const [nombre, setNombre] = useState(linea.nombre ?? '')
  // Estilo -> deportes a los que se limita (lista vacía = todos).
  const [elegidos, setElegidos] = useState(() => {
    const m = new Map<number, number[]>()
    for (const r of linea.reglas) m.set(r.idEstilo, [...(m.get(r.idEstilo) ?? []), ...(r.idDeporte === null ? [] : [r.idDeporte])])
    return m
  })
  const cambiar = (idEstilo: number, deportes: number[] | null) =>
    setElegidos((antes) => {
      const m = new Map(antes)
      if (deportes === null) m.delete(idEstilo)
      else m.set(idEstilo, deportes)
      return m
    })
  async function guardar() {
    const reglas = [...elegidos].flatMap(([idEstilo, deportes]): { idEstilo: number; idDeporte: number | null }[] =>
      deportes.length === 0 ? [{ idEstilo, idDeporte: null }] : deportes.map((idDeporte) => ({ idEstilo, idDeporte })),
    )
    const bien = await accion.hacer(() => mesConfigApi.editarLinea(linea.idLineaPlanta, { nombre: nombre.trim() || null, reglas }), `Línea ${linea.numero} guardada`)
    if (bien) onCerrar()
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Línea {linea.numero}</DialogTitle>
          <DialogDescription>
            Lo que marqués define qué se le asigna solo. Una línea con el deporte indicado manda sobre las que hacen ese estilo de cualquier deporte. Si quedan dos, Supermercado elige.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="linea-nombre" className="mb-1 block text-xs">
            Nombre (opcional)
          </Label>
          <Input id="linea-nombre" value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} />
        </div>
        <fieldset>
          <legend className="mb-1 text-xs font-medium">Estilos que hace</legend>
          <div className="space-y-2">
            {opciones.estilos.map((e) => (
              <EstiloDeLinea
                key={e.idEstilo}
                nombre={e.nombre}
                marcado={elegidos.has(e.idEstilo)}
                deportes={opciones.deportes}
                elegidos={elegidos.get(e.idEstilo) ?? []}
                onMarcar={(v) => cambiar(e.idEstilo, v ? [] : null)}
                onDeportes={(d) => cambiar(e.idEstilo, d)}
              />
            ))}
          </div>
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={accion.ocupado}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TabLineas() {
  const accion = useAccion()
  const { data, error } = useQuery({ queryKey: ['mes', 'configuracion', 'lineas'], queryFn: mesConfigApi.lineas })
  const [editando, setEditando] = useState<number | null>(null)
  const [quitar, setQuitar] = useState<Linea | null>(null)
  if (error) return <p className="text-sm text-red-600">No se pudieron cargar las líneas.</p>
  if (!data) return <p className="text-sm text-ink-faint">Cargando…</p>
  const enEdicion = data.lineas.find((l) => l.idLineaPlanta === editando)
  const sinEstilos = data.lineas.every((l) => l.reglas.length === 0)
  return (
    <div className="space-y-3">
      {sinEstilos && (
        <p className="rounded-lg border border-amber-500 bg-amber-500/15 p-3 text-sm text-ink">
          Ninguna línea tiene estilos todavía, así que al escanear no se asigna ni se pregunta la línea. Se activa al poner estilos en alguna.
        </p>
      )}
      {data.estilosSinLinea.length > 0 && (
        <p className="rounded-lg border border-border bg-card p-3 text-sm text-ink-muted">
          Sin línea que los haga: <b>{data.estilosSinLinea.join(', ')}</b>. Para esos ítems siempre se preguntará.
        </p>
      )}
      {data.estilosParciales.length > 0 && (
        <p className="rounded-lg border border-border bg-card p-3 text-sm text-ink-muted">
          Con línea solo para algunos deportes: <b>{data.estilosParciales.join(' · ')}</b>. Los demás deportes preguntarán.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" disabled={!data.lineas.some((l) => l.activa)} onClick={() => imprimirLineas(data.lineas.filter((l) => l.activa).map(cartelDe))}>
          <Printer /> Imprimir todos los carteles
        </Button>
        <Button size="sm" onClick={() => accion.hacer(mesConfigApi.crearLinea, 'Línea agregada')} disabled={accion.ocupado}>
          <Plus /> Agregar línea
        </Button>
      </div>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {data.lineas.map((l) => (
          <li key={l.idLineaPlanta} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 p-3', !l.activa && 'opacity-60')}>
            <b className="w-20 shrink-0 text-ink">Línea {l.numero}</b>
            <div className="min-w-0 flex-1 basis-40">
              {l.nombre && <div className="truncate text-sm text-ink">{l.nombre}</div>}
              <div className="flex flex-wrap gap-1">
                {l.etiquetas.length === 0 && <span className="text-xs text-ink-faint">Sin estilos</span>}
                {l.etiquetas.map((e) => (
                  <span key={e} className="rounded-md border border-border px-1.5 py-0.5 text-xs font-semibold text-ink">
                    {e}
                  </span>
                ))}
              </div>
            </div>
            <span className="text-xs text-ink-muted">{!l.activa ? 'Retirada' : l.enProceso > 0 ? `${l.enProceso} bulto(s) en proceso` : 'Libre'}</span>
            <div className="flex gap-1">
              {l.activa && (
                <Button variant="ghost" size="icon-sm" aria-label={`Imprimir el cartel de la línea ${l.numero}`} onClick={() => imprimirLineas([cartelDe(l)])}>
                  <Printer />
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setEditando(l.idLineaPlanta)} aria-label={`Editar la línea ${l.numero}`}>
                <Pencil /> Editar
              </Button>
              {l.activa ? (
                <Button variant="ghost" size="sm" onClick={() => setQuitar(l)} aria-label={`Quitar la línea ${l.numero}`}>
                  <Trash2 /> Quitar
                </Button>
              ) : (
                <Button variant="ghost" size="sm" disabled={accion.ocupado} onClick={() => accion.hacer(() => mesConfigApi.editarLinea(l.idLineaPlanta, { activa: true }), `Línea ${l.numero} reactivada`)}>
                  Reactivar
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {enEdicion && <EditarLinea linea={enEdicion} opciones={data} accion={accion} onCerrar={() => setEditando(null)} />}
      <Confirmar
        pregunta={quitar && { titulo: `¿Quitar la línea ${quitar.numero}?`, detalle: quitar.usada ? 'Ya tiene historia: se retira (no se borra) y deja de ofrecerse.' : 'Nunca se usó: se elimina.' }}
        ocupado={accion.ocupado}
        onCerrar={() => setQuitar(null)}
        onConfirmar={async () => {
          if (quitar) await accion.hacer(() => mesConfigApi.quitarLinea(quitar.idLineaPlanta), `Línea ${quitar.numero} quitada`)
          setQuitar(null)
        }}
      />
    </div>
  )
}

// ── Racks, totes, unipacks y rollos ──────────────────────────────────────────────────

const etiquetasDeRack = (r: Rack) => r.niveles.map((n) => ({ codigo: n.codigo, titulo: `Rack ${r.codigo} · Nivel ${n.numero}`, detalle: r.estacion }))

function NuevoRack({ estaciones, accion }: { estaciones: ConfiguracionContenedores['estaciones']; accion: Accion }) {
  const [codigo, setCodigo] = useState('')
  const [niveles, setNiveles] = useState('4')
  const [idEstacion, setIdEstacion] = useState(estaciones[0]?.idEstacion ?? 0)
  const n = Number(niveles)
  const valido = /^[A-Z]{1,3}$/.test(codigo) && Number.isInteger(n) && n >= 0 && n <= 50 && !!idEstacion
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-3"
      onSubmit={async (e) => {
        e.preventDefault()
        if (valido && (await accion.hacer(() => mesConfigApi.crearRack({ codigo, idEstacion, niveles: n }), `Rack ${codigo} agregado`))) setCodigo('')
      }}
    >
      <div>
        <Label htmlFor="rack-codigo" className="mb-1 block text-xs">
          Rack (letras)
        </Label>
        <Input id="rack-codigo" value={codigo} maxLength={3} placeholder="A" onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} className="w-24 font-mono" />
      </div>
      <div>
        <Label htmlFor="rack-niveles" className="mb-1 block text-xs">
          Niveles
        </Label>
        <Input id="rack-niveles" type="number" inputMode="numeric" min={0} max={50} value={niveles} onChange={(e) => setNiveles(e.target.value)} className="w-24" />
      </div>
      <div>
        <Label htmlFor="rack-estacion" className="mb-1 block text-xs">
          Estación
        </Label>
        <select id="rack-estacion" value={idEstacion} onChange={(e) => setIdEstacion(Number(e.target.value))} className="h-9 rounded-lg border border-input bg-background px-2 text-sm">
          {estaciones.map((e) => (
            <option key={e.idEstacion} value={e.idEstacion}>
              {e.nombre}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" disabled={!valido || accion.ocupado}>
        <Plus /> Agregar rack
      </Button>
    </form>
  )
}

/** Totes, unipacks o rollos: agregar varios, quitar de a uno e imprimir sus etiquetas. */
function Contenedores({ tipo, todos, accion }: { tipo: TipoContenedor; todos: Contenedor[]; accion: Accion }) {
  const [cantidad, setCantidad] = useState('1')
  const [quitar, setQuitar] = useState<Contenedor | null>(null)
  const lista = todos.filter((c) => c.tipo === tipo)
  const activos = lista.filter((c) => c.activo)
  const singular = nombreTipoContenedor(tipo)
  const n = Number(cantidad)
  const valido = Number.isInteger(n) && n >= 1 && n <= 200
  const etiqueta = (c: Contenedor) => ({ codigo: c.codigo, titulo: `${singular.toUpperCase()} ${c.numero}` })
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-sm font-bold text-ink">
          {singular}s <span className="font-normal text-ink-muted">({activos.length})</span>
        </h2>
        <div className="flex flex-wrap items-end gap-2">
          <Input type="number" inputMode="numeric" min={1} max={200} value={cantidad} onChange={(e) => setCantidad(e.target.value)} className="w-20" aria-label={`Cuántos ${singular.toLowerCase()}s agregar`} />
          <Button size="sm" disabled={!valido || accion.ocupado} onClick={() => accion.hacer(() => mesConfigApi.crearContenedores(tipo, n), `${n} ${singular.toLowerCase()}(s) agregado(s)`)}>
            <Plus /> Agregar
          </Button>
          <Button size="sm" variant="outline" disabled={activos.length === 0} onClick={() => imprimir(activos.map(etiqueta))}>
            <Printer /> Imprimir todas las etiquetas
          </Button>
        </div>
      </div>
      {lista.length === 0 && <p className="text-sm text-ink-faint">Todavía no hay {singular.toLowerCase()}s.</p>}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((c) => (
          <li key={c.idContenedor} className={cn('flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2', !c.activo && 'opacity-60')}>
            <div className="min-w-0 flex-1">
              <b className="text-sm text-ink">
                {singular} {c.numero}
              </b>
              <div className="truncate text-xs text-ink-muted">
                {!c.activo ? 'Retirado' : [c.bultos > 0 ? `${c.bultos} bulto(s)` : 'Vacío', c.ubicacion && ubicacionTexto(c.ubicacion)].filter(Boolean).join(' · ')}
              </div>
            </div>
            {c.activo ? (
              <>
                <Button variant="ghost" size="icon-sm" aria-label={`Imprimir la etiqueta del ${singular.toLowerCase()} ${c.numero}`} onClick={() => imprimir([etiqueta(c)])}>
                  <Printer />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Quitar el ${singular.toLowerCase()} ${c.numero}`} onClick={() => setQuitar(c)}>
                  <Trash2 />
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" disabled={accion.ocupado} onClick={() => accion.hacer(() => mesConfigApi.reactivarContenedor(c.idContenedor), `${singular} ${c.numero} reactivado`)}>
                Reactivar
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Confirmar
        pregunta={quitar && { titulo: `¿Quitar el ${singular.toLowerCase()} ${quitar.numero}?`, detalle: quitar.usado ? 'Ya se usó: se retira (no se borra) y su etiqueta deja de leerse.' : 'Nunca se usó: se elimina.' }}
        ocupado={accion.ocupado}
        onCerrar={() => setQuitar(null)}
        onConfirmar={async () => {
          if (quitar) await accion.hacer(() => mesConfigApi.quitarContenedor(quitar.idContenedor), `${singular} ${quitar.numero} quitado`)
          setQuitar(null)
        }}
      />
    </section>
  )
}

function TabContenedores({ tipo }: { tipo: TipoContenedor }) {
  const accion = useAccion()
  const { data, error } = useQuery({ queryKey: ['mes', 'configuracion', 'contenedores'], queryFn: mesConfigApi.contenedores })
  const [quitar, setQuitar] = useState<{ titulo: string; detalle: string; hacer: () => Promise<unknown> } | null>(null)
  if (error) return <p className="text-sm text-red-600">No se pudo cargar.</p>
  if (!data) return <p className="text-sm text-ink-faint">Cargando…</p>
  if (tipo !== 'TOTE') return <Contenedores tipo={tipo} todos={data.contenedores} accion={accion} />
  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink">Racks</h2>
          {data.racks.some((r) => r.niveles.length > 0) && (
            <Button size="sm" variant="outline" onClick={() => imprimir(data.racks.flatMap(etiquetasDeRack))}>
              <Printer /> Imprimir todos los niveles
            </Button>
          )}
        </div>
        <NuevoRack estaciones={data.estaciones} accion={accion} />
        {data.racks.map((r) => (
          <div key={r.idRack} className="rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-ink">Rack {r.codigo}</b>
              <span className="text-xs text-ink-muted">{r.estacion}</span>
              <div className="ml-auto flex flex-wrap gap-1">
                <Button size="sm" variant="outline" disabled={accion.ocupado} onClick={() => accion.hacer(() => mesConfigApi.agregarNiveles(r.idRack, 1), 'Nivel agregado')}>
                  <Plus /> Nivel
                </Button>
                <Button size="sm" variant="ghost" disabled={r.niveles.length === 0} onClick={() => imprimir(etiquetasDeRack(r))}>
                  <Printer /> Etiquetas
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setQuitar({ titulo: `¿Quitar el rack ${r.codigo}?`, detalle: 'Se elimina con todos sus niveles.', hacer: () => mesConfigApi.quitarRack(r.idRack) })}>
                  <Trash2 /> Quitar
                </Button>
              </div>
            </div>
            <ul className="mt-2 flex flex-wrap gap-2">
              {r.niveles.map((n) => (
                <li key={n.idRackNivel} className="flex items-center gap-1 rounded-lg border border-border py-1 pr-1 pl-2 text-xs">
                  <span>
                    <b>Nivel {n.numero}</b>
                    <span className="ml-1 text-ink-muted">{n.totes.length ? `tote ${n.totes.join(', ')}` : 'libre'}</span>
                  </span>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Quitar el nivel ${n.numero} del rack ${r.codigo}`}
                    onClick={() => setQuitar({ titulo: `¿Quitar el nivel ${n.numero} del rack ${r.codigo}?`, detalle: 'Su etiqueta deja de servir.', hacer: () => mesConfigApi.quitarNivel(n.idRackNivel) })}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <Contenedores tipo="TOTE" todos={data.contenedores} accion={accion} />
      <Confirmar
        pregunta={quitar}
        ocupado={accion.ocupado}
        onCerrar={() => setQuitar(null)}
        onConfirmar={async () => {
          if (quitar) await accion.hacer(quitar.hacer, 'Quitado')
          setQuitar(null)
        }}
      />
    </div>
  )
}

// ── Hoja de ruta ─────────────────────────────────────────────────────────────

function TabHojaRuta() {
  const accion = useAccion()
  const { data, isLoading, error } = useQuery({ queryKey: ['produccion', 'configuracion', 'hoja-ruta'], queryFn: mesConfigApi.hojaRuta })
  if (isLoading) return <p className="py-6 text-center text-sm text-ink-faint">Cargando…</p>
  if (error || !data) return <p className="py-6 text-center text-sm text-red-600">No se pudo cargar.</p>
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-3">
      <div>
        <h2 className="text-sm font-bold text-ink">Semana de entrega</h2>
        <p className="text-sm text-ink-faint">La marca grande (por ejemplo 28-V) se imprime sola o con el color de fondo de su semana.</p>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Impresión de la semana">
        {([false, true] as const).map((color) => (
          <Button
            key={String(color)}
            size="sm"
            variant={data.colorSemana === color ? 'default' : 'outline'}
            aria-pressed={data.colorSemana === color}
            disabled={accion.ocupado}
            onClick={() => data.colorSemana !== color && accion.hacer(() => mesConfigApi.editarHojaRuta(color), color ? 'La semana se imprime a color' : 'La semana se imprime sin color')}
          >
            {color ? 'A color' : 'Sin color'}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs">
        {data.colores.map((c, i) => (
          <span key={c.nombre} className="rounded px-2 py-1 font-semibold text-black" style={{ backgroundColor: c.hex }}>
            {c.nombre}: semanas {i + 1}, {i + 6}, {i + 11}…
          </span>
        ))}
      </div>
    </div>
  )
}

// ── Rutas: alias ─────────────────────────────────────────────────────────────

function FilaRuta({ ruta, accion }: { ruta: RutaConfigurable; accion: Accion }) {
  const [alias, setAlias] = useState(ruta.alias ?? '')
  const cambio = alias.trim() !== (ruta.alias ?? '')
  return (
    <li className="rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-ink">Ruta {ruta.numero}</b>
        <span className="text-sm text-ink-muted">{ruta.nombre}</span>
      </div>
      <p className="mt-1 text-xs text-ink-muted">{ruta.estaciones.join(' › ')}</p>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          if (cambio) await accion.hacer(() => mesConfigApi.editarAliasRuta(ruta.idRuta, alias.trim() || null), alias.trim() ? `Ruta ${ruta.numero}: se verá como «${alias.trim()}»` : `Ruta ${ruta.numero}: vuelve su nombre oficial`)
        }}
      >
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <Label htmlFor={`alias-${ruta.idRuta}`} className="mb-1 block text-xs">
            Alias (cómo se ve en pantalla)
          </Label>
          <Input id={`alias-${ruta.idRuta}`} value={alias} maxLength={80} placeholder={ruta.nombre} onChange={(e) => setAlias(e.target.value)} />
        </div>
        <Button type="submit" size="sm" disabled={!cambio || accion.ocupado}>
          Guardar
        </Button>
        {ruta.alias && (
          <Button type="button" size="sm" variant="ghost" disabled={accion.ocupado} onClick={() => accion.hacer(() => mesConfigApi.editarAliasRuta(ruta.idRuta, null), `Ruta ${ruta.numero}: vuelve su nombre oficial`).then(() => setAlias(''))}>
            Quitar alias
          </Button>
        )}
      </form>
    </li>
  )
}

function TabRutas() {
  const accion = useAccion()
  const { data, error } = useQuery({ queryKey: ['mes', 'configuracion', 'rutas'], queryFn: mesConfigApi.rutas })
  if (error) return <p className="text-sm text-red-600">No se pudo cargar.</p>
  if (!data) return <p className="text-sm text-ink-faint">Cargando…</p>
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-faint">
        El alias es el nombre con que se ven las rutas en pantalla y en la hoja de ruta. El número y el nombre oficial no cambian, y en la plantilla de Órdenes se puede escribir el número, el
        nombre oficial o el alias.
      </p>
      <ul className="space-y-2">
        {data.map((r) => (
          <FilaRuta key={`${r.idRuta}-${r.alias ?? ''}`} ruta={r} accion={accion} />
        ))}
      </ul>
    </div>
  )
}

// ── Acceso: escanear solo en las estaciones asignadas ────────────────────────

function FilaAcceso({ u, estaciones, accion }: { u: ConfiguracionAcceso['usuarios'][number]; estaciones: ConfiguracionAcceso['estaciones']; accion: Accion }) {
  const [marcadas, setMarcadas] = useState<number[]>(u.idEstaciones)
  const igual = marcadas.length === u.idEstaciones.length && marcadas.every((id) => u.idEstaciones.includes(id))
  const alternar = (id: number) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))
  return (
    <li className="rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-ink">{u.nombre}</b>
        <span className="text-xs text-ink-muted">{u.username}</span>
        {!u.activo && <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-ink-muted">Desactivado</span>}
        {u.todas && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">Escanea en todas (permiso)</span>}
      </div>
      {!u.todas && (
        <>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {estaciones.map((e) => (
              <label key={e.idEstacion} className={cn('flex items-center gap-1.5 text-sm', e.idEstacionPadre && 'ml-3 text-ink-muted')}>
                <Checkbox checked={marcadas.includes(e.idEstacion)} onCheckedChange={() => alternar(e.idEstacion)} aria-label={`${u.username}: ${e.nombre}`} />
                {e.idEstacionPadre ? `↳ ${e.nombre}` : e.nombre}
              </label>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Button size="sm" disabled={igual || accion.ocupado} onClick={() => accion.hacer(() => mesConfigApi.asignarEstaciones(u.idUsuario, marcadas), `Estaciones de ${u.username} guardadas`)}>
              Guardar
            </Button>
            {marcadas.length === 0 && <span className="text-xs text-ink-faint">Sin estaciones: con el escaneo por estación prendido no podrá registrar.</span>}
          </div>
        </>
      )}
    </li>
  )
}

function TabAcceso() {
  const accion = useAccion()
  const { data, error } = useQuery({ queryKey: ['mes', 'configuracion', 'acceso'], queryFn: mesConfigApi.acceso })
  const [confirmar, setConfirmar] = useState(false)
  if (error) return <p className="text-sm text-red-600">No se pudo cargar.</p>
  if (!data) return <p className="text-sm text-ink-faint">Cargando…</p>
  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-xl border border-border bg-card p-3">
        <h2 className="text-sm font-bold text-ink">Escanear solo en las estaciones asignadas</h2>
        <p className="text-sm text-ink-faint">
          Apagado, todos registran en cualquier estación (como hasta ahora). Prendido, cada persona solo puede registrar en las estaciones que se le asignan abajo; asignar una estación incluye sus subestaciones. Quien tiene el
          permiso «Escanear en todas las estaciones» (supervisión) no tiene restricción. Aplica al instante, sin volver a entrar.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded px-2 py-1 text-xs font-bold', data.activo ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-ink-muted')}>{data.activo ? 'PRENDIDO' : 'APAGADO'}</span>
          <Button size="sm" variant={data.activo ? 'outline' : 'default'} disabled={accion.ocupado} onClick={() => (data.activo ? accion.hacer(() => mesConfigApi.editarInterruptorAcceso(false), 'Todos escanean en todas las estaciones') : setConfirmar(true))}>
            {data.activo ? 'Apagar' : 'Prender'}
          </Button>
        </div>
      </div>
      <ul className="space-y-2">
        {data.usuarios.map((u) => (
          <FilaAcceso key={`${u.idUsuario}-${u.idEstaciones.join(',')}`} u={u} estaciones={data.estaciones} accion={accion} />
        ))}
      </ul>
      {data.usuarios.length === 0 && <p className="text-sm text-ink-faint">Nadie tiene todavía el permiso de escanear en esta empresa.</p>}
      <Confirmar
        pregunta={confirmar ? { titulo: '¿Prender el escaneo por estación?', detalle: `Desde ahora cada persona solo podrá registrar en sus estaciones asignadas. Quien no tenga ninguna no podrá registrar (${data.usuarios.filter((u) => !u.todas && u.idEstaciones.length === 0).length} persona(s) hoy).` } : null}
        ocupado={accion.ocupado}
        boton="Prender"
        onCerrar={() => setConfirmar(false)}
        onConfirmar={async () => {
          await accion.hacer(() => mesConfigApi.editarInterruptorAcceso(true), 'Escaneo por estación prendido')
          setConfirmar(false)
        }}
      />
    </div>
  )
}

/** Lo que la planta cambia sin pedir cambios al sistema. */
export function ConfiguracionPlantaPage() {
  const { tienePermiso } = useAuth()
  // El color de la semana es solo de administradores (permiso aparte de `produccion.configurar`).
  const verHoja = tienePermiso('produccion.hoja_color.configurar')
  // El alias de las rutas tiene su propio permiso: quien solo lo tiene ve únicamente esa pestaña.
  const configura = tienePermiso('produccion.configurar')
  const verRutas = tienePermiso('produccion.ruta.alias')
  return (
    <div className="mx-auto max-w-5xl space-y-3 p-4">
      <h1 className="text-lg font-bold text-ink">Configuración de planta</h1>
      <Tabs defaultValue={configura ? 'lineas' : 'rutas'}>
        <TabsList>
          {configura && <TabsTrigger value="lineas">Líneas</TabsTrigger>}
          {configura && <TabsTrigger value="racks">Racks y totes</TabsTrigger>}
          {configura && <TabsTrigger value="unipacks">Unipacks</TabsTrigger>}
          {configura && <TabsTrigger value="rollos">Rollos</TabsTrigger>}
          {configura && <TabsTrigger value="acceso">Acceso</TabsTrigger>}
          {verRutas && <TabsTrigger value="rutas">Rutas</TabsTrigger>}
          {configura && verHoja && <TabsTrigger value="hoja">Hoja de ruta</TabsTrigger>}
        </TabsList>
        {configura && (
          <>
            <TabsContent value="lineas">
              <TabLineas />
            </TabsContent>
            <TabsContent value="racks">
              <TabContenedores tipo="TOTE" />
            </TabsContent>
            <TabsContent value="unipacks">
              <TabContenedores tipo="UNIPACK" />
            </TabsContent>
            <TabsContent value="rollos">
              <TabContenedores tipo="ROLLO" />
            </TabsContent>
            <TabsContent value="acceso">
              <TabAcceso />
            </TabsContent>
          </>
        )}
        {verRutas && (
          <TabsContent value="rutas">
            <TabRutas />
          </TabsContent>
        )}
        {configura && verHoja && (
          <TabsContent value="hoja">
            <TabHojaRuta />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
