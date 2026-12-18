import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/features/auth/auth-context'
import { costeoOrdenesApi } from '@/features/costeo-ordenes/api'
import { costeoRollosApi } from '@/features/costeo-rollos/api'
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito, avisarFaltan } from '@/lib/avisos'
import { normalizarCodigoCosteo } from '@/lib/codigos-costeo'
import { cn } from '@/lib/utils'
import { resumirMateriales } from '@/lib/materiales'
import { etiquetaItem, resumirPrendas } from '@/lib/prendas'
import { costeoReposicionesApi, PRIORIDADES_DESPACHO } from './api'
import { CamposConsumo } from './components/campos-consumo'
import {
  algunDefectoConPapel,
  camposFaltantesConsumo,
  conImpresoraElegida,
  consumoParaEnviar,
  consumoVacio,
  type ConsumoForm,
} from './components/consumo-form'
import { ModalAnular } from './components/modal-anular'
import { SeccionMateriales, type LineaMaterial } from './components/seccion-materiales'
import { ModalPiezas } from './components/modal-piezas'
import { SeccionPrendas, type LineaPrenda } from './components/seccion-prendas'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { etiquetaEstado, claseEstado } from './flujo'
import { AvisoModoSinValidacion } from './components/modo-sin-validacion'
import { imprimirReposicion, imprimirRequisiciones } from './imprimir'
import { useModoSinValidacion } from './use-modo-sin-validacion'
import type { Reposicion, ReposicionDefecto } from './types'

/**
 * El consumo que ya tiene un defecto, para corregirlo al devolverlo. Vacío si el equipo de
 * impresión todavía no lo asignó (entonces quien corrige no tiene que inventarlo).
 */
function consumoDeDefecto(d: ReposicionDefecto): ConsumoForm {
  if (!d.insumoTela) return consumoVacio()
  return {
    idImpresora: d.impresora ? String(d.impresora.idImpresora) : '',
    impresoraTocada: !!d.impresora,
    idInsumoTela: String(d.insumoTela.idInsumo),
    yardasPapel: String(Number(d.yardasPapel)),
    yardasTela: String(Number(d.yardasTela)),
    telaTocada: true,
  }
}

/** ¿Escribió o eligió algo del consumo? Un defecto sin nada se deja a impresión. */
const consumoConAlgo = (c: ConsumoForm) =>
  !!c.idImpresora || !!c.idInsumoTela || c.yardasPapel.trim() !== '' || c.yardasTela.trim() !== ''

const HORA_LOCAL = () => {
  const ahora = new Date()
  ahora.setMinutes(ahora.getMinutes() - ahora.getTimezoneOffset())
  return ahora.toISOString().slice(0, 16)
}

const SIN_VALOR = '__ninguno__'

/**
 * Un defecto de la reposición con su departamento y sus prendas. Una reposición puede tener
 * varios. La tela, la impresora y las yardas de cada uno las carga el equipo de impresión,
 * salvo en la ruta "sin validaciones", donde se capturan acá mismo (`consumo`).
 */
interface DefectoForm {
  /** Identidad estable de la tarjeta (no el índice: quitar una no debe mover las demás). */
  clave: number
  idDefecto: string
  idDepartamento: string
  prendas: LineaPrenda[]
  /** Solo se usa en la ruta "sin validaciones" de una reimpresión. */
  consumo: ConsumoForm
}

let secuenciaDefecto = 0
const defectoVacio = (): DefectoForm => ({
  clave: ++secuenciaDefecto,
  idDefecto: '',
  idDepartamento: '',
  prendas: [],
  consumo: consumoVacio(),
})

function campoVacio() {
  return {
    fecha: HORA_LOCAL(),
    // Planta de origen (DT1 / DT2). Sin valor por defecto a propósito: uno precargado se
    // dejaría pasar sin mirar y llenaría la estadística de datos equivocados. También queda
    // vacía tras "Registrar y capturar otra": una reposición, una elección.
    idArea: '',
    bodegaSac: '',
    idCalandra: '',
    comentario: '',
    // Solo para las plantas con hoja de solicitudes (DT1).
    fechaExportacion: '',
    prioridadDespacho: '',
    solicitante: '',
  }
}

/** Marca de un control para el "falta completar": `d3:idDefecto`, `solicitante`, `materiales`. */
const marca = (clave: number, campo: string) => `d${clave}:${campo}`

/** Los controles del consumo de un defecto, para marcarlos en rojo. */
const CAMPOS_CONSUMO = ['impresora', 'tela', 'papel', 'yardasTela'] as const

export function ReposicionesPage() {
  const marcaEmpresa = useMarcaEmpresa()
  const queryClient = useQueryClient()
  const { usuario, idEmpresa, tienePermiso } = useAuth()
  const puedeAnular = tienePermiso('costeo.reposicion.anular')
  const puedeCrear = tienePermiso('costeo.reposicion.crear')
  const puedeImprimirReq = tienePermiso('costeo.reposicion.imprimir_requisicion')
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // Modo corrección: ?corregir=<id> carga una reposición devuelta en el mismo
  // formulario para corregirla y reenviarla al paso 2.
  const idCorregir = Number(params.get('corregir')) || null
  const [enCorreccion, setEnCorreccion] = useState<Reposicion | null>(null)
  const [motivoDevolucion, setMotivoDevolucion] = useState<{ usuario: string; motivo: string | null; paso: number } | null>(null)
  const [nota, setNota] = useState('')
  const puedeAdministrarPiezas = tienePermiso('costeo.pieza.administrar')
  const [modalPiezas, setModalPiezas] = useState(false)

  const [codigoOp, setCodigoOp] = useState('')
  const [opBuscada, setOpBuscada] = useState<string | null>(null)
  const [buscandoOp, setBuscandoOp] = useState(false)
  const [errorOp, setErrorOp] = useState<string | null>(null)
  const [ordenInfo, setOrdenInfo] = useState<{ idOrdenProduccion: number; cliente: string | null; estilos: string[] } | null>(null)

  const [campos, setCampos] = useState(campoVacio())
  // Los defectos (mínimo uno). Cada uno con su departamento y sus prendas.
  const [defectosForm, setDefectosForm] = useState<DefectoForm[]>(() => [defectoVacio()])
  // Lo que lleva la reposición: papel y tela (reimpresión), materiales, o las dos cosas. Son
  // independientes: activar una NO borra lo cargado en la otra, en el orden que se llene.
  const [llevaReimpresion, setLlevaReimpresion] = useState(true)
  const [llevaMateriales, setLlevaMateriales] = useState(false)
  // Solo materiales (sin papel ni tela): es el tipo MATERIALES del servidor.
  const esMateriales = !llevaReimpresion
  const [materiales, setMateriales] = useState<LineaMaterial[]>([])
  const [guardando, setGuardando] = useState(false)
  // La ruta de ESTA reposición, para quien puede elegir. Sin valor por defecto a propósito: uno
  // precargado se dejaría pasar sin mirar. Se conserva tras "Registrar y capturar otra".
  const [ruta, setRuta] = useState<'' | 'con' | 'sin'>('')
  // Que campos faltan AHORA MISMO (recalculado en cada submit fallido). Se
  // usa para marcar los controles en rojo (`aria-invalid`) y llevar el foco
  // al primero — el toast dice QUE falta, esto dice DONDE. Se vacia en
  // cuanto el campo se toca, no cuando queda valido: mas simple y, en la
  // practica, pasa casi siempre al mismo tiempo.
  const [camposInvalidos, setCamposInvalidos] = useState<Set<string>>(new Set())
  const [reposicionAnular, setReposicionAnular] = useState<Reposicion | null>(null)

  const invalido = (id: string) => camposInvalidos.has(id)

  function limpiarInvalido(campo: string) {
    setCamposInvalidos((prev) => {
      if (!prev.has(campo)) return prev
      const next = new Set(prev)
      next.delete(campo)
      return next
    })
  }

  const { data: departamentos } = useQuery({ queryKey: ['costeo-reposiciones', 'departamentos'], queryFn: () => costeoReposicionesApi.departamentos() })
  // Las plantas de la EMPRESA activa (vacío en una empresa sin áreas: el campo ni se muestra).
  // La clave lleva el id de empresa para no mostrar las de otra al cambiar de empresa.
  const { data: areas } = useQuery({
    queryKey: ['costeo-reposiciones', 'areas', idEmpresa],
    queryFn: () => costeoReposicionesApi.areas(),
  })
  const { data: defectos } = useQuery({ queryKey: ['costeo-reposiciones', 'defectos'], queryFn: () => costeoReposicionesApi.defectos() })
  const { data: piezas } = useQuery({ queryKey: ['costeo-reposiciones', 'piezas'], queryFn: () => costeoReposicionesApi.piezas() })
  const { data: calandras } = useQuery({ queryKey: ['costeo-reposiciones', 'calandras'], queryFn: () => costeoReposicionesApi.calandras() })
  const { data: todosLosInsumos } = useQuery({ queryKey: ['costeo-reposiciones', 'insumos'], queryFn: () => costeoReposicionesApi.insumos() })

  const { data: siguienteNumero } = useQuery({
    queryKey: ['costeo-reposiciones', 'siguiente-numero', opBuscada],
    queryFn: () => costeoReposicionesApi.siguienteNumero(opBuscada!),
    enabled: !!opBuscada,
  })
  const { data: reposiciones, refetch: refetchReposiciones } = useQuery({
    queryKey: ['costeo-reposiciones', 'listar', ordenInfo?.idOrdenProduccion],
    queryFn: () => costeoReposicionesApi.listar(ordenInfo!.idOrdenProduccion),
    enabled: !!ordenInfo,
  })
  // Cuántas de las mías están devueltas esperando corrección (aviso arriba).
  const { data: misDevueltas } = useQuery({
    queryKey: ['costeo-reposiciones', 'seguimiento', 'mis-devueltas'],
    queryFn: () => costeoReposicionesApi.seguimiento({ estado: 'devueltas', soloMias: true, porPagina: 1 }),
    enabled: puedeCrear,
    refetchInterval: 120_000,
  })

  // Modo corrección: carga la reposición en el formulario.
  useEffect(() => {
    if (!idCorregir) {
      setEnCorreccion(null)
      setMotivoDevolucion(null)
      return
    }
    let vivo = true
    ;(async () => {
      try {
        const [r, eventos] = await Promise.all([
          costeoReposicionesApi.obtener(idCorregir),
          costeoReposicionesApi.eventos(idCorregir),
        ])
        if (!vivo) return
        const orden = await costeoOrdenesApi.buscarPorCodigo(r.ordenProduccion.codigo)
        if (!vivo) return
        setOrdenInfo({ idOrdenProduccion: orden.idOrdenProduccion, cliente: orden.cliente?.nombre ?? null, estilos: orden.estilos })
        setOpBuscada(orden.codigo)
        setCodigoOp(orden.codigo)
        setErrorOp(null)
        const local = new Date(r.fecha)
        local.setMinutes(local.getMinutes() - local.getTimezoneOffset())
        setCampos({
          fecha: local.toISOString().slice(0, 16),
          idArea: r.area ? String(r.area.idArea) : '',
          bodegaSac: r.bodegaSac ?? '',
          idCalandra: r.calandra ? String(r.calandra.idCalandra) : '',
          comentario: r.comentario ?? '',
          fechaExportacion: r.fechaExportacion?.slice(0, 10) ?? '',
          prioridadDespacho: r.prioridadDespacho ?? '',
          solicitante: r.solicitante ?? '',
        })
        setLlevaReimpresion(r.tipo !== 'MATERIALES')
        setLlevaMateriales(r.reposicionInsumos.length > 0)
        setMateriales(
          r.reposicionInsumos.map((m) => ({
            idInsumo: m.insumo.idInsumo,
            codigo: m.insumo.codigo,
            descripcion: m.insumo.descripcion,
            unidad: m.insumo.unidad.nombre,
            cantidad: String(Number(m.cantidad)),
          })),
        )
        // Un DefectoForm por defecto de la reposición, con SUS prendas (las históricas sin
        // ítem no se pueden corregir por acá y no se cargan: el servidor las rehace de cero).
        const lista = r.defectos.length > 0 ? r.defectos : []
        setDefectosForm(
          lista.length > 0
            ? lista.map((d) => ({
                clave: ++secuenciaDefecto,
                idDefecto: String(d.defecto.idDefecto),
                idDepartamento: String(d.departamento.idDepartamento),
                consumo: consumoDeDefecto(d),
                prendas: r.prendas
                  .filter((p) => p.idReposicionDefecto === d.idReposicionDefecto && p.lineaProduccion)
                  .map((p) => ({
                    idLineaProduccion: p.lineaProduccion!.idLineaProduccion,
                    codigoLine: p.lineaProduccion!.codigoLine,
                    codigo: p.producto.codigo,
                    idTalla: p.talla.idTalla,
                    talla: p.talla.nombre,
                    idPieza: p.pieza.idPieza,
                    pieza: p.pieza.nombre,
                    cantidad: p.cantidad,
                  })),
              }))
            : [defectoVacio()],
        )
        const dev = [...eventos].reverse().find((e) => e.accion === 'DEVOLVER')
        setMotivoDevolucion(r.estado === 'DEVUELTA' && dev ? { usuario: dev.usuario, motivo: dev.motivo, paso: dev.paso } : null)
        setNota('')
        setEnCorreccion(r)
      } catch (err) {
        avisarError(err instanceof ApiError ? err.message : 'No se pudo cargar la reposición a corregir')
        setParams({}, { replace: true })
      }
    })()
    return () => {
      vivo = false
    }
  }, [idCorregir, setParams])

  function salirDeCorreccion() {
    setParams({}, { replace: true })
    limpiarFormulario()
    setOpBuscada(null)
    setOrdenInfo(null)
    setCodigoOp('')
  }

  // Modo transitorio de la empresa: TODO se autoriza al registrar. Si no, quien tiene
  // `sin_validacion` elige la ruta en cada reposición (no hay regla fija: decide quien captura).
  const modoTransitorio = useModoSinValidacion()
  const puedeElegirRuta = tienePermiso('costeo.reposicion.sin_validacion') && !modoTransitorio && !enCorreccion
  const rutaSin = !enCorreccion && (modoTransitorio || (puedeElegirRuta && ruta === 'sin'))
  // Sin validaciones y con papel: los consumos se capturan acá y el papel sale del rollo al registrar.
  const conConsumo = rutaSin && !esMateriales
  // Al CORREGIR una devuelta también se ve el consumo (impresora, tela, yardas): si la devolvieron
  // por un consumo mal puesto, quien la corrige tiene que poder cambiarlo. A diferencia de "sin
  // validaciones" es opcional: un defecto sin consumo lo sigue asignando impresión, y el papel sale
  // del rollo al autorizar (paso 6), no al reenviar.
  const corrigeConsumo = !!enCorreccion && !esMateriales
  const mostrarConsumo = conConsumo || corrigeConsumo
  const { data: panelRollos, isError: sinPanelRollos } = useQuery({
    queryKey: ['costeo-rollos', 'panel'],
    queryFn: () => costeoRollosApi.panel(),
    enabled: mostrarConsumo,
    refetchInterval: 60_000,
  })
  const { data: telas } = useQuery({
    queryKey: ['costeo-reposiciones', 'telas'],
    queryFn: () => costeoReposicionesApi.telas(),
    enabled: mostrarConsumo,
  })

  async function buscarOp() {
    if (!codigoOp.trim()) return
    setBuscandoOp(true)
    setErrorOp(null)
    setOrdenInfo(null)
    setOpBuscada(null)
    try {
      const orden = await costeoOrdenesApi.buscarPorCodigo(normalizarCodigoCosteo(codigoOp, 'OP'))
      setOrdenInfo({
        idOrdenProduccion: orden.idOrdenProduccion,
        cliente: orden.cliente?.nombre ?? null,
        estilos: orden.estilos,
      })
      setOpBuscada(orden.codigo)
      limpiarFormulario()
    } catch (err) {
      setErrorOp(err instanceof ApiError ? err.message : 'Error al buscar la OP')
    } finally {
      setBuscandoOp(false)
    }
  }

  function limpiarFormulario() {
    setCampos(campoVacio())
    setMateriales([])
    setDefectosForm([defectoVacio()])
    setCamposInvalidos(new Set())
  }

  function set<K extends keyof ReturnType<typeof campoVacio>>(campo: K, valor: string) {
    setCampos((prev) => ({ ...prev, [campo]: valor }))
    limpiarInvalido(campo)
  }

  function actualizarDefecto(clave: number, parche: Partial<DefectoForm>) {
    setDefectosForm((prev) => prev.map((d) => (d.clave === clave ? { ...d, ...parche } : d)))
  }

  function cambiarConsumo(clave: number, parche: Partial<ConsumoForm>) {
    setDefectosForm((prev) => prev.map((d) => (d.clave === clave ? { ...d, consumo: { ...d.consumo, ...parche } } : d)))
    for (const c of CAMPOS_CONSUMO) limpiarInvalido(marca(clave, `consumo-${c}`))
  }

  function elegirImpresoraDefecto(clave: number, idImpresora: string) {
    setDefectosForm((prev) => {
      const i = prev.findIndex((d) => d.clave === clave)
      const forms = conImpresoraElegida(prev.map((d) => d.consumo), i, idImpresora)
      return prev.map((d, j) => ({ ...d, consumo: forms[j] }))
    })
    for (const c of CAMPOS_CONSUMO) limpiarInvalido(marca(clave, `consumo-${c}`))
  }

  function agregarDefecto() {
    setDefectosForm((prev) => [...prev, defectoVacio()])
  }

  function quitarDefecto(clave: number) {
    setDefectosForm((prev) => (prev.length <= 1 ? prev : prev.filter((d) => d.clave !== clave)))
  }

  function cambiarMateriales(lineas: typeof materiales) {
    setMateriales(lineas)
    if (lineas.length > 0) limpiarInvalido('materiales')
  }

  // Las plantas con hoja de solicitudes piden tres datos más (no aplica a materiales).
  const areaElegida = areas?.find((a) => String(a.idArea) === campos.idArea)
  const pideSolicitud = !esMateriales && !!areaElegida?.hojaSolicitudes
  const tieneItems = siguienteNumero?.tieneItems ?? true

  /**
   * Las mismas reglas que verifica el servidor, para no gastar un viaje. El
   * servidor las revalida igual: ocultar un control no es una validacion.
   * Cada item lleva la seccion donde esta el campo (para el toast) y a que
   * control corresponde (para marcarlo en rojo y enfocarlo).
   */
  function loQueFalta(): { campo: string; seccion: string; etiqueta: string }[] {
    const faltan: { campo: string; seccion: string; etiqueta: string }[] = []
    // Obligatoria solo si la empresa tiene áreas. Si todavía no cargaron (`areas` undefined) no se
    // exige acá: el servidor la pide igual, con un mensaje que dice cuáles son.
    if (areas && areas.length > 0 && !campos.idArea)
      faltan.push({ campo: 'idArea', seccion: 'Datos de la reposición', etiqueta: `Planta de origen (${areas.map((a) => a.codigo).join(' o ')})` })
    if (puedeElegirRuta && !ruta)
      faltan.push({ campo: 'ruta', seccion: 'Datos de la reposición', etiqueta: 'Elegir si va con o sin validaciones' })
    if (pideSolicitud) {
      const seccion = 'Datos de la reposición'
      if (!campos.prioridadDespacho) faltan.push({ campo: 'prioridadDespacho', seccion, etiqueta: 'Prioridad de despacho' })
      if (!campos.solicitante.trim()) faltan.push({ campo: 'solicitante', seccion, etiqueta: 'Quién solicita' })
    }
    defectosForm.forEach((d, i) => {
      const seccion = `Defecto ${i + 1}`
      if (!d.idDepartamento)
        faltan.push({ campo: marca(d.clave, 'idDepartamento'), seccion, etiqueta: 'Departamento' })
      if (!d.idDefecto) faltan.push({ campo: marca(d.clave, 'idDefecto'), seccion, etiqueta: 'Defecto' })
      // Solo se exige si la orden tiene ítems (las migradas del legacy no los tienen) y no es
      // MATERIALES: reponer una etiqueta no implica reemplazar la prenda. El servidor revalida.
      if (!esMateriales && tieneItems && siguienteNumero && d.prendas.length === 0)
        faltan.push({ campo: marca(d.clave, 'prendas'), seccion, etiqueta: 'Agregar al menos una prenda' })
      if (conConsumo) {
        // Lo mismo que exige el servidor, para no gastar un viaje (y para no dejar a medias).
        const c = d.consumo
        const marcaDe = (campo: (typeof CAMPOS_CONSUMO)[number]) => marca(d.clave, `consumo-${campo}`)
        const faltaDe = camposFaltantesConsumo(c)
        if (faltaDe.includes('la tela')) faltan.push({ campo: marcaDe('tela'), seccion, etiqueta: 'Tela' })
        if (faltaDe.includes('las yardas de papel')) faltan.push({ campo: marcaDe('papel'), seccion, etiqueta: 'Yardas de papel' })
        if (faltaDe.includes('las yardas de tela')) faltan.push({ campo: marcaDe('yardasTela'), seccion, etiqueta: 'Yardas de tela' })
        if (faltaDe.includes('la impresora')) faltan.push({ campo: marcaDe('impresora'), seccion, etiqueta: 'Impresora' })
      } else if (corrigeConsumo && consumoConAlgo(d.consumo)) {
        // Al corregir es opcional, pero lo que se empieza a llenar se completa: el servidor
        // exige el consumo de un defecto entero o nada.
        const marcaDe = (campo: (typeof CAMPOS_CONSUMO)[number]) => marca(d.clave, `consumo-${campo}`)
        const faltaDe = camposFaltantesConsumo(d.consumo)
        if (faltaDe.includes('la tela')) faltan.push({ campo: marcaDe('tela'), seccion, etiqueta: 'Tela' })
        if (faltaDe.includes('las yardas de papel')) faltan.push({ campo: marcaDe('papel'), seccion, etiqueta: 'Yardas de papel' })
        if (faltaDe.includes('las yardas de tela')) faltan.push({ campo: marcaDe('yardasTela'), seccion, etiqueta: 'Yardas de tela' })
        if (faltaDe.includes('la impresora')) faltan.push({ campo: marcaDe('impresora'), seccion, etiqueta: 'Impresora' })
      }
    })
    if (
      corrigeConsumo &&
      faltan.every((f) => !f.campo.includes(':consumo-')) &&
      defectosForm.every((d) => consumoConAlgo(d.consumo)) &&
      !algunDefectoConPapel(defectosForm.map((d) => d.consumo))
    )
      faltan.push({ campo: marca(defectosForm[0].clave, 'consumo-papel'), seccion: 'Consumos', etiqueta: 'Al menos un defecto tiene que haber gastado papel' })
    if (conConsumo && faltan.every((f) => !f.campo.includes(':consumo-')) && !algunDefectoConPapel(defectosForm.map((d) => d.consumo)))
      faltan.push({ campo: marca(defectosForm[0].clave, 'consumo-papel'), seccion: 'Consumos', etiqueta: 'Al menos un defecto tiene que haber gastado papel' })
    if (!llevaReimpresion && !llevaMateriales)
      faltan.push({ campo: 'tipoLleva', seccion: 'Qué lleva la reposición', etiqueta: 'Marcar papel y tela, materiales, o ambos' })
    if (llevaMateriales && materiales.length === 0)
      faltan.push({ campo: 'materiales', seccion: 'Materiales', etiqueta: 'Agregar al menos un material' })
    return faltan
  }

  async function registrar(otraParaMismaOp: boolean) {
    if (!opBuscada) return
    const faltan = loQueFalta()
    if (faltan.length > 0) {
      setCamposInvalidos(new Set(faltan.map((f) => f.campo)))
      avisarFaltan(faltan.map(({ seccion, etiqueta }) => ({ seccion, etiqueta })))
      // El toast dice QUE falta; esto lleva al operario directo a DONDE esta.
      // Sin esto, con el formulario largo, el primer campo faltante puede
      // estar fuera de la pantalla y hay que ir a buscarlo a ciegas.
      const primero = document.querySelector<HTMLElement>(`[data-campo="${faltan[0].campo}"]`)
      primero?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      primero?.focus()
      return
    }
    setCamposInvalidos(new Set())
    setGuardando(true)
    try {
      // Los campos del otro tipo no se mandan vacíos sino que no se mandan. Impresora,
      // tela y yardas NO viajan acá: las asigna el equipo de impresión después.
      const cuerpo = {
        fecha: new Date(campos.fecha).toISOString(),
        tipo: esMateriales ? ('MATERIALES' as const) : ('REIMPRESION' as const),
        bodegaSac: campos.bodegaSac || undefined,
        idArea: campos.idArea ? Number(campos.idArea) : undefined,
        comentario: campos.comentario || undefined,
        defectos: defectosForm.map((d) => ({
          idDefecto: Number(d.idDefecto),
          idDepartamento: Number(d.idDepartamento),
          ...(conConsumo || (corrigeConsumo && consumoConAlgo(d.consumo)) ? consumoParaEnviar(d.consumo) : {}),
          ...(d.prendas.length > 0
            ? {
                prendas: d.prendas.map((p) => ({
                  idLineaProduccion: p.idLineaProduccion,
                  idTalla: p.idTalla,
                  idPieza: p.idPieza,
                  cantidad: p.cantidad,
                })),
              }
            : {}),
        })),
        // Los materiales y la calandra se mandan según lo que lleve: las dos cosas conviven.
        ...(llevaMateriales
          ? {
              materiales: materiales.map((m) => ({
                idInsumo: m.idInsumo,
                cantidad: Number(m.cantidad),
              })),
            }
          : {}),
        ...(llevaReimpresion
          ? { idCalandra: campos.idCalandra ? Number(campos.idCalandra) : undefined }
          : {}),
        ...(pideSolicitud
          ? {
              fechaExportacion: campos.fechaExportacion || undefined,
              prioridadDespacho: campos.prioridadDespacho,
              solicitante: campos.solicitante.trim(),
            }
          : {}),
      }
      if (enCorreccion) {
        const r = await costeoReposicionesApi.corregir(enCorreccion.idReposicion, { ...cuerpo, nota: nota.trim() || undefined })
        avisarExito(`Reposición ${r.codigoRepo} corregida y reenviada: vuelve a la validación del responsable del área.`)
        queryClient.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
        salirDeCorreccion()
        navigate('/costeo/reposiciones/seguimiento')
        return
      }
      const resultado = await costeoReposicionesApi.crear({
        ...cuerpo,
        codigoOp: opBuscada,
        // Siempre explícito cuando la ruta es de esta persona o del modo transitorio: sin el campo
        // el servidor aplicaría lo de la versión anterior.
        ...(puedeElegirRuta || modoTransitorio ? { sinValidacion: rutaSin } : {}),
      })
      if (resultado.estado === 'HISTORICA' && conConsumo) {
        // Sin validaciones con consumos: el papel ya salió del rollo y se copió a Sheets.
        avisarExito(`Reposición ${resultado.codigoRepo} registrada: el papel ya se descontó del rollo y se copió a Sheets.`, {
          etiqueta: 'Imprimir',
          onClick: () => imprimirReposicion(resultado, usuario?.nombreCompleto ?? '', marcaEmpresa),
        })
      } else if (resultado.estado === 'HISTORICA' && resultado.tipo === 'MATERIALES') {
        // Modo sin validaciones: quedó autorizada y se imprime como siempre.
        avisarExito(`Reposición ${resultado.codigoRepo} registrada correctamente.`, {
          etiqueta: 'Imprimir',
          onClick: () => imprimirReposicion(resultado, usuario?.nombreCompleto ?? '', marcaEmpresa),
        })
      } else if (resultado.estado === 'HISTORICA') {
        // Autorizada, pero sin impresora, tela ni yardas todavía no hay qué imprimir.
        avisarExito(
          `Reposición ${resultado.codigoRepo} registrada. Se podrá imprimir cuando impresión le cargue los consumos.`,
          { etiqueta: 'Ver seguimiento', onClick: () => navigate('/costeo/reposiciones/seguimiento') },
        )
      } else {
        // Con el flujo activo no se imprime al registrar: la requisición sale
        // después de la autorización (paso 6).
        avisarExito(`Reposición ${resultado.codigoRepo} registrada. Queda esperando la validación del responsable del área.`, {
          etiqueta: 'Ver seguimiento',
          onClick: () => navigate('/costeo/reposiciones/seguimiento'),
        })
      }
      queryClient.invalidateQueries({ queryKey: ['costeo-reposiciones', 'seguimiento'] })
      limpiarFormulario()
      queryClient.invalidateQueries({ queryKey: ['costeo-reposiciones', 'siguiente-numero'] })
      queryClient.invalidateQueries({ queryKey: ['costeo-rollos'] })
      refetchReposiciones()
      if (!otraParaMismaOp) {
        setOpBuscada(null)
        setOrdenInfo(null)
        setCodigoOp('')
      }
    } catch (err) {
      if (err instanceof ApiError && err.motivo === 'SIN_ROLLO_MONTADO') {
        // No se registró nada: el formulario conserva lo escrito. Se marcan las impresoras
        // elegidas (la lista de rollos se refresca, el mensaje nombra cuál falló).
        queryClient.invalidateQueries({ queryKey: ['costeo-rollos'] })
        const sinRollo = (id: string) =>
          !!id && !panelRollos?.find((p) => String(p.impresora.idImpresora) === id)?.montaje
        const afectados = defectosForm.filter((d) => sinRollo(d.consumo.idImpresora))
        setCamposInvalidos(
          new Set((afectados.length > 0 ? afectados : defectosForm).map((d) => marca(d.clave, 'consumo-impresora'))),
        )
      }
      avisarError(err instanceof ApiError ? err.message : 'Error al registrar la reposición')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl p-4">
      <AvisoModoSinValidacion className="mb-3" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-ink">{enCorreccion ? 'Corregir reposición' : 'Reposiciones'}</h1>
        <Button asChild variant="outline" size="sm">
          <Link to="/costeo/reposiciones/seguimiento">Ver seguimiento</Link>
        </Button>
      </div>

      {!enCorreccion && (misDevueltas?.total ?? 0) > 0 && (
        <Alert className="mb-4 border-amber-500/40 bg-amber-500/10">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Tenés <b>{misDevueltas!.total}</b> reposición(es) devuelta(s) esperando tu corrección.
            </span>
            <Button asChild size="sm" variant="outline">
              <Link to="/costeo/reposiciones/seguimiento?tab=reposiciones&estado=devueltas">Ver devueltas</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {enCorreccion && (
        <Alert className="mb-4 border-amber-500/40 bg-amber-500/10">
          <AlertDescription className="space-y-1">
            <div>
              Corrigiendo <b className="font-mono">{enCorreccion.ordenProduccion.codigo}-{enCorreccion.codigoRepo}</b>. Al
              reenviarla vuelve a empezar desde la validación del responsable del área.
            </div>
            {motivoDevolucion && (
              <div className="text-sm">
                <b>La devolvió {motivoDevolucion.usuario}</b> (paso {motivoDevolucion.paso}): {motivoDevolucion.motivo}
              </div>
            )}
            <Button size="sm" variant="ghost" className="px-0" onClick={salirDeCorreccion}>
              Cancelar la corrección
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* `min-w-0`: un item de grid/flex no baja de su ancho de contenido sin esto,
          asi que la tabla de reposiciones estiraba la columna entera y la
          pagina desbordaba en telefono en vez de scrollear dentro de su
          `overflow-x-auto`. Mismo defecto ya visto en ImportPreviewDialog. */}
      <div className="min-w-0 space-y-4">
      <Card>
        <CardHeader seccion>
          <CardTitle className="text-base">1. Orden de Producción</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input
              placeholder="Ej: 159 (o 26OP000159 completo)"
              value={codigoOp}
              onChange={(e) => setCodigoOp(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && buscarOp()}
              className="max-w-xs font-mono"
              autoFocus
              // En corrección la OP no se cambia: cambiar de orden es anular y crear otra.
              disabled={!!enCorreccion}
            />
            <Button variant="outline" disabled={buscandoOp || !!enCorreccion} onClick={buscarOp}>
              {buscandoOp ? 'Buscando…' : 'Buscar'}
            </Button>
          </div>
          {errorOp && (
            <Alert variant="destructive">
              <AlertDescription>{errorOp}</AlertDescription>
            </Alert>
          )}
          {ordenInfo && (
            <div className="grid grid-cols-2 gap-3 rounded-md bg-black/[0.03] p-3 text-sm dark:bg-white/[0.04]">
              <div>
                <div className="text-ink-faint">Cliente</div>
                <div className="font-medium text-ink">{ordenInfo.cliente ?? '—'}</div>
              </div>
              <div>
                <div className="text-ink-faint">Estilo</div>
                <div className="font-medium text-ink">{ordenInfo.estilos.length > 0 ? ordenInfo.estilos.join(' · ') : '—'}</div>
              </div>
              {siguienteNumero && !enCorreccion && (
                <div className="col-span-2 text-xs text-ink-faint">
                  Siguiente número sugerido: <span className="font-mono font-medium text-ink">R{String(siguienteNumero.siguienteNumero).padStart(2, '0')}</span>
                  {' · '}
                  {siguienteNumero.itemsDisponibles.length} ítem(s) en la orden
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {opBuscada && (
        <Card>
          <CardHeader seccion>
            <CardTitle className="text-base">2. Datos de la reposición</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Planta de la que sale la reposición. Una por reposición, obligatoria. Son botones
                grandes y no un desplegable: se elige en cada una (~90 al día) y en planta se
                usa con el dedo. NO es el departamento (el proceso donde se originó el defecto). */}
            {/* La ruta de ESTA reposición, para quien puede elegirla: no hay regla fija, decide quien
                captura. Sin valor por defecto (uno precargado se deja pasar sin mirar) y se conserva
                tras "Registrar y capturar otra". */}
            {puedeElegirRuta && (
              <div>
                <Label className="mb-1 block text-xs">Ruta de la reposición</Label>
                <div
                  role="group"
                  aria-label="Ruta de la reposición"
                  data-campo="ruta"
                  tabIndex={-1}
                  className={cn(
                    'grid grid-cols-2 gap-2 rounded-md outline-none',
                    invalido('ruta') && 'ring-2 ring-destructive ring-offset-2 ring-offset-background',
                  )}
                >
                  {(
                    [
                      ['con', 'Con validaciones', 'Pasa por el responsable, calidad, auditoría, administración y autorización. El papel sale al autorizar.'],
                      ['sin', 'Sin validaciones', 'Se autoriza al registrar: capturás los consumos acá y el papel sale del rollo en el acto.'],
                    ] as const
                  ).map(([valor, titulo, ayuda]) => {
                    const elegida = ruta === valor
                    return (
                      <Button
                        key={valor}
                        type="button"
                        variant={elegida ? 'default' : 'outline'}
                        aria-pressed={elegida}
                        disabled={guardando}
                        onClick={() => {
                          setRuta(valor)
                          limpiarInvalido('ruta')
                          setCamposInvalidos(new Set())
                        }}
                        className="h-auto flex-col gap-0.5 py-3 whitespace-normal"
                      >
                        <span className="text-base font-semibold">{titulo}</span>
                        <span className="text-xs font-normal opacity-80">{ayuda}</span>
                      </Button>
                    )
                  })}
                </div>
              </div>
            )}

            {areas && areas.length > 0 && (
              <div>
                <Label className="mb-1 block text-xs">Planta de origen</Label>
                <div
                  role="group"
                  aria-label="Planta de origen"
                  data-campo="idArea"
                  tabIndex={-1}
                  className={cn(
                    'grid gap-2 rounded-md outline-none',
                    invalido('idArea') && 'ring-2 ring-destructive ring-offset-2 ring-offset-background',
                  )}
                  style={{ gridTemplateColumns: `repeat(${areas.length}, minmax(0, 1fr))` }}
                >
                  {areas.map((a) => {
                    const elegida = campos.idArea === String(a.idArea)
                    return (
                      <Button
                        key={a.idArea}
                        type="button"
                        variant={elegida ? 'default' : 'outline'}
                        aria-pressed={elegida}
                        disabled={guardando}
                        onClick={() => set('idArea', String(a.idArea))}
                        className="h-auto flex-col gap-0.5 py-3"
                      >
                        <span className="text-base font-semibold">{a.codigo}</span>
                        <span className="text-xs font-normal opacity-80">{a.nombre}</span>
                      </Button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="mb-1 block text-xs">Fecha y hora</Label>
                <Input type="datetime-local" value={campos.fecha} onChange={(e) => set('fecha', e.target.value)} />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Bodega SAC</Label>
                <Input value={campos.bodegaSac} onChange={(e) => set('bodegaSac', e.target.value)} />
              </div>
            </div>

            {/* Lo que lleva la reposición. Las dos casillas son independientes: marcar una no
                borra lo cargado en la otra, en el orden que se llene. */}
            <div
              data-campo="tipoLleva"
              tabIndex={-1}
              className={
                invalido('tipoLleva')
                  ? 'space-y-2 rounded-md ring-2 ring-destructive/60 ring-offset-2 ring-offset-background'
                  : 'space-y-2'
              }
            >
              <label className="flex items-start gap-2 rounded-md border border-border p-3">
                <Checkbox
                  className="mt-0.5"
                  checked={llevaReimpresion}
                  onCheckedChange={(v) => {
                    setLlevaReimpresion(v === true)
                    setCamposInvalidos(new Set())
                  }}
                />
                <span className="text-sm">
                  <span className="font-medium text-ink">Papel y tela (reimpresión)</span>
                  <span className="mt-0.5 block text-xs text-ink-faint">
                    La reposición gasta papel y/o tela. El papel se descuenta del rollo montado.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-md border border-border p-3">
                <Checkbox
                  className="mt-0.5"
                  checked={llevaMateriales}
                  onCheckedChange={(v) => {
                    setLlevaMateriales(v === true)
                    setCamposInvalidos(new Set())
                  }}
                />
                <span className="text-sm">
                  <span className="font-medium text-ink">Materiales</span>
                  <span className="mt-0.5 block text-xs text-ink-faint">
                    Requisición de insumos de bodega (hilo, etiquetas…). Puede ir sola o junto con
                    papel y tela; no se descuenta de ningún rollo.
                  </span>
                </span>
              </label>
            </div>

            {!esMateriales && !mostrarConsumo && (
              <p className="text-ink-faint rounded-md bg-black/[0.03] px-3 py-2 text-xs dark:bg-white/[0.04]">
                La impresora, la tela y las yardas no se cargan acá: las asigna el equipo de
                impresión (Diseño) para cada defecto en cuanto recibe el aviso. El papel sale del
                rollo cuando la reposición está autorizada y tiene sus consumos.
              </p>
            )}
            {corrigeConsumo && (
              <p className="rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-ink">
                Si la devolvieron por el <b>consumo</b>, cambialo en cada defecto (impresora, tela y yardas). Si un
                defecto no tiene consumo todavía, podés dejarlo vacío: lo asigna el equipo de impresión. El papel no
                sale del rollo ahora, sino cuando la reposición se autorice.
              </p>
            )}

            {pideSolicitud && (
              <div className="space-y-3 rounded-md border border-border p-3">
                <p className="text-xs font-medium text-ink-muted">
                  Datos para la hoja de solicitudes de {areaElegida!.codigo}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label className="mb-1 block text-xs">Fecha de exportación (opcional)</Label>
                    <Input
                      data-campo="fechaExportacion"
                      type="date"
                      value={campos.fechaExportacion}
                      onChange={(e) => set('fechaExportacion', e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1 block text-xs">Prioridad de despacho</Label>
                    <Select value={campos.prioridadDespacho} onValueChange={(v) => set('prioridadDespacho', v)}>
                      <SelectTrigger
                        data-campo="prioridadDespacho"
                        aria-invalid={invalido('prioridadDespacho')}
                        className="w-full"
                      >
                        <SelectValue placeholder="Seleccionar…" />
                      </SelectTrigger>
                      <SelectContent>
                        {PRIORIDADES_DESPACHO.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="mb-1 block text-xs">Quién solicita</Label>
                    <Input
                      data-campo="solicitante"
                      aria-invalid={invalido('solicitante')}
                      value={campos.solicitante}
                      maxLength={80}
                      placeholder="Ej.: CALIDAD FINAL"
                      onChange={(e) => set('solicitante', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ── Defectos: cada uno con su departamento y sus prendas ── */}
            <div className="space-y-3">
              {defectosForm.map((d, i) => (
                <div key={d.clave} className="space-y-3 rounded-md border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">Defecto {i + 1}</p>
                    {defectosForm.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={guardando}
                        onClick={() => quitarDefecto(d.clave)}
                      >
                        Quitar este defecto
                      </Button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label className="mb-1 block text-xs">Departamento</Label>
                      <Select
                        value={d.idDepartamento}
                        onValueChange={(v) => {
                          actualizarDefecto(d.clave, { idDepartamento: v })
                          limpiarInvalido(marca(d.clave, 'idDepartamento'))
                        }}
                      >
                        <SelectTrigger
                          data-campo={marca(d.clave, 'idDepartamento')}
                          aria-invalid={invalido(marca(d.clave, 'idDepartamento'))}
                          className="w-full"
                        >
                          <SelectValue placeholder="Seleccionar…" />
                        </SelectTrigger>
                        <SelectContent>
                          {departamentos?.map((x) => (
                            <SelectItem key={x.idDepartamento} value={String(x.idDepartamento)}>
                              {x.nombre}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">Defecto</Label>
                      <Select
                        value={d.idDefecto}
                        onValueChange={(v) => {
                          actualizarDefecto(d.clave, { idDefecto: v })
                          limpiarInvalido(marca(d.clave, 'idDefecto'))
                        }}
                      >
                        <SelectTrigger
                          data-campo={marca(d.clave, 'idDefecto')}
                          aria-invalid={invalido(marca(d.clave, 'idDefecto'))}
                          className="w-full"
                        >
                          <SelectValue placeholder="Seleccionar…" />
                        </SelectTrigger>
                        <SelectContent>
                          {defectos?.map((x) => (
                            <SelectItem key={x.idDefecto} value={String(x.idDefecto)}>
                              {x.nombre}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div
                    data-campo={marca(d.clave, 'prendas')}
                    tabIndex={-1}
                    className={
                      invalido(marca(d.clave, 'prendas')) ? 'rounded-md ring-2 ring-destructive/60' : undefined
                    }
                  >
                    <Label className="mb-1 block text-xs">Prendas repuestas por este defecto</Label>
                    <SeccionPrendas
                      disponibles={siguienteNumero?.itemsDisponibles ?? []}
                      piezas={piezas ?? []}
                      onAdministrarPiezas={puedeAdministrarPiezas ? () => setModalPiezas(true) : undefined}
                      tieneItems={tieneItems}
                      obligatorio={!esMateriales}
                      prendas={d.prendas}
                      onChange={(p) => {
                        actualizarDefecto(d.clave, { prendas: p })
                        if (p.length > 0) limpiarInvalido(marca(d.clave, 'prendas'))
                      }}
                      disabled={guardando}
                    />
                  </div>

                  {mostrarConsumo && (
                    <div className="space-y-2 rounded-md border border-dashed border-border p-3">
                      <p className="text-xs font-medium text-ink-muted">
                        {conConsumo
                          ? 'Consumo de este defecto — el papel sale del rollo montado al registrar'
                          : 'Consumo de este defecto (opcional) — el papel sale del rollo cuando se autorice'}
                      </p>
                      <CamposConsumo
                        idBase={marca(d.clave, 'consumo')}
                        valor={d.consumo}
                        onCambiar={(parche) => cambiarConsumo(d.clave, parche)}
                        onElegirImpresora={(v) => elegirImpresoraDefecto(d.clave, v)}
                        panelRollos={panelRollos}
                        telas={telas}
                        deshabilitado={guardando}
                        invalidos={
                          new Set(CAMPOS_CONSUMO.filter((c) => invalido(marca(d.clave, `consumo-${c}`))))
                        }
                      />
                      {sinPanelRollos && (
                        <p className="text-xs text-destructive">
                          No se pudo cargar la lista de impresoras. Sin ella no se puede elegir otra: pedí que te den
                          el permiso de ver rollos, o dejá el consumo como estaba.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}

              <Button type="button" variant="outline" disabled={guardando} onClick={agregarDefecto}>
                + Agregar otro defecto
              </Button>
            </div>

            {llevaMateriales && (
              <div
                data-campo="materiales"
                tabIndex={-1}
                className={
                  invalido('materiales')
                    ? 'rounded-md ring-2 ring-destructive ring-offset-2 ring-offset-background'
                    : undefined
                }
              >
                <p className="mb-2 text-xs font-medium text-ink-muted">Materiales</p>
                <SeccionMateriales
                  lineas={materiales}
                  onChange={cambiarMateriales}
                  insumos={todosLosInsumos}
                  disabled={guardando}
                />
              </div>
            )}

            {llevaReimpresion && (
              <div className="rounded-md border border-border p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="mb-1 block text-xs">Calandra (opcional)</Label>
                    <Select value={campos.idCalandra || SIN_VALOR} onValueChange={(v) => set('idCalandra', v === SIN_VALOR ? '' : v)}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Sin calandra" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={SIN_VALOR}>Sin calandra</SelectItem>
                        {calandras?.map((c) => (
                          <SelectItem key={c.idCalandra} value={String(c.idCalandra)}>
                            {c.codigo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            <div>
              <Label className="mb-1 block text-xs">Comentario</Label>
              <Textarea
                value={campos.comentario}
                onChange={(e) => set('comentario', e.target.value)}
                placeholder="Contexto adicional: qué pasó, instrucciones, responsables, etc."
              />
            </div>

            {enCorreccion && (
              <div>
                <Label className="mb-1 block text-xs">Nota para los validadores (opcional)</Label>
                <Textarea
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Qué se corrigió, en respuesta a la devolución"
                  rows={2}
                />
              </div>
            )}

            {/* Fijo al pie para tenerlo a mano mientras se llenan los defectos. */}
            <div className="sticky bottom-2 z-10 space-y-2 rounded-md border border-border bg-background p-3 shadow-md">
              <p className="text-sm text-ink">
                <b>{defectosForm.length}</b> {defectosForm.length === 1 ? 'defecto' : 'defectos'}
              </p>
              {enCorreccion ? (
                <div className="flex gap-2">
                  <Button className="flex-1" disabled={guardando} onClick={() => registrar(false)}>
                    {guardando ? 'Guardando…' : 'Corregir y reenviar'}
                  </Button>
                  <Button variant="outline" disabled={guardando} onClick={salirDeCorreccion}>
                    Cancelar
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Button
                    className={cn('flex-1', rutaSin && 'bg-amber-600 text-white hover:bg-amber-600/90')}
                    disabled={guardando}
                    onClick={() => registrar(true)}
                  >
                    {guardando ? 'Guardando…' : rutaSin ? 'Registrar sin validación y capturar otra' : 'Registrar y capturar otra'}
                  </Button>
                  <Button variant="outline" className="flex-1" disabled={guardando} onClick={() => registrar(false)}>
                    {rutaSin ? 'Registrar sin validación y salir' : 'Registrar y salir'}
                  </Button>
                </div>
              )}
              {rutaSin && !esMateriales && (
                <p className="text-[11px] text-ink-faint">
                  Sin validaciones: queda autorizada al registrar, el papel se descuenta del rollo montado y se copia a
                  Sheets en ese momento. Si una impresora no tiene rollo montado no se registra.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {opBuscada && reposiciones && reposiciones.length > 0 && (
        <Card>
          <CardHeader seccion>
            <CardTitle className="text-base">Reposiciones de esta OP</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Defecto</TableHead>
                  <TableHead>Prendas</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {reposiciones.map((r) => (
                  <TableRow key={r.idReposicion}>
                    <TableCell className="font-mono">{r.codigoRepo}</TableCell>
                    <TableCell className="whitespace-normal">
                      {r.defectos.length > 0
                        ? r.defectos.map((d) => d.defecto.nombre).join(' · ')
                        : r.defecto.nombre}
                    </TableCell>
                    <TableCell className="whitespace-normal text-xs">
                      {r.prendas.length > 0
                        ? resumirPrendas(
                            r.prendas.map((p) => ({
                              producto: etiquetaItem(p.producto.codigo, p.lineaProduccion?.codigoLine),
                              talla: p.talla.nombre,
                              pieza: p.pieza.nombre,
                              cantidad: p.cantidad,
                            })),
                          )
                        : '—'}
                    </TableCell>
                    <TableCell>
                      {r.tipo === 'MATERIALES' ? (
                        <Badge variant="secondary">Materiales</Badge>
                      ) : (
                        'Reimpresión'
                      )}
                    </TableCell>
                    <TableCell className="whitespace-normal text-xs">
                      {[
                        r.tipo === 'MATERIALES'
                          ? ''
                          : r.consumoAsignadoEn || r.impresora
                            ? `${r.yardasPapel} yd papel · ${r.yardasTela} yd tela`
                            : 'Consumos pendientes',
                        resumirMateriales(
                          r.reposicionInsumos.map((m) => ({
                            codigo: m.insumo.codigo,
                            cantidad: m.cantidad,
                            unidad: m.insumo.unidad.nombre,
                          })),
                        ),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`whitespace-nowrap ${claseEstado(r)}`}>
                        {etiquetaEstado(r)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        {/* Las anteriores al flujo se imprimen como siempre; las del
                            flujo, solo desde su requisición (después de autorizar). */}
                        {r.estado === 'HISTORICA' &&
                          !r.anuladoEn &&
                          (r.tipo === 'MATERIALES' || r.consumoAsignadoEn || r.impresora) && (
                          <Button variant="ghost" size="sm" onClick={() => imprimirReposicion(r, usuario?.nombreCompleto ?? '', marcaEmpresa)}>
                            Imprimir
                          </Button>
                        )}
                        {r.requisicion && !r.anuladoEn && puedeImprimirReq && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              try {
                                const res = await costeoReposicionesApi.imprimirRequisiciones([r.idReposicion])
                                if (res.fallidas.length > 0) avisarError(res.fallidas[0].motivo)
                                else imprimirRequisiciones(res.reposiciones, usuario?.nombreCompleto ?? '', marcaEmpresa)
                                refetchReposiciones()
                              } catch (err) {
                                avisarError(err instanceof ApiError ? err.message : 'No se pudo imprimir')
                              }
                            }}
                          >
                            Reimprimir
                          </Button>
                        )}
                        {puedeCrear &&
                          !r.anuladoEn &&
                          (r.estado === 'DEVUELTA' || (r.estado === 'EN_VALIDACION' && r.pasoPendiente === 2)) && (
                            <Button variant="ghost" size="sm" onClick={() => setParams({ corregir: String(r.idReposicion) })}>
                              Corregir
                            </Button>
                          )}
                        {!r.anuladoEn && puedeAnular && r.estado !== 'DESPACHADA' && (
                          <Button variant="ghost" size="sm" onClick={() => setReposicionAnular(r)}>
                            Anular
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      </div>

      {puedeAdministrarPiezas && <ModalPiezas open={modalPiezas} onOpenChange={setModalPiezas} />}

      <ModalAnular
        reposicion={reposicionAnular}
        open={!!reposicionAnular}
        onOpenChange={(open) => !open && setReposicionAnular(null)}
        onAnulada={() => {
          refetchReposiciones()
          queryClient.invalidateQueries({ queryKey: ['costeo-rollos'] })
        }}
      />
    </div>
  )
}
