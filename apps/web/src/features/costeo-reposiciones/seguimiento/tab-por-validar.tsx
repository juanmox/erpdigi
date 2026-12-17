import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { DialogoMotivo } from '@/components/shared/dialogo-motivo'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { useAuth } from '@/features/auth/auth-context'
import { costeoRollosApi } from '@/features/costeo-rollos/api'
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito } from '@/lib/avisos'
import { cn } from '@/lib/utils'
import { costeoReposicionesApi, type FiltrosSeguimiento } from '../api'
import { NOMBRE_PASO, PASOS_VALIDACION, PERMISO_ASIGNAR_IMPRESORA, PERMISO_PASO } from '../flujo'
import { imprimirRequisiciones } from '../imprimir'
import type { FallaLote, FilaSeguimiento, ReposicionParaImprimir, ResultadoLote } from '../types'
import { DialogoConfirmarImpresion } from './dialogo-confirmar-impresion'
import { DialogoConsumo } from './dialogo-consumo'
import { DialogoTalonario, type ItemTalonario } from './dialogo-talonario'
import { TablaSeguimiento } from './tabla-seguimiento'

type Cola = { clave: string; texto: string; paso?: number; estado: string }

/** Agrupa las fallas de un lote por motivo: se repiten mucho. */
function ResumenFallas({ fallidas }: { fallidas: FallaLote[] }) {
  if (fallidas.length === 0) return null
  const grupos = new Map<string, FallaLote[]>()
  for (const f of fallidas) grupos.set(f.motivo, [...(grupos.get(f.motivo) ?? []), f])
  return (
    <Alert variant="destructive">
      <AlertDescription className="space-y-2">
        <div className="font-medium">{fallidas.length} no se pudieron procesar:</div>
        <ul className="space-y-1 text-xs">
          {[...grupos].map(([motivo, fs]) => (
            <li key={motivo}>
              <b>{fs.length}×</b> {motivo}{' '}
              <span className="text-ink-faint">({fs.map((f) => f.codigo ?? f.idReposicion).join(', ')})</span>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

export function TabPorValidar({
  onVer,
  acciones,
}: {
  onVer: (f: FilaSeguimiento) => void
  /** Botones extra por fila (hoy: "Corregir consumo" de Auditoría y Administración). */
  acciones?: (f: FilaSeguimiento) => React.ReactNode
}) {
  const qc = useQueryClient()
  const marca = useMarcaEmpresa()
  const { tienePermiso, usuario } = useAuth()

  const colas: Cola[] = useMemo(
    () => [
      ...PASOS_VALIDACION.filter((p) => tienePermiso(PERMISO_PASO[p])).map((p) => ({
        clave: `p${p}`,
        texto: `${p}. ${NOMBRE_PASO[p]}`,
        paso: p,
        estado: 'en_validacion',
      })),
      // La cola del equipo de impresión: no es un paso de la secuencia, corre en paralelo.
      ...(tienePermiso(PERMISO_ASIGNAR_IMPRESORA)
        ? [{ clave: 'asig', texto: 'Por asignar consumos', estado: 'por_asignar' }]
        : []),
      ...(tienePermiso('costeo.reposicion.imprimir_requisicion') ? [{ clave: 'imp', texto: '7. Por imprimir', estado: 'por_imprimir' }] : []),
      ...(tienePermiso('costeo.reposicion.despachar')
        ? [
            { clave: 'desp', texto: '8. En bodega', estado: 'por_despachar' },
            { clave: 'rec', texto: '9. Por recoger', estado: 'por_recoger' },
          ]
        : []),
    ],
    [tienePermiso],
  )
  // `?cola=asig` abre directo la cola de impresión (el aviso del equipo apunta ahí).
  const [sp] = useSearchParams()
  const colaPedida = sp.get('cola')
  const [clave, setClave] = useState(colas.some((c) => c.clave === colaPedida) ? colaPedida! : (colas[0]?.clave ?? ''))
  const cola = colas.find((c) => c.clave === clave) ?? colas[0]
  const [seleccion, setSeleccion] = useState<Set<number>>(new Set())
  const [fallidas, setFallidas] = useState<FallaLote[]>([])
  const [pendiente, setPendiente] = useState(false)
  const [devolviendo, setDevolviendo] = useState(false)
  const [entregando, setEntregando] = useState(false)
  // Las requisiciones por numerar que se están por imprimir: piden su talonario (null = cerrado).
  const [pidiendoTalonario, setPidiendoTalonario] = useState<ItemTalonario[] | null>(null)
  // Lo que se acaba de mandar a imprimir y falta confirmar que salió (null = nada).
  const [porConfirmar, setPorConfirmar] = useState<ReposicionParaImprimir[] | null>(null)
  const [recibidos, setRecibidos] = useState<Record<number, string>>({})
  const [comentarios, setComentarios] = useState<Record<number, string>>({})

  useEffect(() => {
    setSeleccion(new Set())
    setFallidas([])
  }, [clave])

  const esAsignacion = cola?.estado === 'por_asignar'
  // Las reposiciones que se están recorriendo en el diálogo de consumos (null = cerrado).
  const [asignando, setAsignando] = useState<FilaSeguimiento[] | null>(null)
  const filtros: FiltrosSeguimiento = esAsignacion
    ? { porAsignar: true, porPagina: 200, pagina: 1 }
    : { porValidar: true, estado: cola?.estado, paso: cola?.paso, porPagina: 200, pagina: 1 }
  // Las impresoras y cuáles tienen rollo ahora: eso decide si el papel sale en el acto.
  const { data: panelRollos } = useQuery({
    queryKey: ['costeo-rollos', 'panel'],
    queryFn: () => costeoRollosApi.panel(),
    enabled: esAsignacion && tienePermiso('costeo.rollo.ver'),
    refetchInterval: 60_000,
  })
  const { data, isFetching } = useQuery({
    queryKey: ['costeo-reposiciones', 'seguimiento', filtros],
    queryFn: () => costeoReposicionesApi.seguimiento(filtros),
    enabled: !!cola,
    refetchInterval: 60_000,
  })
  const filas = data?.filas ?? []
  // Solo lo que de verdad puede mover: las que creó él (o que ya validó en otro
  // paso) aparecen en la cola pero no se pueden marcar.
  const habilitada = (f: FilaSeguimiento) =>
    esAsignacion
      ? f.acciones.asignarImpresora
      : cola?.estado === 'por_imprimir'
      ? f.acciones.imprimir
      : cola?.estado === 'por_despachar'
        ? f.acciones.preparar
        : cola?.estado === 'por_recoger'
          ? f.acciones.entregar
          : f.acciones.validar
  const elegibles = filas.filter(habilitada)
  const bloqueadas = filas.filter((f) => !habilitada(f))
  const motivoBloqueo = (f: FilaSeguimiento) =>
    habilitada(f) ? null : (f.acciones.motivoNoValidar ?? 'No la podés mover desde esta cola.')

  const conteo = (c: Cola) => {
    const r = data?.resumen
    if (!r) return null
    if (c.estado === 'por_asignar') return r.porAsignar
    if (c.paso) return r.porPaso.find((p) => p.paso === c.paso)?.cantidad ?? 0
    return c.estado === 'por_imprimir' ? r.porImprimir : c.estado === 'por_despachar' ? r.porDespachar : r.porRecoger
  }

  function alternar(ids: number[], marcar: boolean) {
    setSeleccion((prev) => {
      const s = new Set(prev)
      for (const id of ids) if (!marcar) s.delete(id)
      else if (elegibles.some((f) => f.idReposicion === id)) s.add(id)
      return s
    })
  }

  function terminar(res: ResultadoLote, verbo: string) {
    setFallidas(res.fallidas)
    if (res.hechas > 0) avisarExito(`${res.hechas} reposición(es) ${verbo}.`)
    setSeleccion(new Set())
    qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
    qc.invalidateQueries({ queryKey: ['costeo-rollos'] })
  }

  async function validar() {
    if (!cola?.paso) return
    setPendiente(true)
    try {
      terminar(await costeoReposicionesApi.validar([...seleccion], cola.paso), cola.paso === 6 ? 'autorizada(s)' : 'validada(s)')
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo validar')
    } finally {
      setPendiente(false)
    }
  }

  async function devolver(motivo: string) {
    if (!cola?.paso) return
    setPendiente(true)
    try {
      terminar(await costeoReposicionesApi.devolver([...seleccion], cola.paso, motivo), 'devuelta(s) a quien la(s) creó')
      setDevolviendo(false)
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo devolver')
    } finally {
      setPendiente(false)
    }
  }

  // Las que todavía no tienen número piden el talonario de cada una; las que ya lo
  // tienen (se mandaron antes y no se confirmó que salieran) lo conservan y no lo
  // vuelven a pedir.
  const seleccionadas = filas.filter((f) => seleccion.has(f.idReposicion))
  const sinNumerar = seleccionadas.filter((f) => !f.requisicion)
  const numeradas = seleccionadas.filter((f) => f.requisicion)

  function pedirTalonario() {
    if (sinNumerar.length === 0) {
      void imprimir([])
      return
    }
    setPidiendoTalonario(sinNumerar.map((f) => ({ idReposicion: f.idReposicion, etiqueta: f.codigo })))
  }

  async function imprimir(talonarios: { idReposicion: number; numeroTalonario: string }[]) {
    setPendiente(true)
    try {
      const res = await costeoReposicionesApi.imprimirRequisiciones([...seleccion], talonarios)
      setPidiendoTalonario(null)
      setFallidas(res.fallidas)
      if (res.reposiciones.length > 0) {
        // Lo ya numerado y sin confirmar sigue en la cola: no se da por impresa hasta que
        // quien imprime lo confirme (el navegador no dice si el diálogo se canceló).
        setPorConfirmar(res.reposiciones)
        imprimirRequisiciones(res.reposiciones, usuario?.nombreCompleto ?? '', marca)
      }
      setSeleccion(new Set())
      qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo imprimir')
    } finally {
      setPendiente(false)
    }
  }

  async function confirmarImpresion(ids: number[]) {
    setPendiente(true)
    try {
      const res = await costeoReposicionesApi.confirmarImpresion(ids)
      setPorConfirmar(null)
      setFallidas(res.fallidas)
      if (res.hechas > 0) avisarExito(`${res.hechas} requisición(es) confirmadas: pasan a bodega.`)
      setSeleccion(new Set())
      qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo confirmar la impresión')
    } finally {
      setPendiente(false)
    }
  }

  // Bodega deja listas las requisiciones: avisa a quien las pidió y a su encargado de área.
  async function preparar() {
    setPendiente(true)
    try {
      terminar(await costeoReposicionesApi.preparar([...seleccion]), 'lista(s) para recoger (ya se avisó a quien las pidió)')
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo dejar lista')
    } finally {
      setPendiente(false)
    }
  }

  async function entregar() {
    setPendiente(true)
    try {
      const items = [...seleccion].map((id) => ({
        idReposicion: id,
        recibidoPor: recibidos[id]?.trim() || undefined,
        comentario: comentarios[id]?.trim() || undefined,
      }))
      terminar(await costeoReposicionesApi.entregar(items), 'entregada(s) al solicitante')
      setEntregando(false)
      setRecibidos({})
      setComentarios({})
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo marcar la entrega')
    } finally {
      setPendiente(false)
    }
  }

  if (colas.length === 0)
    return <p className="rounded-md border p-6 text-center text-sm text-ink-faint">No tenés asignado ningún paso del flujo.</p>

  const sel = seleccion.size
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1 rounded-md border p-0.5">
        {colas.map((c) => (
          <Button key={c.clave} size="sm" variant={c.clave === cola?.clave ? 'secondary' : 'ghost'} onClick={() => setClave(c.clave)}>
            {c.texto}
            {c.clave === cola?.clave && conteo(c) != null && <span className="ml-1 font-semibold tabular-nums">({conteo(c)})</span>}
          </Button>
        ))}
      </div>

      <p className="text-xs text-ink-faint">
        {esAsignacion
          ? 'Reposiciones sin sus consumos (o cuya impresora no tenía rollo). Seleccionalas y cargá impresora, tela y yardas de cada defecto: si la reposición ya está autorizada, el papel sale del rollo y se escribe en los Google Sheets; si no, sale cuando se autorice. En las registradas sin validaciones se usa el rollo que estaba montado cuando se registraron; en las demás, el montado ahora.'
          : cola?.paso === 6
          ? 'Al autorizar se descuenta el papel del rollo montado ahora en la impresora asignada. Si todavía no tiene sus consumos, queda autorizada y el papel sale cuando el equipo de impresión los asigne.'
          : cola?.estado === 'por_imprimir'
            ? 'Al imprimir se pide el número del talonario físico de cada una y se les asigna su número de requisición (RQ). Después de mandarlas a imprimir tenés que confirmar que salieron: recién ahí pasan a bodega. Las que no confirmes siguen acá, con su número, para volver a imprimirlas (no cuentan como copia).'
            : cola?.estado === 'por_despachar'
              ? 'Cuando la requisición esté lista, marcala y se le avisa a quien la pidió y a su encargado de área: desde ahí el tiempo corre a cargo de ellos. Si la persona ya está en bodega, entregala directo.'
              : cola?.estado === 'por_recoger'
                ? 'Ya se avisó. Marcá la entrega cuando el solicitante llegue a recoger; el tiempo que tardó queda a su nombre.'
                : 'Ordenado por corte y, dentro de cada uno, lo más antiguo primero. Validá lo que corresponde o devolvelo a quien lo creó con el motivo.'}
        {bloqueadas.length > 0 && ` · ${bloqueadas.length} no las podés mover vos: aparecen deshabilitadas con el motivo (por ejemplo, las creaste vos).`}
        {isFetching && ' · actualizando…'}
      </p>

      <ResumenFallas fallidas={fallidas} />

      {esAsignacion && (
        <div className="space-y-2 rounded-md border p-2">
          <p className="text-xs font-medium text-ink-muted">Impresoras con rollo montado ahora</p>
          <div className="flex flex-wrap gap-1">
            {(panelRollos ?? []).map((p) => (
              <span
                key={p.impresora.idImpresora}
                className={cn(
                  'rounded-md border px-2 py-1 text-xs',
                  p.montaje ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-border text-ink-faint',
                )}
              >
                {p.impresora.codigo}
                {!p.montaje && ' · sin rollo'}
              </span>
            ))}
            {!panelRollos && <span className="text-xs text-ink-faint">No se pudo cargar el estado de los rollos.</span>}
          </div>
        </div>
      )}

      <div
        className={cn(
          'sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-md border bg-background p-2',
          sel === 0 && 'text-ink-faint',
        )}
      >
        <span className="text-sm">{sel} seleccionada(s)</span>
        {cola?.paso && (
          <>
            <Button size="sm" disabled={sel === 0 || pendiente} onClick={validar}>
              {pendiente ? 'Aplicando…' : cola.paso === 6 ? `Autorizar (${sel})` : `Validar (${sel})`}
            </Button>
            <Button size="sm" variant="outline" disabled={sel === 0 || pendiente} onClick={() => setDevolviendo(true)}>
              Devolver ({sel})
            </Button>
          </>
        )}
        {esAsignacion && (
          <Button
            size="sm"
            disabled={sel === 0}
            onClick={() => setAsignando(filas.filter((f) => seleccion.has(f.idReposicion)))}
          >
            Asignar consumos ({sel})
          </Button>
        )}
        {cola?.estado === 'por_imprimir' && (
          <>
            <Button size="sm" disabled={sel === 0 || pendiente} onClick={pedirTalonario}>
              Imprimir requisiciones ({sel})
            </Button>
            {numeradas.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={pendiente}
                onClick={() => confirmarImpresion(numeradas.map((f) => f.idReposicion))}
              >
                Ya salieron: confirmar ({numeradas.length})
              </Button>
            )}
          </>
        )}
        {cola?.estado === 'por_despachar' && (
          <>
            <Button size="sm" disabled={sel === 0 || pendiente} onClick={preparar}>
              {pendiente ? 'Aplicando…' : `Dejar listas y avisar (${sel})`}
            </Button>
            <Button size="sm" variant="outline" disabled={sel === 0 || pendiente} onClick={() => setEntregando(true)}>
              Entregar directo ({sel})
            </Button>
          </>
        )}
        {cola?.estado === 'por_recoger' && (
          <Button size="sm" disabled={sel === 0 || pendiente} onClick={() => setEntregando(true)}>
            Marcar entregadas ({sel})
          </Button>
        )}
        {sel > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setSeleccion(new Set())}>
            Limpiar selección
          </Button>
        )}
      </div>

      {filas.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-ink-faint">No hay nada pendiente en esta cola.</p>
      ) : (
        <TablaSeguimiento
          filas={filas}
          seleccion={seleccion}
          onAlternar={alternar}
          onVer={onVer}
          acciones={acciones}
          bloqueo={motivoBloqueo}
        />
      )}
      {data && data.total > filas.length && (
        <p className="text-xs text-ink-faint">Se muestran las {filas.length} más antiguas de {data.total}.</p>
      )}

      {asignando && (
        <DialogoConsumo
          filas={asignando}
          panelRollos={panelRollos}
          onCerrar={() => {
            setAsignando(null)
            setSeleccion(new Set())
          }}
        />
      )}

      <DialogoMotivo
        abierto={devolviendo}
        titulo={`Devolver ${sel} reposición(es)`}
        descripcion="Vuelven a quien las creó para que las corrija. Al reenviarlas, el flujo empieza otra vez desde el paso 2."
        textoConfirmar="Devolver"
        placeholder="Ej.: las yardas de papel no corresponden a la pieza indicada…"
        pendiente={pendiente}
        onCerrar={() => setDevolviendo(false)}
        onConfirmar={devolver}
      />

      <DialogoConfirmarImpresion
        cantidad={porConfirmar?.length ?? 0}
        etiquetas={(porConfirmar ?? []).map((r) =>
          r.requisicion ? `RQ-${String(r.requisicion.numero).padStart(6, '0')}` : r.codigoRepo,
        )}
        pendiente={pendiente}
        onSalieron={() => porConfirmar && confirmarImpresion(porConfirmar.map((r) => r.idReposicion))}
        onReimprimir={() => porConfirmar && imprimirRequisiciones(porConfirmar, usuario?.nombreCompleto ?? '', marca)}
        onDespues={() => setPorConfirmar(null)}
      />

      <DialogoTalonario
        items={pidiendoTalonario}
        titulo={`Imprimir ${pidiendoTalonario?.length ?? 0} requisición(es)`}
        descripcion="Escribí el número del talonario físico de cada una. Con eso se imprime. Si cerrás esto sin escribirlo, no se imprime nada: podés volver a intentarlo, o anotarlo después con «Talonario» en Reposiciones."
        textoConfirmar="Imprimir"
        pendiente={pendiente}
        onCerrar={() => setPidiendoTalonario(null)}
        onConfirmar={imprimir}
      />

      <Dialog open={entregando} onOpenChange={(v) => !v && !pendiente && setEntregando(false)}>
        <DialogContent className="max-h-[85svh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Marcar {sel} como entregada(s)</DialogTitle>
            <DialogDescription>
              Quién recogió y un comentario, si querés dejarlos anotados (son opcionales).
              {cola?.estado === 'por_despachar' && ' Se dejan listas y entregadas en el mismo momento.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {filas
              .filter((f) => seleccion.has(f.idReposicion))
              .map((f) => (
                <div key={f.idReposicion} className="grid grid-cols-[7.5rem_1fr] items-center gap-x-2 gap-y-1 border-b border-border pb-2 last:border-b-0 last:pb-0">
                  <span className="truncate font-mono text-xs" title={f.codigo}>
                    {f.requisicion ? `RQ-${String(f.requisicion.numero).padStart(6, '0')}` : f.codigo}
                  </span>
                  <Input
                    value={recibidos[f.idReposicion] ?? ''}
                    onChange={(e) => setRecibidos((t) => ({ ...t, [f.idReposicion]: e.target.value }))}
                    placeholder="Recibió"
                    maxLength={80}
                    aria-label={`Quién recibió ${f.codigo}`}
                  />
                  <Input
                    className="col-start-2"
                    value={comentarios[f.idReposicion] ?? ''}
                    onChange={(e) => setComentarios((t) => ({ ...t, [f.idReposicion]: e.target.value }))}
                    placeholder="Comentario (opcional)"
                    maxLength={300}
                    aria-label={`Comentario de la entrega de ${f.codigo}`}
                  />
                </div>
              ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntregando(false)} disabled={pendiente}>
              Cancelar
            </Button>
            <Button onClick={entregar} disabled={pendiente}>
              {pendiente ? 'Aplicando…' : 'Confirmar entrega'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
