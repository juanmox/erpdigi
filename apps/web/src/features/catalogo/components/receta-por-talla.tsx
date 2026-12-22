import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'
import type { ClipboardEvent, ReactNode } from 'react'
import { AutocompleteBuscador } from '@/components/shared/autocomplete-buscador'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/features/auth/auth-context'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { formatGTQ } from '@digitexsa-erp/shared-utils'
import { catalogoApi } from '../api'
import { recetaTallaApi, type LineaMatriz, type MatrizReceta, type TallaMatriz } from '../receta-talla-api'
import type { Desarrollo } from '../types'

type Panel =
  | { tipo: 'liberar'; idTalla: number }
  | { tipo: 'reabrir'; idTalla: number }
  | { tipo: 'etiquetas' }
  | { tipo: 'copiar' }
  | { tipo: 'tallas' }
  | null

const numero = (t: string) => (t.trim() === '' ? NaN : Number(t.replace(',', '.')))
const yd = (n: number | null) => (n === null ? '—' : n.toFixed(4))

/**
 * Lo escrito y todavía sin guardar se guarda en la pestaña del navegador: cerrar
 * la ventana, cambiar de pestaña o recargar no obliga a volver a teclearlo.
 */
function useBorrador(idDesarrollo: number) {
  const llave = `receta-talla:${idDesarrollo}`
  const [borrador, setBorrador] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(llave) ?? '{}') as Record<string, string>
    } catch {
      return {}
    }
  })
  useEffect(() => {
    if (Object.keys(borrador).length) sessionStorage.setItem(llave, JSON.stringify(borrador))
    else sessionStorage.removeItem(llave)
  }, [borrador, llave])
  return [borrador, setBorrador] as const
}

export function RecetaPorTalla({ idDesarrollo, soloLectura }: { idDesarrollo: number; soloLectura?: boolean }) {
  const { tienePermiso } = useAuth()
  const puedeEditar = !soloLectura && tienePermiso('recetas.recetas.editar')
  const puedeLiberar = !soloLectura && tienePermiso('recetas.talla.liberar')
  const queryClient = useQueryClient()
  const { data: m, error } = useQuery({
    queryKey: ['catalogo', 'receta-talla', idDesarrollo],
    queryFn: () => recetaTallaApi.matriz(idDesarrollo),
  })
  const [borrador, setBorrador] = useBorrador(idDesarrollo)
  const [panel, setPanel] = useState<Panel>(null)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const cambios = Object.keys(borrador).length

  async function hacer(accion: () => Promise<string | void>) {
    setMensaje(null)
    setOcupado(true)
    try {
      const texto = await accion()
      if (texto) setMensaje({ tipo: 'ok', texto })
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof ApiError ? e.message : 'No se pudo completar' })
    } finally {
      setOcupado(false)
      // Cambia la matriz, los costos, la lista de pendientes y el informe.
      queryClient.invalidateQueries({ queryKey: ['catalogo'] })
      queryClient.invalidateQueries({ queryKey: ['recetas'] })
    }
  }

  if (error) return <p className="text-destructive text-sm">{(error as Error).message}</p>
  if (!m) return <p className="text-muted-foreground text-sm">Cargando…</p>

  const sugeridos = m.tallas.filter((t) => t.estado !== 'LIBERADA').reduce((a, t) => a + t.sugeridos, 0)
  const invalidos = Object.values(borrador).filter((v) => !(numero(v) >= 0)).length

  function guardar() {
    void hacer(async () => {
      const valores = Object.entries(borrador).map(([k, v]) => {
        const [idLinea, idTalla] = k.split('|').map(Number)
        return { idLinea, idTalla, consumo: numero(v) }
      })
      await recetaTallaApi.valores(idDesarrollo, valores)
      setBorrador({})
      return `${valores.length} valor(es) guardados`
    })
  }

  return (
    <div className="space-y-3">
      {m.idTallaBase === null && (
        <Alert variant="destructive">
          <AlertDescription>
            Este desarrollo no tiene talla base. Asignala en “Editar” antes de llenar por talla.
          </AlertDescription>
        </Alert>
      )}
      {mensaje && (
        <Alert variant={mensaje.tipo === 'error' ? 'destructive' : 'default'}>
          <AlertDescription>{mensaje.texto}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {puedeEditar && (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={ocupado || cambios > 0 || sugeridos === 0}
              onClick={() =>
                hacer(
                  async () =>
                    `${(await recetaTallaApi.validar(idDesarrollo)).validados} sugerido(s) dados por revisados`,
                )
              }
            >
              Dar por revisados ({sugeridos})
            </Button>
            <Button size="sm" variant="outline" disabled={cambios > 0} onClick={() => setPanel({ tipo: 'tallas' })}>
              Tallas de la receta
            </Button>
            <Button size="sm" variant="outline" disabled={cambios > 0} onClick={() => setPanel({ tipo: 'copiar' })}>
              Copiar de otro desarrollo
            </Button>
            <Button size="sm" variant="outline" disabled={cambios > 0} onClick={() => setPanel({ tipo: 'etiquetas' })}>
              Etiquetas por talla
            </Button>
          </>
        )}
        <Button size="sm" variant="outline" onClick={() => hacer(() => recetaTallaApi.exportar(idDesarrollo))}>
          Exportar a Excel
        </Button>
        <span className="text-muted-foreground ml-auto flex flex-wrap items-center gap-3 text-xs">
          <span className="rounded border border-amber-400 bg-amber-100 px-1.5 text-amber-900">
            Sugerido sin revisar
          </span>
          <span className="rounded border border-emerald-500 bg-emerald-50 px-1.5 text-emerald-900">Liberada</span>
          <span>Gris = igual que la base</span>
        </span>
      </div>

      {cambios > 0 && (
        <div className="bg-muted flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <span>
            {cambios} cambio(s) sin guardar. Se conservan aunque cierres esta ventana.
            {invalidos > 0 && <span className="text-destructive"> {invalidos} no es un número válido.</span>}
          </span>
          <Button size="sm" className="ml-auto" disabled={ocupado || invalidos > 0} onClick={guardar}>
            Guardar cambios
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setBorrador({})}>
            Descartar
          </Button>
        </div>
      )}

      <Matriz
        m={m}
        borrador={borrador}
        setBorrador={setBorrador}
        puedeEditar={puedeEditar}
        puedeLiberar={puedeLiberar}
        ocupado={ocupado || cambios > 0}
        onPanel={setPanel}
        onVaria={(l, varia) => {
          if (!varia && !confirm(`¿Volver "${l.codigo}" igual en todas las tallas? Se borran sus valores por talla.`))
            return
          void hacer(async () => {
            await recetaTallaApi.varia(idDesarrollo, l.idLinea, varia)
          })
        }}
      />

      {panel && (
        <Paneles
          key={`${panel.tipo}-${'idTalla' in panel ? panel.idTalla : ''}`}
          m={m}
          panel={panel}
          cerrar={() => setPanel(null)}
          hacer={hacer}
          ocupado={ocupado}
          puedeEditar={puedeEditar}
        />
      )}
    </div>
  )
}

function Matriz({
  m,
  borrador,
  setBorrador,
  puedeEditar,
  puedeLiberar,
  ocupado,
  onPanel,
  onVaria,
}: {
  m: MatrizReceta
  borrador: Record<string, string>
  setBorrador: (f: (b: Record<string, string>) => Record<string, string>) => void
  puedeEditar: boolean
  puedeLiberar: boolean
  ocupado: boolean
  onPanel: (p: Panel) => void
  onVaria: (l: LineaMatriz, varia: boolean) => void
}) {
  const editable = (t: TallaMatriz) => puedeEditar && !t.esBase && t.estado !== 'LIBERADA'
  const guardado = (l: LineaMatriz, t: TallaMatriz) => {
    const v = l.valores[t.idTalla]
    return v ? String(v.consumo) : ''
  }

  function escribir(cambios: [LineaMatriz, TallaMatriz, string][]) {
    setBorrador((actual) => {
      const nuevo = { ...actual }
      for (const [l, t, texto] of cambios) {
        const k = `${l.idLinea}|${t.idTalla}`
        const antes = guardado(l, t)
        if (texto === antes || (antes !== '' && numero(texto) === Number(antes))) delete nuevo[k]
        else nuevo[k] = texto
      }
      return nuevo
    })
  }

  /** Pegar una fila de Excel: reparte los valores hacia la derecha. */
  function pegar(e: ClipboardEvent<HTMLInputElement>, l: LineaMatriz, desde: number) {
    const texto = e.clipboardData.getData('text')
    if (!texto.includes('\t')) return
    e.preventDefault()
    const celdas = texto.replace(/[\r\n]+$/, '').split('\t')
    escribir(
      celdas.flatMap((v, i): [LineaMatriz, TallaMatriz, string][] => {
        const t = m.tallas[desde + i]
        return t && editable(t) && v.trim() !== '' ? [[l, t, v.trim()]] : []
      }),
    )
  }

  const pie = (etiqueta: string, celda: (t: TallaMatriz) => ReactNode, clase?: string) => (
    <tr className={cn('border-t', clase)}>
      <td className="bg-popover sticky left-0 z-10 px-2 py-1 font-medium" colSpan={2}>
        {etiqueta}
      </td>
      {m.tallas.map((t) => (
        <td key={t.idTalla} className={cn('px-1 py-1 text-right tabular-nums', t.esBase && 'bg-muted')}>
          {celda(t)}
        </td>
      ))}
    </tr>
  )

  return (
    <div className="max-h-[52vh] overflow-auto rounded-md border">
      <table className="w-max border-collapse text-xs">
        <thead className="bg-popover sticky top-0 z-20">
          <tr className="border-b align-bottom">
            <th className="bg-popover sticky left-0 z-30 w-36 min-w-36 px-2 py-1 text-left font-medium sm:w-72 sm:min-w-72">
              Insumo
            </th>
            <th className="px-1 py-1 font-medium">Varía</th>
            {m.tallas.map((t) => (
              <th
                key={t.idTalla}
                className={cn('w-16 min-w-16 sm:w-20 sm:min-w-20 px-1 py-1 text-center font-medium', t.esBase && 'bg-muted')}
              >
                <div className="text-sm font-semibold">{t.nombre}</div>
                <div className="text-muted-foreground flex min-h-4 items-center justify-center gap-0.5 text-[10px] font-normal">
                  {t.estado === 'LIBERADA' ? (
                    <span
                      className="flex items-center gap-0.5 text-emerald-700"
                      title={`Liberada por ${t.liberadaPor ?? '?'}${t.motivoLiberacion ? `: ${t.motivoLiberacion}` : ''}`}
                    >
                      <Lock className="size-3" /> liberada
                    </span>
                  ) : t.sugeridos > 0 ? (
                    `${t.sugeridos} sin revisar`
                  ) : t.estado === 'REABIERTA' ? (
                    <span title={t.motivoReapertura ?? ''}>reabierta</span>
                  ) : t.esBase ? (
                    'base'
                  ) : null}
                </div>
                {puedeLiberar && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1.5 text-[11px]"
                    disabled={ocupado}
                    onClick={() =>
                      onPanel({ tipo: t.estado === 'LIBERADA' ? 'reabrir' : 'liberar', idTalla: t.idTalla })
                    }
                  >
                    {t.estado === 'LIBERADA' ? 'Reabrir' : 'Liberar'}
                  </Button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.lineas.map((l, i) => (
            <Fragment key={l.idLinea}>
              {l.categoria !== m.lineas[i - 1]?.categoria && (
                <tr className="bg-muted/60">
                  <td className="bg-muted sticky left-0 px-2 py-0.5 font-semibold" colSpan={2}>
                    {l.categoria}
                  </td>
                  <td colSpan={m.tallas.length} />
                </tr>
              )}
              <tr className="border-t">
                <td className="bg-popover sticky left-0 z-10 max-w-36 px-2 py-1 sm:max-w-72">
                  <div className="truncate" title={`${l.codigo} ${l.descripcion}`}>
                    <span className="font-medium">{l.codigo}</span> {l.descripcion}
                  </div>
                  <div className="text-muted-foreground text-[10px]">
                    {l.unidad}
                    {l.area && ` · ${l.area}`}
                    {l.esPapelRollo && (
                      <span className="text-accent-brand-strong font-semibold"> · papel del rollo</span>
                    )}
                  </div>
                </td>
                <td className="px-1 text-center">
                  <Checkbox
                    checked={l.varia}
                    disabled={!puedeEditar || ocupado}
                    aria-label={`${l.codigo} varía por talla`}
                    onCheckedChange={(v) => onVaria(l, v === true)}
                  />
                </td>
                {m.tallas.map((t, idx) => {
                  const v = l.valores[t.idTalla]
                  const k = `${l.idLinea}|${t.idTalla}`
                  const liberada = t.estado === 'LIBERADA'
                  return (
                    <td
                      key={t.idTalla}
                      className={cn(
                        'px-1 py-0.5 text-right tabular-nums',
                        t.esBase && 'bg-muted',
                        liberada && 'bg-emerald-50',
                      )}
                    >
                      {t.esBase ? (
                        <span className="font-medium">{l.consumoBase}</span>
                      ) : !l.varia ? (
                        <span className="text-muted-foreground">{l.consumoBase}</span>
                      ) : !editable(t) ? (
                        <span>{v ? v.consumo : l.consumoBase}</span>
                      ) : (
                        <input
                          className={cn(
                            'border-input h-7 w-full rounded border bg-transparent px-1 text-right tabular-nums outline-none focus:border-ring',
                            v?.estado === 'SUGERIDO' && 'border-amber-400 bg-amber-100 text-amber-950',
                            !v && 'border-destructive',
                            borrador[k] !== undefined &&
                              'border-accent-brand bg-background text-foreground font-semibold',
                          )}
                          inputMode="decimal"
                          aria-label={`${l.codigo} talla ${t.nombre}`}
                          placeholder={String(l.consumoBase)}
                          value={borrador[k] ?? guardado(l, t)}
                          onChange={(e) => escribir([[l, t, e.target.value]])}
                          onPaste={(e) => pegar(e, l, idx)}
                        />
                      )}
                    </td>
                  )
                })}
              </tr>
            </Fragment>
          ))}
        </tbody>
        <tfoot className="bg-popover">
          {pie('Papel del rollo (yd por pieza)', (t) => yd(t.ydPapel), 'font-semibold')}
          {pie('Consumo Estándar (yd)', (t) => yd(t.ydEstandar))}
          {pie('Diferencia', (t) =>
            t.desvio === null ? (
              '—'
            ) : (
              <span className={cn(Math.abs(t.desvio) > 0.15 && 'text-destructive font-semibold')}>
                {t.desvio > 0 ? '+' : ''}
                {Math.round(t.desvio * 100)} %
              </span>
            ),
          )}
          {pie('Costo por pieza', (t) => formatGTQ(t.costo), 'font-semibold')}
        </tfoot>
      </table>
    </div>
  )
}

function Caja({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm" ref={(n) => n?.scrollIntoView({ block: 'nearest' })}>
      <p className="font-semibold">{titulo}</p>
      {children}
    </div>
  )
}

function Paneles({
  m,
  panel,
  cerrar,
  hacer,
  ocupado,
  puedeEditar,
}: {
  m: MatrizReceta
  panel: NonNullable<Panel>
  cerrar: () => void
  hacer: (accion: () => Promise<string | void>) => Promise<void>
  ocupado: boolean
  puedeEditar: boolean
}) {
  const id = m.idDesarrollo
  const [texto, setTexto] = useState('')
  const [origen, setOrigen] = useState<Desarrollo | null>(null)
  const [completa, setCompleta] = useState(true)
  const [tallas, setTallas] = useState(() => new Set(m.tallas.map((t) => t.idTalla)))
  const { data: candidatos } = useQuery({
    queryKey: ['catalogo', 'desarrollos', 'copiar', texto],
    queryFn: () => catalogoApi.listarDesarrollos({ q: origen ? origen.codigo : texto || undefined, limit: 20 }),
    enabled: panel.tipo === 'copiar',
  })
  const { data: etiquetas } = useQuery({
    queryKey: ['catalogo', 'receta-talla', id, 'etiquetas'],
    queryFn: () => recetaTallaApi.previewEtiquetas(id),
    enabled: panel.tipo === 'etiquetas',
  })

  const ejecutar = (accion: () => Promise<string>) =>
    void hacer(async () => {
      const r = await accion()
      cerrar()
      return r
    })
  const cancelar = (
    <Button size="sm" variant="ghost" onClick={cerrar}>
      Cancelar
    </Button>
  )

  if (panel.tipo === 'liberar') {
    const t = m.tallas.find((x) => x.idTalla === panel.idTalla)!
    return (
      <Caja titulo={`Liberar la talla ${t.nombre}`}>
        {t.bloqueos.length > 0 ? (
          <>
            <p>Todavía no se puede liberar:</p>
            <ul className="text-destructive list-disc pl-5">
              {t.bloqueos.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              {puedeEditar && t.sugeridos > 0 && (
                <Button
                  size="sm"
                  disabled={ocupado}
                  onClick={() =>
                    hacer(
                      async () =>
                        `${(await recetaTallaApi.validar(id, t.idTalla)).validados} valor(es) de la talla ${t.nombre} dados por revisados`,
                    )
                  }
                >
                  Revisar solo esta talla ({t.sugeridos})
                </Button>
              )}
              {cancelar}
            </div>
          </>
        ) : (
          <>
            <p>
              Papel del rollo: <strong>{yd(t.ydPapel)} yd</strong> por pieza · Consumo Estándar: {yd(t.ydEstandar)} yd.
              Al liberar, este valor queda fijo y es el que descuenta el rollo cuando la empresa usa las recetas.
            </p>
            {t.advertencias.length > 0 && (
              <>
                <ul className="list-disc pl-5 text-amber-700">
                  {t.advertencias.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
                <Textarea placeholder="Motivo (obligatorio)" value={texto} onChange={(e) => setTexto(e.target.value)} />
              </>
            )}
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={ocupado || (t.advertencias.length > 0 && !texto.trim())}
                onClick={() =>
                  ejecutar(async () => {
                    await recetaTallaApi.liberar(id, t.idTalla, texto.trim() || undefined)
                    return `Talla ${t.nombre} liberada`
                  })
                }
              >
                Liberar talla
              </Button>
              {cancelar}
            </div>
          </>
        )}
      </Caja>
    )
  }

  if (panel.tipo === 'reabrir') {
    const t = m.tallas.find((x) => x.idTalla === panel.idTalla)!
    return (
      <Caja titulo={`Reabrir la talla ${t.nombre}`}>
        <p>Mientras esté reabierta, el rollo vuelve a descontar por Consumo Estándar. Lo ya enviado no cambia.</p>
        <Textarea placeholder="Motivo (obligatorio)" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={ocupado || texto.trim().length < 3}
            onClick={() =>
              ejecutar(async () => {
                await recetaTallaApi.reabrir(id, t.idTalla, texto.trim())
                return `Talla ${t.nombre} reabierta`
              })
            }
          >
            Reabrir talla
          </Button>
          {cancelar}
        </div>
      </Caja>
    )
  }

  if (panel.tipo === 'tallas') {
    return (
      <Caja titulo="Tallas de la receta">
        <p className="text-muted-foreground text-xs">
          La talla base siempre queda. Quitar una talla borra sus valores.
        </p>
        <div className="grid max-h-40 grid-cols-4 gap-1 overflow-auto sm:grid-cols-8">
          {m.catalogoTallas.map((t) => (
            <label key={t.idTalla} className="flex items-center gap-1 text-xs">
              <Checkbox
                checked={tallas.has(t.idTalla) || t.idTalla === m.idTallaBase}
                disabled={t.idTalla === m.idTallaBase}
                onCheckedChange={(v) =>
                  setTallas((s) => {
                    const n = new Set(s)
                    if (v === true) n.add(t.idTalla)
                    else n.delete(t.idTalla)
                    return n
                  })
                }
              />
              {t.nombre}
            </label>
          ))}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={ocupado}
            onClick={() =>
              ejecutar(async () => {
                await recetaTallaApi.corrido(id, [...tallas])
                return 'Tallas actualizadas'
              })
            }
          >
            Guardar tallas
          </Button>
          {cancelar}
        </div>
      </Caja>
    )
  }

  if (panel.tipo === 'copiar') {
    return (
      <Caja titulo="Copiar de otro desarrollo">
        <p className="text-muted-foreground text-xs">
          Para variantes del mismo modelo. Llena las tallas de los insumos que coincidan (mismo código y área), como
          sugeridos, sin pisar lo ya revisado.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={completa} onCheckedChange={(v) => setCompleta(v === true)} />
          <span>
            Agregar también los insumos que falten, con su área, consumo de la talla base y tallas.
            <span className="text-muted-foreground block text-xs">
              Cambia el costo de esta receta. Los insumos que ya tiene no se tocan.
            </span>
          </span>
        </label>
        <AutocompleteBuscador
          valor={texto}
          onValorChange={(v) => {
            setTexto(v)
            setOrigen(null)
          }}
          items={(candidatos?.desarrollos ?? []).filter((d) => d.idDesarrollo !== id)}
          getKey={(d) => d.idDesarrollo}
          onSeleccionar={(d) => {
            setOrigen(d)
            setTexto(`${d.codigo} — ${d.descripcion}`)
          }}
          placeholder="Buscar desarrollo por código o descripción…"
          renderItem={(d) => (
            <span>
              <span className="font-semibold">{d.codigo}</span> — {d.descripcion}
            </span>
          )}
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={ocupado || !origen}
            onClick={() =>
              ejecutar(async () => {
                const r = await recetaTallaApi.copiar(id, origen!.codigo, completa)
                return [
                  `${r.agregados} insumo(s) agregados y ${r.copiados} valor(es) por talla copiados en ${r.lineas} insumo(s).`,
                  ...r.avisos,
                ].join(' ')
              })
            }
          >
            Copiar
          </Button>
          {cancelar}
        </div>
      </Caja>
    )
  }

  return (
    <Caja titulo="Etiquetas por talla">
      {!etiquetas ? (
        <p className="text-muted-foreground">Cargando…</p>
      ) : etiquetas.familias.length === 0 ? (
        <>
          <p>No hay etiquetas de varias tallas en esta receta: no hay nada que repartir.</p>
          {cancelar}
        </>
      ) : (
        <>
          <p>Cada etiqueta quedará con su cantidad solo en su talla y 0 en las demás.</p>
          {etiquetas.familias.map((f) => (
            <p key={f.familia} className="text-xs">
              <strong>{f.familia}</strong>: {f.tallas.join(', ')}
              {f.sinEtiqueta.length > 0 && (
                <span className="text-destructive"> · sin etiqueta para {f.sinEtiqueta.join(', ')}</span>
              )}
            </p>
          ))}
          <div className="overflow-x-auto">
            <table className="text-xs tabular-nums">
              <tbody>
                <tr>
                  <th className="pr-3 text-left">Talla</th>
                  {etiquetas.costos.map((c) => (
                    <th key={c.talla} className="px-2 text-right">
                      {c.talla}
                      {c.esBase && ' (base)'}
                    </th>
                  ))}
                </tr>
                <tr>
                  <td className="pr-3">Costo hoy</td>
                  {etiquetas.costos.map((c) => (
                    <td key={c.talla} className="px-2 text-right">
                      {formatGTQ(c.antes)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="pr-3">Quedaría</td>
                  {etiquetas.costos.map((c) => (
                    <td key={c.talla} className="px-2 text-right font-semibold">
                      {formatGTQ(c.despues)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-amber-700">
            Esto corrige también la talla base, así que puede cambiar el costo actual del producto y de cotizaciones
            nuevas.
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={ocupado || etiquetas.liberadas.length > 0}
              onClick={() =>
                ejecutar(async () => {
                  await recetaTallaApi.aplicarEtiquetas(id)
                  return 'Etiquetas repartidas por talla'
                })
              }
            >
              Aplicar
            </Button>
            {cancelar}
          </div>
          {etiquetas.liberadas.length > 0 && (
            <p className="text-destructive text-xs">
              Reabrí primero las tallas liberadas ({etiquetas.liberadas.join(', ')}).
            </p>
          )}
        </>
      )}
    </Caja>
  )
}
