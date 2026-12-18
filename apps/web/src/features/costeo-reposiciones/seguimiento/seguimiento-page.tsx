import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { useAuth } from '@/features/auth/auth-context'
import { costeoRollosApi } from '@/features/costeo-rollos/api'
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito } from '@/lib/avisos'
import { costeoReposicionesApi } from '../api'
import { ModalAnular } from '../components/modal-anular'
import { ModalEditarDatos } from '../components/modal-editar-datos'
import { ConfigurarCortes } from '../components/configurar-cortes'
import { ModalReporteAuditoria } from '../components/modal-reporte-auditoria'
import { AvisoModoSinValidacion, InterruptorModoSinValidacion } from '../components/modo-sin-validacion'
import { PERMISO_ASIGNAR_IMPRESORA, PERMISO_PASO } from '../flujo'
import { imprimirReposicion, imprimirRequisiciones } from '../imprimir'
import type { FilaSeguimiento, Reposicion } from '../types'
import { DialogoConsumo } from './dialogo-consumo'
import { DialogoTalonario, type ItemTalonario } from './dialogo-talonario'
import { ModalDetalleReposicion } from './modal-detalle'
import { TabPorValidar } from './tab-por-validar'
import { TabReposiciones } from './tab-reposiciones'
import { TabTiempos } from './tab-tiempos'

/**
 * Seguimiento de reposiciones: lo cargado (con filtros), la cola de lo que cada
 * validador tiene que mover y las métricas de tiempo del flujo. Independiente del
 * reporte de costeo, que solo ven roles con `costeo.dashboard.ver`.
 */
export function SeguimientoReposicionesPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const marca = useMarcaEmpresa()
  const { tienePermiso, usuario } = useAuth()
  const [params, setParams] = useSearchParams()
  const [detalle, setDetalle] = useState<FilaSeguimiento | null>(null)
  // El reporte de reposiciones para auditoría (Excel), para quien tenga el permiso.
  const [reporteAbierto, setReporteAbierto] = useState(false)
  const puedeExportar = tienePermiso('costeo.reposicion.exportar')
  const [anular, setAnular] = useState<FilaSeguimiento | null>(null)
  const [editar, setEditar] = useState<FilaSeguimiento | null>(null)
  // La reposición que se está pasando de "con validaciones" a "sin validaciones".
  const [sinValidar, setSinValidar] = useState<FilaSeguimiento | null>(null)
  // La reposición cuyo consumo corrige Auditoría o Administración sin devolverla.
  const [corrigiendoConsumo, setCorrigiendoConsumo] = useState<FilaSeguimiento | null>(null)
  // La requisición cuyo talonario se está anotando o corrigiendo.
  const [talonarioDe, setTalonarioDe] = useState<ItemTalonario | null>(null)
  const [guardandoTalonario, setGuardandoTalonario] = useState(false)
  // Qué impresoras tienen rollo ahora: el papel sale en el acto al pasarla de ruta.
  const { data: panelRollos } = useQuery({
    queryKey: ['costeo-rollos', 'panel'],
    queryFn: () => costeoRollosApi.panel(),
    enabled: (!!sinValidar || !!corrigiendoConsumo) && tienePermiso('costeo.rollo.ver'),
  })

  const validaAlgo =
    Object.values(PERMISO_PASO).some(tienePermiso) ||
    tienePermiso('costeo.reposicion.imprimir_requisicion') ||
    tienePermiso('costeo.reposicion.despachar') ||
    // El equipo de impresión tiene su cola ("Por asignar consumos") en la misma pestaña.
    tienePermiso(PERMISO_ASIGNAR_IMPRESORA)
  const veMetricas = tienePermiso('costeo.reposicion.metricas')
  const tabs = ['reposiciones', ...(validaAlgo ? ['por-validar'] : []), ...(veMetricas ? ['tiempos'] : [])]
  const pedida = params.get('tab') ?? (validaAlgo && !tienePermiso('costeo.reposicion.crear') ? 'por-validar' : 'reposiciones')
  const tab = tabs.includes(pedida) ? pedida : 'reposiciones'

  async function reimprimir(f: FilaSeguimiento) {
    try {
      if (f.estado === 'HISTORICA') {
        // Las anteriores al flujo salen como siempre, sin número RQ.
        const r = await costeoReposicionesApi.obtener(f.idReposicion)
        imprimirReposicion(r, usuario?.nombreCompleto ?? '', marca)
        return
      }
      const res = await costeoReposicionesApi.imprimirRequisiciones([f.idReposicion])
      if (res.fallidas.length > 0) avisarError(res.fallidas[0].motivo)
      else imprimirRequisiciones(res.reposiciones, usuario?.nombreCompleto ?? '', marca)
      qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo imprimir')
    }
  }

  async function guardarTalonario(numeros: { idReposicion: number; numeroTalonario: string }[]) {
    const n = numeros[0]
    if (!n) return
    setGuardandoTalonario(true)
    try {
      await costeoReposicionesApi.editarTalonario(n.idReposicion, n.numeroTalonario)
      avisarExito(`Talonario ${n.numeroTalonario} anotado.`)
      setTalonarioDe(null)
      qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo anotar el talonario')
    } finally {
      setGuardandoTalonario(false)
    }
  }

  async function autorizarSinValidacion(f: FilaSeguimiento) {
    try {
      const r = await costeoReposicionesApi.autorizarDirecto([f.idReposicion])
      if (r.fallidas.length > 0) avisarError(r.fallidas[0].motivo)
      else avisarExito(`Reposición ${f.codigo} autorizada sin validaciones: ya se puede imprimir.`)
      qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
      qc.invalidateQueries({ queryKey: ['costeo-rollos'] })
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudo autorizar')
    }
  }

  // Se ofrece también dentro de la cola "Por validar": ahí es donde quien audita ve el consumo mal.
  const accionCorregirConsumo = (f: FilaSeguimiento) =>
    f.acciones.corregirConsumo ? (
      <Button size="sm" variant="outline" onClick={() => setCorrigiendoConsumo(f)}>
        Corregir consumo
      </Button>
    ) : null

  const acciones = (f: FilaSeguimiento) => (
    <>
      {accionCorregirConsumo(f)}
      {f.acciones.autorizarDirecto && (
        <Button size="sm" variant="outline" onClick={() => autorizarSinValidacion(f)}>
          Autorizar sin validación
        </Button>
      )}
      {f.acciones.pasarSinValidacion && (
        <Button size="sm" variant="outline" onClick={() => setSinValidar(f)}>
          Pasar a sin validaciones
        </Button>
      )}
      {f.acciones.corregir && (
        <Button size="sm" variant="outline" onClick={() => navigate(`/costeo/reposiciones?corregir=${f.idReposicion}`)}>
          Corregir
        </Button>
      )}
      {(f.acciones.imprimir && f.estado !== 'POR_IMPRIMIR') || (f.estado === 'HISTORICA' && !f.anuladoEn) ? (
        <Button size="sm" variant="ghost" onClick={() => reimprimir(f)}>
          {f.estado === 'HISTORICA' ? 'Imprimir' : 'Reimprimir'}
        </Button>
      ) : null}
      {f.acciones.editarTalonario && f.requisicion && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            setTalonarioDe({
              idReposicion: f.idReposicion,
              etiqueta: `RQ-${String(f.requisicion!.numero).padStart(6, '0')}`,
              valorInicial: f.requisicion!.numeroTalonario,
            })
          }
        >
          Talonario
        </Button>
      )}
      {f.acciones.editar && (
        <Button size="sm" variant="ghost" onClick={() => setEditar(f)}>
          Editar
        </Button>
      )}
      {f.acciones.anular && (
        <Button size="sm" variant="ghost" onClick={() => setAnular(f)}>
          Anular
        </Button>
      )}
    </>
  )

  return (
    <div className="mx-auto max-w-7xl p-4">
      <h1 className="mb-1 text-xl font-semibold text-ink">Seguimiento de reposiciones</h1>
      <p className="mb-4 text-sm text-ink-faint">
        Lo registrado y dónde está en el flujo: responsable del área → calidad → auditoría → administración → autorización →
        requisición → bodega la deja lista → el solicitante la recoge.
      </p>

      <AvisoModoSinValidacion className="mb-3" />
      <InterruptorModoSinValidacion />
      <ConfigurarCortes />
      {puedeExportar && (
        <div className="mb-3">
          <Button size="sm" variant="outline" onClick={() => setReporteAbierto(true)}>
            Reporte para auditoría (Excel)
          </Button>
          <ModalReporteAuditoria open={reporteAbierto} onOpenChange={setReporteAbierto} />
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="reposiciones">Reposiciones</TabsTrigger>
          {validaAlgo && <TabsTrigger value="por-validar">Por validar</TabsTrigger>}
          {veMetricas && <TabsTrigger value="tiempos">Tiempos</TabsTrigger>}
        </TabsList>
        <TabsContent value="reposiciones" className="mt-3">
          <TabReposiciones onVer={setDetalle} acciones={acciones} estadoInicial={params.get('estado') ?? undefined} />
        </TabsContent>
        {validaAlgo && (
          <TabsContent value="por-validar" className="mt-3">
            <TabPorValidar onVer={setDetalle} acciones={accionCorregirConsumo} />
          </TabsContent>
        )}
        {veMetricas && (
          <TabsContent value="tiempos" className="mt-3">
            <TabTiempos />
          </TabsContent>
        )}
      </Tabs>

      <ModalDetalleReposicion fila={detalle} onCerrar={() => setDetalle(null)} />
      <DialogoTalonario
        items={talonarioDe ? [talonarioDe] : null}
        titulo="Nº de talonario"
        descripcion="El número del talonario físico de esta requisición. Queda en el historial quién lo anotó."
        textoConfirmar="Guardar"
        pendiente={guardandoTalonario}
        onCerrar={() => setTalonarioDe(null)}
        onConfirmar={guardarTalonario}
      />
      <ModalEditarDatos fila={editar} onCerrar={() => setEditar(null)} onGuardada={() => qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })} />
      {sinValidar && (
        <DialogoConsumo filas={[sinValidar]} panelRollos={panelRollos} modo="sinValidacion" onCerrar={() => setSinValidar(null)} />
      )}
      {corrigiendoConsumo && (
        <DialogoConsumo
          filas={[corrigiendoConsumo]}
          panelRollos={panelRollos}
          modo="corregirConsumo"
          onCerrar={() => setCorrigiendoConsumo(null)}
        />
      )}
      <ModalAnular
        // El modal solo usa el id y el código.
        reposicion={anular ? ({ idReposicion: anular.idReposicion, codigoRepo: anular.codigo } as Reposicion) : null}
        open={!!anular}
        onOpenChange={(v) => !v && setAnular(null)}
        onAnulada={() => {
          qc.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
          qc.invalidateQueries({ queryKey: ['costeo-rollos'] })
        }}
      />
    </div>
  )
}
