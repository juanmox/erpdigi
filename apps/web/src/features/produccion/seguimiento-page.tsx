import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer, ScanLine } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { DialogoMotivo } from '@/components/shared/dialogo-motivo'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/features/auth/auth-context'
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito } from '@/lib/avisos'
import { normalizarCodigoCosteo } from '@/lib/codigos-costeo'
import { cn } from '@/lib/utils'
import { mesApi } from './api'
import { BotonCamara } from './components/boton-camara'
import { DialogoHojas } from './components/dialogo-hojas'
import { InsigniaTipo } from './components/insignia-tipo'
import { TarjetaSeguimiento } from './components/item-seguimiento'
import { imprimirEtiquetas, imprimirHojasDeRuta } from './imprimir'
import type { BultoMes, ItemSeguimiento, LecturaHistorial, Seguimiento } from './types'
import { conUnidad, dia, diasHasta, fechaHora, nuevoIdLectura } from './utiles'

const TIPO_LECTURA: Record<string, string> = { INGRESO: 'Ingreso', SALIDA: 'Salida', UNION: 'Unión', AJUSTE: 'Ajuste', LINEA: 'Cambio de línea' }

/** Una lectura que solo metió cosas en un tote o unipack no es un ingreso. */
const tipoDe = (l: LecturaHistorial) =>
  l.movimientos.every((m) => m.tipo === 'CARGA' || m.tipo === 'SEPARACION') && l.movimientos.some((m) => m.tipo === 'CARGA') ? 'Carga' : (TIPO_LECTURA[l.tipo] ?? l.tipo)

function Dato({ titulo, valor, nota, alerta }: { titulo: string; valor: string; nota?: string; alerta?: boolean }) {
  return (
    <div>
      <div className="text-[11px] font-semibold text-ink-muted">{titulo}</div>
      <div className={cn('text-sm font-bold text-ink', alerta && 'text-red-600')}>{valor}</div>
      {nota && <div className={cn('text-xs text-ink-faint', alerta && 'font-semibold text-red-600')}>{nota}</div>}
    </div>
  )
}

function Cabecera({ datos }: { datos: Seguimiento }) {
  const { orden, items } = datos
  const pendientes = items.filter((i) => !i.fechaExportacion)
  const fechas = (pendientes.length ? pendientes : items).map((i) => i.fechaCliente).filter((f): f is string => !!f).sort()
  const limite = fechas[0] ?? orden.fechaCompromiso
  const faltan = limite && !orden.fechaExportacion ? diasHasta(limite) : null
  const total = (u: 'pz' | 'yd') => items.filter((i) => i.unidad === u).reduce((s, i) => s + i.cantidad, 0)
  const exportado = (u: 'pz' | 'yd') =>
    items.filter((i) => i.unidad === u).reduce((s, i) => s + i.bultos.filter((b) => b.estado === 'EXPORTADO').reduce((x, b) => x + b.cantidad, 0), 0)
  const cuenta = (['pz', 'yd'] as const).filter((u) => total(u) > 0).map((u) => `${exportado(u)} / ${total(u)} ${u === 'pz' ? 'pz' : 'yd'}`)
  const tipos = [...new Map(items.map((i) => [i.tipoOrden.codigo, i.tipoOrden])).values()]
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-2xl font-bold text-ink">{orden.codigo}</h2>
        {tipos.map((t) => (
          <InsigniaTipo key={t.codigo} tipo={t} />
        ))}
      </div>
      <div className="text-sm text-ink-muted">
        {orden.cliente ?? 'Sin cliente'}
        {orden.ordenCompra && ` · OC ${orden.ordenCompra}`}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Dato titulo="Ingresó" valor={orden.fechaRecibido ? dia(orden.fechaRecibido) : fechaHora(orden.creadoEn)} />
        <Dato
          titulo="Fecha del cliente"
          valor={dia(limite)}
          nota={faltan === null ? undefined : faltan < 0 ? `Vencida hace ${-faltan} día(s)` : faltan === 0 ? 'Vence hoy' : `Faltan ${faltan} día(s)`}
          alerta={faltan !== null && faltan <= 1}
        />
        <Dato titulo="Despachado" valor={cuenta.join(' · ') || '0'} />
        <Dato titulo="Exportación" valor={orden.fechaExportacion ? fechaHora(orden.fechaExportacion) : 'Pendiente'} />
      </div>
    </div>
  )
}

function LineaTiempo({ datos, onAnular }: { datos: Seguimiento; onAnular: (l: LecturaHistorial) => void }) {
  const { lecturas, items } = datos
  const unidadDe = (codigoLine: string) => items.find((i) => i.codigoLine === codigoLine)?.unidad ?? 'pz'
  return (
    <section className="rounded-xl border border-border bg-card p-3">
      <h3 className="mb-1 text-sm font-bold text-ink">Línea de tiempo</h3>
      {lecturas.length === 0 && <p className="py-2 text-sm text-ink-faint">Todavía no se ha escaneado nada de esta orden.</p>}
      <ol className="divide-y divide-border">
        {lecturas.map((l) => (
          <li key={l.idLectura} className="py-2 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono text-xs text-ink-muted">{fechaHora(l.creadoEn)}</span>
              <b className={cn(l.anulada && 'line-through')}>
                {tipoDe(l)}
                {l.estacion && ` · ${l.estacion}`}
              </b>
              {l.planta && <span className="text-xs text-ink-muted">{l.planta}</span>}
              <span className="text-xs text-ink-muted">
                {l.usuario ?? '—'}
                {l.origen === 'AUTOMATICO' ? ' (automático)' : l.origen === 'TECLEO' ? ' (tecleado)' : l.origen === 'CAMARA' ? ' (cámara)' : ''}
              </span>
              {l.puedeAnular && (
                <Button variant="ghost" size="xs" className="ml-auto" onClick={() => onAnular(l)}>
                  Anular
                </Button>
              )}
            </div>
            <ul className={cn('text-xs text-ink-muted', l.anulada && 'line-through')}>
              {l.movimientos.map((m) => (
                <li key={`${m.codigo}-${m.tipo}`} className="break-words">
                  {m.codigoLine} · {m.codigo}:{' '}
                  {m.tipo === 'SEPARACION' ? `se separaron ${conUnidad(m.cantidad, unidadDe(m.codigoLine))}, quedan ${m.queda}` : m.tipo === 'AJUSTE' ? `ajuste de ${conUnidad(m.cantidad, unidadDe(m.codigoLine))}, queda en ${m.queda}` : conUnidad(m.cantidad, unidadDe(m.codigoLine))}
                  {m.fueraSecuencia && <span className="ml-1 font-semibold text-amber-700 dark:text-amber-400">⚠ {m.nota}</span>}
                  {!m.fueraSecuencia && m.nota && <span className="ml-1">({m.nota})</span>}
                </li>
              ))}
            </ul>
            {l.motivo && <div className="text-xs text-ink">Motivo: {l.motivo}</div>}
            {l.anulada && (
              <div className="text-xs font-semibold text-red-600">
                Anulada {fechaHora(l.anulada.fecha)} por {l.anulada.usuario ?? '—'}: {l.anulada.motivo}
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

export function SeguimientoOpPage() {
  const queryClient = useQueryClient()
  const marca = useMarcaEmpresa()
  const { tienePermiso } = useAuth()
  const [params, setParams] = useSearchParams()
  const codigo = params.get('op') ?? ''
  const [texto, setTexto] = useState(codigo)
  const [hojas, setHojas] = useState(false)
  const [anular, setAnular] = useState<LecturaHistorial | null>(null)
  const [ajuste, setAjuste] = useState<{ item: ItemSeguimiento; bulto: BultoMes; cantidad: string } | null>(null)
  const [cambio, setCambio] = useState<{ item: ItemSeguimiento; bulto: BultoMes; linea: string; cantidad: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const catalogos = useQuery({ queryKey: ['produccion', 'catalogos'], queryFn: mesApi.catalogos })
  const consulta = useQuery({
    queryKey: ['produccion', 'seguimiento', codigo],
    queryFn: () => mesApi.seguimiento(codigo),
    enabled: !!codigo,
    retry: false,
  })
  const datos = consulta.data
  const estaciones = catalogos.data?.estaciones ?? []

  function consultar(valor: string) {
    if (!valor.trim()) return
    const c = normalizarCodigoCosteo(valor, 'OP')
    setTexto(c)
    if (c === codigo) void consulta.refetch()
    else setParams({ op: c })
  }

  function buscar(e: React.FormEvent) {
    e.preventDefault()
    consultar(texto)
  }

  async function actuar(accion: () => Promise<unknown>, exito: string) {
    setOcupado(true)
    try {
      await accion()
      avisarExito(exito)
      setAnular(null)
      setAjuste(null)
      setCambio(null)
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo completar')
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['produccion', 'seguimiento'] })
      setOcupado(false)
    }
  }

  async function hoja() {
    if (!datos) return
    try {
      const r = await mesApi.hojas({ codigos: datos.orden.codigo })
      await imprimirHojasDeRuta(r.ordenes, marca, r.colorSemana)
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo generar la hoja')
    }
  }

  function etiqueta(item: ItemSeguimiento, b: BultoMes) {
    if (!datos || !b.codigo) return
    imprimirEtiquetas([
      {
        codigo: b.codigo,
        cantidad: b.cantidad,
        unidad: item.unidad,
        codigoOrigen: b.codigoOrigen,
        op: datos.orden.codigo,
        cliente: datos.orden.cliente,
        codigoLine: item.codigoLine,
        producto: item.producto,
        descripcion: item.descripcion,
        ruta: item.ruta?.numero ?? null,
        tipoOrden: item.tipoOrden.codigo,
        fechaCliente: item.fechaCliente,
        estacion: b.estacion,
        lineaPlanta: b.lineaPlanta,
      },
    ]).catch(() => avisarError('No se pudo generar la etiqueta'))
  }

  const lineas = (catalogos.data?.lineas ?? []).filter((l) => l.activa)
  const cantidadCambio = Number(cambio?.cantidad)
  const cambioValido =
    !!cambio && Number.isInteger(cantidadCambio) && cantidadCambio >= 1 && cantidadCambio <= cambio.bulto.cantidad && cambio.linea !== String(cambio.bulto.idLineaPlanta ?? 0)

  async function cambiarLinea() {
    if (!cambio || !cambioValido) return
    const destino = lineas.find((l) => String(l.idLineaPlanta) === cambio.linea)
    await actuar(
      async () => {
        const r = await mesApi.cambiarLinea(cambio.bulto.idBulto!, nuevoIdLectura(), destino?.idLineaPlanta ?? null, cantidadCambio)
        if (r.etiquetas.length) await imprimirEtiquetas(r.etiquetas)
      },
      destino ? `Pasó a la línea ${destino.numero}` : 'Quedó sin línea',
    )
  }

  const cantidadAjuste = Number(ajuste?.cantidad)
  const maximoQuitar = ajuste ? Math.min(ajuste.item.descuadre, ajuste.bulto.cantidad) : 0
  const ajusteValido =
    !!ajuste && ajuste.cantidad !== '' && Number.isInteger(cantidadAjuste) && cantidadAjuste >= ajuste.bulto.cantidad - maximoQuitar && cantidadAjuste < ajuste.bulto.cantidad

  return (
    <div className="mx-auto max-w-5xl space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-ink">Seguimiento de OP</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setHojas(true)}>
            <Printer /> Hojas de ruta
          </Button>
          {tienePermiso('produccion.movimiento.capturar') && (
            <Button asChild size="sm">
              <Link to="/produccion/escanear">
                <ScanLine /> Escanear
              </Link>
            </Button>
          )}
        </div>
      </div>

      <form onSubmit={buscar} className="flex flex-wrap gap-2">
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="OP: código, correlativo o lectura del QR" aria-label="Orden de producción" autoFocus className="h-10 max-w-sm font-mono" />
        <Button type="submit" className="h-10" disabled={!texto.trim()}>
          Buscar
        </Button>
        <BotonCamara
          onLeido={(leido) => consultar(leido.trim().toUpperCase())}
          onFallo={(detalle) => avisarError(detalle)}
        />
      </form>

      {consulta.isFetching && !datos && <p className="text-sm text-ink-muted">Buscando…</p>}
      {consulta.error && (
        <p className="rounded-lg border border-red-600 bg-red-500/10 p-3 text-sm text-ink">
          {consulta.error instanceof ApiError ? consulta.error.message : 'No se pudo consultar'}
        </p>
      )}

      {datos && !consulta.error && (
        <>
          <Cabecera datos={datos} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={hoja}>
              <Printer /> Hoja de ruta de {datos.orden.codigo}
            </Button>
          </div>
          {datos.items.map((item) => (
            <TarjetaSeguimiento
              key={item.idLinea}
              item={item}
              estaciones={estaciones}
              puedeCapturar={datos.permisos.capturar}
              puedeCorregir={datos.permisos.corregir}
              ocupado={ocupado}
              onEtiqueta={(b) => etiqueta(item, b)}
              onCambiarLinea={lineas.length ? (b) => setCambio({ item, bulto: b, linea: String(b.idLineaPlanta ?? 0), cantidad: String(b.cantidad) }) : undefined}
              onUnir={(bs) => {
                const [destino, ...resto] = [...bs].sort((a, b) => a.idBulto! - b.idBulto!)
                void actuar(() => mesApi.unir(nuevoIdLectura(), destino.idBulto!, resto.map((b) => b.idBulto!)), `Unidos en ${destino.codigo}`)
              }}
              onAjustar={(b) => setAjuste({ item, bulto: b, cantidad: String(b.cantidad - Math.min(item.descuadre, b.cantidad)) })}
            />
          ))}
          {datos.reposiciones.length > 0 && (
            <section className="rounded-xl border border-border bg-card p-3">
              <h3 className="mb-1 text-sm font-bold text-ink">Reposiciones de la orden</h3>
              <ul className="divide-y divide-border text-sm">
                {datos.reposiciones.map((r) => (
                  <li key={r.codigoRepo} className={cn('flex flex-wrap gap-x-3 py-1.5', r.estado === 'ANULADA' && 'text-ink-faint line-through')}>
                    <b>{r.codigoRepo}</b>
                    <span className="font-mono text-xs">{fechaHora(r.fecha)}</span>
                    <span>{r.estado.replaceAll('_', ' ').toLowerCase()}</span>
                    <span className="text-ink-muted">
                      {r.items.join(', ')}
                      {r.prendas > 0 && ` · ${r.prendas} pieza(s)`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <LineaTiempo datos={datos} onAnular={setAnular} />
        </>
      )}

      <DialogoHojas abierto={hojas} onCerrar={() => setHojas(false)} />
      <Dialog open={!!cambio} onOpenChange={(v) => !v && !ocupado && setCambio(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cambiar de línea {cambio?.bulto.codigo}</DialogTitle>
            <DialogDescription>
              {cambio && `${cambio.item.codigoLine} · ${cambio.item.estilo ?? 'sin estilo'}. No lo mueve de estación. Si pasás solo una parte, sale un bulto nuevo con su etiqueta.`}
            </DialogDescription>
          </DialogHeader>
          {cambio && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor="cambio-linea" className="mb-1 block text-xs">
                  Línea
                </Label>
                <select
                  id="cambio-linea"
                  value={cambio.linea}
                  onChange={(e) => setCambio({ ...cambio, linea: e.target.value })}
                  className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm"
                >
                  <option value="0">Sin línea</option>
                  {lineas.map((l) => (
                    <option key={l.idLineaPlanta} value={l.idLineaPlanta}>
                      Línea {l.numero}
                      {l.nombre ? ` · ${l.nombre}` : ''}
                      {l.estilos.length ? ` · ${l.estilos.join(', ')}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="cambio-cantidad" className="mb-1 block text-xs">
                  Cantidad (de {cambio.bulto.cantidad})
                </Label>
                <Input
                  id="cambio-cantidad"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={cambio.bulto.cantidad}
                  value={cambio.cantidad}
                  onChange={(e) => setCambio({ ...cambio, cantidad: e.target.value })}
                  className="w-28"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCambio(null)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button onClick={cambiarLinea} disabled={!cambioValido || ocupado}>
              Cambiar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <DialogoMotivo
        abierto={!!anular}
        titulo="Anular la lectura"
        descripcion={anular ? `${TIPO_LECTURA[anular.tipo] ?? anular.tipo}${anular.estacion ? ` en ${anular.estacion}` : ''}, ${fechaHora(anular.creadoEn)}. Los bultos vuelven a como estaban antes; queda en la historia como anulada.` : ''}
        textoConfirmar="Anular"
        peligroso
        pendiente={ocupado}
        onCerrar={() => setAnular(null)}
        onConfirmar={(motivo) => anular && actuar(() => mesApi.anular(anular.idLectura, motivo), 'Lectura anulada')}
      />
      <DialogoMotivo
        abierto={!!ajuste}
        titulo={`Ajustar ${ajuste?.bulto.codigo ?? ''}`}
        descripcion={ajuste ? `Tiene ${ajuste.bulto.cantidad} y en el ítem sobran ${ajuste.item.descuadre}.` : ''}
        textoConfirmar="Ajustar"
        pendiente={ocupado}
        incompleto={!ajusteValido}
        onCerrar={() => setAjuste(null)}
        onConfirmar={(motivo) =>
          ajuste && ajusteValido && actuar(() => mesApi.ajustar(ajuste.bulto.idBulto!, nuevoIdLectura(), cantidadAjuste, motivo), 'Bulto ajustado')
        }
      >
        {ajuste && (
          <div>
            <Label htmlFor="ajuste-cantidad" className="mb-1 block text-xs">
              Debe quedar con (entre {ajuste.bulto.cantidad - maximoQuitar} y {ajuste.bulto.cantidad - 1})
            </Label>
            <Input
              id="ajuste-cantidad"
              type="number"
              inputMode="numeric"
              value={ajuste.cantidad}
              aria-invalid={!ajusteValido}
              onChange={(e) => setAjuste({ ...ajuste, cantidad: e.target.value })}
              className="w-32"
            />
          </div>
        )}
      </DialogoMotivo>
    </div>
  )
}
