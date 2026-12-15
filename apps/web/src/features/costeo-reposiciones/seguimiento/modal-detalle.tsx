import { useQuery } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { costeoReposicionesApi } from '../api'
import {
  claseSemaforo,
  clasePuntoSemaforo,
  duracion,
  etiquetaCorte,
  fechaHoraGT,
  minutosTexto,
  tiempoTotal,
} from '../flujo'
import type { ColorSemaforo, FilaSeguimiento } from '../types'
import { PasosMini } from './pasos-mini'
import { ChipEstado } from './tabla-seguimiento'

const ACCION: Record<string, { texto: string; clase: string }> = {
  CREAR: { texto: 'Creó', clase: 'border-border' },
  VALIDAR: { texto: 'Validó', clase: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
  DEVOLVER: { texto: 'Devolvió', clase: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400' },
  CORREGIR: { texto: 'Corrigió y reenvió', clase: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400' },
  IMPRIMIR: { texto: 'Imprimió requisición', clase: 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-400' },
  REIMPRIMIR: { texto: 'Reimprimió (copia)', clase: 'border-border' },
  PREPARAR: { texto: 'Dejó lista (avisó)', clase: 'border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-400' },
  DESPACHAR: { texto: 'Entregó al solicitante', clase: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
  ANULAR: { texto: 'Anuló', clase: 'border-destructive/40 bg-destructive/10 text-destructive' },
  SIN_VALIDACION: { texto: 'Autorizó sin validaciones', clase: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400' },
  ASIGNAR_IMPRESORA: { texto: 'Asignó los consumos', clase: 'border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-400' },
  EDITAR: { texto: 'Editó los datos', clase: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400' },
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] text-ink-faint">{etiqueta}</div>
      <div className="text-sm break-words text-ink">{valor || '—'}</div>
    </div>
  )
}

const TEXTO_CIERRE = {
  despachada: 'desde el registro hasta la entrega',
  anulada: 'desde el registro hasta la anulación',
  en_curso: 'desde el registro, sigue corriendo',
} as const

function Tramo({
  titulo,
  ayuda,
  minutos,
  color,
  corriendo,
}: {
  titulo: string
  ayuda: string
  minutos: number | null
  color?: ColorSemaforo | null
  corriendo?: boolean
}) {
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="text-[11px] text-ink-faint">{titulo}</div>
      <div className={cn('flex items-center gap-1.5 text-base font-bold tabular-nums', color ? claseSemaforo(color) : 'text-ink')}>
        {color && color !== 'neutro' && <span className={cn('inline-block size-2.5 rounded-full', clasePuntoSemaforo(color))} />}
        {minutos == null ? '—' : minutosTexto(minutos)}
        {corriendo && <span className="text-[11px] font-normal text-ink-faint">corriendo</span>}
      </div>
      <div className="text-[11px] text-ink-faint">{ayuda}</div>
    </div>
  )
}

/**
 * El parámetro de medición inmediato: cuánto lleva (o llevó) la reposición entera,
 * partido en las tres partes que importan. Solo el tramo del corte lleva color: esperar
 * el corte es lo esperado, y la espera de quien debe recoger no es de bodega.
 */
function TiempoTotal({ fila }: { fila: FilaSeguimiento }) {
  const t = tiempoTotal(fila)
  if (!t) return null
  const s = fila.semaforo
  const recoleccion =
    s && fila.corteEn
      ? Math.max(0, (new Date(fila.corteEn).getTime() - new Date(fila.creadoEn).getTime()) / 60000)
      : null
  return (
    <div className="space-y-2 rounded-md border bg-muted/40 px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-xs font-medium text-ink-muted">Tiempo total</span>
        <span className="text-lg font-bold tabular-nums text-ink">{duracion(t.segundos)}</span>
        <span className="text-xs text-ink-faint">{TEXTO_CIERRE[t.cierre]}</span>
      </div>
      {s && (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <Tramo
              titulo="Recolección"
              ayuda={`creación → ${etiquetaCorte(s.corteEn)?.toLowerCase()}`}
              minutos={s.fase === 'RECOLECCION' ? null : recoleccion}
              corriendo={s.fase === 'RECOLECCION'}
            />
            <Tramo
              titulo="Proceso del corte"
              ayuda="hora del corte → bodega la deja lista"
              minutos={s.procesoMin}
              color={s.procesoColor}
              corriendo={s.fase === 'PROCESO'}
            />
            <Tramo
              titulo="Espera del solicitante"
              ayuda="lista → recogida (le toca a quien la pidió)"
              minutos={s.esperaMin}
              color={s.esperaColor}
              corriendo={s.fase === 'POR_RECOGER'}
            />
          </div>
          {s.fase === 'RECOLECCION' && (
            <div className="text-xs text-ink-faint">Falta {minutosTexto(s.faltanMin ?? 0)} para el corte: todavía no corre el semáforo.</div>
          )}
        </>
      )}
    </div>
  )
}

/** Todos los datos del formulario y la línea de tiempo con cuánto tardó cada paso. */
export function ModalDetalleReposicion({ fila, onCerrar }: { fila: FilaSeguimiento | null; onCerrar: () => void }) {
  const { data: eventos, isLoading } = useQuery({
    queryKey: ['costeo-reposiciones', 'eventos', fila?.idReposicion],
    queryFn: () => costeoReposicionesApi.eventos(fila!.idReposicion),
    enabled: !!fila,
  })

  return (
    <Dialog open={!!fila} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90svh] max-w-3xl overflow-y-auto">
        {fila && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                <span className="font-mono">{fila.codigo}</span>
                <ChipEstado f={fila} />
                {fila.requisicion && (
                  <Badge variant="outline">RQ-{String(fila.requisicion.numero).padStart(6, '0')}</Badge>
                )}
              </DialogTitle>
              {/* DialogDescription es un <p>: el indicador de pasos (un <div>) va afuera. */}
              <DialogDescription>
                {fila.cliente ?? '—'} · registrada por {fila.creadoPorNombre ?? '—'} el {fechaHoraGT(fila.creadoEn)}
              </DialogDescription>
              <PasosMini fila={fila} />
            </DialogHeader>

            <TiempoTotal fila={fila} />

            {fila.anuladoEn && (
              <div className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                Anulada el {fechaHoraGT(fila.anuladoEn)}: {fila.motivoAnulacion}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-md border p-3 sm:grid-cols-3">
              <Dato etiqueta="Fecha" valor={fechaHoraGT(fila.fecha)} />
              <Dato etiqueta="OP" valor={fila.codigoOp} />
              {/* Siempre se muestra: "Sin área" dice que es anterior al campo y no que falte verla. */}
              <Dato etiqueta="Planta" valor={fila.area ? `${fila.area} · ${fila.areaNombre}` : 'Sin área'} />
              <Dato etiqueta="Tipo" valor={fila.tipo === 'MATERIALES' ? 'Materiales' : 'Reimpresión'} />
              <Dato etiqueta="Bodega SAC" valor={fila.bodegaSac} />
              {fila.tipo === 'REIMPRESION' && (
                <>
                  <Dato
                    etiqueta={fila.defectos.length > 1 ? 'Papel (total)' : 'Papel'}
                    valor={
                      fila.faltaConsumo
                        ? 'Pendiente: lo asigna el equipo de impresión'
                        : `${fila.yardasPapel} yd${
                            fila.tipoPapel
                              ? ` · ${fila.tipoPapel}`
                              : fila.descuentoPendiente
                                ? ' · todavía sin descontar del rollo'
                                : ' · (se resuelve al descontar)'
                          }`
                    }
                  />
                  <Dato
                    etiqueta={fila.defectos.length > 1 ? 'Tela (total)' : 'Tela'}
                    valor={fila.faltaConsumo ? null : `${fila.yardasTela} yd`}
                  />
                  <Dato etiqueta="Calandra" valor={fila.calandra} />
                </>
              )}
              {fila.solicitante && (
                <>
                  <Dato etiqueta="Solicita" valor={fila.solicitante} />
                  <Dato etiqueta="Prioridad de despacho" valor={fila.prioridadDespacho} />
                  <Dato etiqueta="Fecha de exportación" valor={fila.fechaExportacion?.split('-').reverse().join('/') ?? null} />
                </>
              )}
              {fila.corteEn && <Dato etiqueta="Corte" valor={fechaHoraGT(fila.corteEn)} />}
              {fila.requisicion?.numeroTalonario && <Dato etiqueta="Nº talonario" valor={fila.requisicion.numeroTalonario} />}
              {fila.requisicion?.recibidoPor && <Dato etiqueta="Recibido por" valor={fila.requisicion.recibidoPor} />}
              {fila.requisicion?.comentarioEntrega && <Dato etiqueta="Comentario de entrega" valor={fila.requisicion.comentarioEntrega} />}
            </div>

            {/* Cada defecto con su departamento, consumo y las prendas que cubre. */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-ink-muted">
                {fila.defectos.length > 1 ? `Defectos (${fila.defectos.length})` : 'Defecto'}
              </div>
              {fila.defectos.map((d) => {
                const prendas = fila.prendas.filter((p) => p.idReposicionDefecto === d.idReposicionDefecto)
                return (
                  <div key={d.idReposicionDefecto} className="rounded-md border p-2 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">
                        {d.orden}. {d.defecto}
                      </span>
                      <span className="text-xs text-ink-faint">
                        {d.departamento}
                        {d.responsable ? ` · ${d.responsable}` : ''}
                      </span>
                    </div>
                    {fila.tipo === 'REIMPRESION' && (
                      <div className="text-xs text-ink-muted tabular-nums">
                        {fila.faltaConsumo
                          ? 'Consumos pendientes'
                          : [
                              `${d.yardasPapel} yd papel${d.impresora ? ` (${d.impresora})` : ''}`,
                              `${d.yardasTela} yd tela${d.tela ? ` ${d.tela.codigo} ${d.tela.descripcion}` : ''}`,
                            ].join(' · ')}
                      </div>
                    )}
                    {prendas.length > 0 && (
                      <ul className="mt-1 space-y-0.5">
                        {prendas.map((p, i) => (
                          <li key={i}>
                            {p.item && <span className="font-mono text-xs">{p.item} · </span>}
                            <span className="font-mono text-xs">{p.producto}</span> · talla {p.talla} · {p.pieza} × {p.cantidad}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
              {fila.defectos.length === 0 && (
                <p className="text-sm">
                  {fila.defecto} · {fila.departamento}
                </p>
              )}
            </div>
            {fila.materiales.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-ink-muted">Materiales</div>
                <ul className="space-y-0.5 text-sm">
                  {fila.materiales.map((m, i) => (
                    <li key={i}>
                      <span className="font-mono text-xs">{m.codigo}</span> {m.descripcion} — {m.cantidad} {m.unidad.toLowerCase()}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {fila.comentario && (
              <div>
                <div className="mb-1 text-xs font-medium text-ink-muted">Comentario</div>
                <p className="text-sm whitespace-pre-wrap">{fila.comentario}</p>
              </div>
            )}

            <div>
              <div className="mb-2 text-xs font-medium text-ink-muted">Línea de tiempo</div>
              {isLoading ? (
                <p className="text-sm text-ink-faint">Cargando…</p>
              ) : !eventos || eventos.length === 0 ? (
                <p className="text-sm text-ink-faint">
                  {fila.estado === 'HISTORICA' ? 'Es anterior al flujo de validaciones: no tiene línea de tiempo.' : 'Sin eventos.'}
                </p>
              ) : (
                <ol className="relative ml-2 space-y-3 border-l border-border pl-5">
                  {eventos.map((e) => {
                    const a = ACCION[e.accion] ?? { texto: e.accion, clase: '' }
                    const mostrarTiempo = e.accion !== 'CREAR' && e.accion !== 'REIMPRIMIR' && e.accion !== 'EDITAR'
                    return (
                      <li key={e.idEvento} className="relative">
                        <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full bg-primary" />
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <Badge variant="outline" className={a.clase}>
                            {a.texto}
                          </Badge>
                          <span className="text-ink-muted">{e.paso}. {e.nombrePaso}</span>
                          <span className="font-medium text-ink">{e.usuario}</span>
                          <span className="text-xs text-ink-faint">{fechaHoraGT(e.fecha)}</span>
                          {mostrarTiempo && (
                            <span className="text-xs text-ink-faint">
                              ·{' '}
                              {e.accion === 'CORREGIR'
                                ? 'tardó en corregir'
                                : e.accion === 'DESPACHAR'
                                  ? 'esperó el solicitante'
                                  : 'tardó'}{' '}
                              {duracion(e.segundos)}
                            </span>
                          )}
                        </div>
                        {e.motivo && (
                          <div className="mt-1 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs">
                            <span className="font-medium">{e.accion === 'CORREGIR' ? 'Nota: ' : e.accion === 'DESPACHAR' ? 'Comentario: ' : 'Motivo: '}</span>
                            {e.motivo}
                          </div>
                        )}
                        {e.cambios.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-xs text-ink-muted">
                            {e.cambios.map((c, i) => (
                              <li key={i}>
                                <span className="font-medium">{c.campo}:</span> {c.antes ?? '—'} → {c.despues ?? '—'}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
