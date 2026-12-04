import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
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
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito, avisarFaltan } from '@/lib/avisos'
import { normalizarCodigoCosteo } from '@/lib/codigos-costeo'
import { cn } from '@/lib/utils'
import { resumirMateriales } from '@/lib/materiales'
import { etiquetaItem, resumirPrendas } from '@/lib/prendas'
import { costeoReposicionesApi } from './api'
import { ModalAnular } from './components/modal-anular'
import { SeccionMateriales, type LineaMaterial } from './components/seccion-materiales'
import { ModalPiezas } from './components/modal-piezas'
import { SeccionPrendas, type LineaPrenda } from './components/seccion-prendas'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { etiquetaEstado, claseEstado } from './flujo'
import { AvisoModoSinValidacion } from './components/modo-sin-validacion'
import { imprimirReposicion, imprimirRequisiciones } from './imprimir'
import { useModoSinValidacion } from './use-modo-sin-validacion'
import type { Reposicion } from './types'

const HORA_LOCAL = () => {
  const ahora = new Date()
  ahora.setMinutes(ahora.getMinutes() - ahora.getTimezoneOffset())
  return ahora.toISOString().slice(0, 16)
}

/**
 * Categoria del catalogo de insumos que corresponde a este campo. Por nombre
 * y no por id: los ids de catalogo difieren entre local y produccion.
 */
const CATEGORIA_TELA = 'Telas'

const SIN_VALOR = '__ninguno__'

/**
 * Un defecto de la reposición con su departamento, su consumo y sus prendas. Una reposición
 * puede tener varios; lo que se descuenta es la SUMA (el servidor la calcula).
 */
interface DefectoForm {
  /** Identidad estable de la tarjeta (no el índice: quitar una no debe mover las demás). */
  clave: number
  idDefecto: string
  idDepartamento: string
  yardasPapel: string
  yardasTela: string
  /** Las yardas de tela igualan a las de papel hasta que alguien las edite. */
  telaTocada: boolean
  prendas: LineaPrenda[]
}

let secuenciaDefecto = 0
const defectoVacio = (): DefectoForm => ({
  clave: ++secuenciaDefecto,
  idDefecto: '',
  idDepartamento: '',
  yardasPapel: '',
  yardasTela: '',
  telaTocada: false,
  prendas: [],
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
    idInsumoTela: '',
    comentario: '',
  }
}

/** Marca de un control para el "falta completar": `d3:idDefecto`, `idInsumoTela`, `materiales`. */
const marca = (clave: number, campo: string) => `d${clave}:${campo}`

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
  // Los defectos (mínimo uno). Cada uno con su departamento, consumo y prendas.
  const [defectosForm, setDefectosForm] = useState<DefectoForm[]>(() => [defectoVacio()])
  // REIMPRESION (papel + tela) o MATERIALES (N insumos). Son excluyentes: el
  // CHECK `ck_reposicion_tipo_regla` las separa en la base, así que una mezcla
  // ni siquiera es representable.
  const [esMateriales, setEsMateriales] = useState(false)
  const [materiales, setMateriales] = useState<LineaMaterial[]>([])
  const [guardando, setGuardando] = useState(false)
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

  // `/inventario/insumos` devuelve el catálogo completo, así que el selector
  // ofrecía también hilos, elásticos, etiquetas y herrajes — reportado por el
  // usuario. El campo es "Insumo de tela", así que solo van las telas.
  //
  // Se filtra por NOMBRE de categoría y no por `idCategoria`: los ids de los
  // catálogos no son los mismos en local y en producción (la talla `2XS-XS` es
  // 440 en una y 298 en la otra), y acá se filtraría mal sin que nada avise.
  const insumosTela = useMemo(
    () => (todosLosInsumos ?? []).filter((i) => i.categoria === CATEGORIA_TELA),
    [todosLosInsumos],
  )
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
          idInsumoTela: r.insumoTela ? String(r.insumoTela.idInsumo) : '',
          comentario: r.comentario ?? '',
        })
        setEsMateriales(r.tipo === 'MATERIALES')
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
            ? lista.map((d) => {
                const yp = String(Number(d.yardasPapel) || '')
                const yt = r.insumoTela ? String(Number(d.yardasTela)) : ''
                return {
                  clave: ++secuenciaDefecto,
                  idDefecto: String(d.defecto.idDefecto),
                  idDepartamento: String(d.departamento.idDepartamento),
                  yardasPapel: yp,
                  yardasTela: yt,
                  telaTocada: yt !== yp,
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
                }
              })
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

  // Vale para toda la empresa (modo transitorio) o solo para esta persona: quien tiene
  // `sin_validacion` registra y se autoriza en el acto, aunque la empresa use el flujo.
  const sinValidacion = useModoSinValidacion() || tienePermiso('costeo.reposicion.sin_validacion')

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

  /** Las yardas de papel arrastran a las de tela mientras nadie las edite. */
  function setYardasPapel(clave: number, valor: string) {
    setDefectosForm((prev) =>
      prev.map((d) =>
        d.clave === clave ? { ...d, yardasPapel: valor, yardasTela: d.telaTocada ? d.yardasTela : valor } : d,
      ),
    )
    limpiarInvalido(marca(clave, 'yardasPapel'))
    limpiarInvalido(marca(clave, 'yardasTela'))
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

  // Lo que se va a descontar: solo para MOSTRAR, el servidor recalcula la suma.
  const totalPapel = defectosForm.reduce((a, d) => a + (Number(d.yardasPapel) || 0), 0)
  const totalTela = defectosForm.reduce((a, d) => a + (Number(d.yardasTela) || 0), 0)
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
    defectosForm.forEach((d, i) => {
      const seccion = `Defecto ${i + 1}`
      if (!d.idDepartamento)
        faltan.push({ campo: marca(d.clave, 'idDepartamento'), seccion, etiqueta: 'Departamento' })
      if (!d.idDefecto) faltan.push({ campo: marca(d.clave, 'idDefecto'), seccion, etiqueta: 'Defecto' })
      // Solo se exige si la orden tiene ítems (las migradas del legacy no los tienen) y no es
      // MATERIALES: reponer una etiqueta no implica reemplazar la prenda. El servidor revalida.
      if (!esMateriales && tieneItems && siguienteNumero && d.prendas.length === 0)
        faltan.push({ campo: marca(d.clave, 'prendas'), seccion, etiqueta: 'Agregar al menos una prenda' })
      if (!esMateriales) {
        if (!(Number(d.yardasPapel) > 0))
          faltan.push({ campo: marca(d.clave, 'yardasPapel'), seccion, etiqueta: 'Yardas de papel' })
        // A diferencia del papel, 0 es un valor válido acá: a veces se usan
        // retazos de tela y el consumo real es cero. Lo que falta es que el
        // campo esté vacío o con algo que no sea un número (negativo incluido),
        // no que valga 0 — por eso no se puede usar `Number(x) > 0` como con
        // yardasPapel, que sí exige una cantidad positiva.
        if (d.yardasTela.trim() === '' || !(Number(d.yardasTela) >= 0))
          faltan.push({ campo: marca(d.clave, 'yardasTela'), seccion, etiqueta: 'Yardas de tela' })
      }
    })
    if (esMateriales) {
      if (materiales.length === 0)
        faltan.push({ campo: 'materiales', seccion: 'Materiales', etiqueta: 'Agregar al menos un material' })
    } else if (!campos.idInsumoTela) {
      faltan.push({ campo: 'idInsumoTela', seccion: 'Tela', etiqueta: 'Insumo de tela' })
    }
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
      // Los campos del otro tipo no se mandan vacíos sino que no se mandan:
      // el servidor exige que una MATERIALES no traiga nada de papel ni tela.
      // La impresora NO se manda: la asigna el equipo de impresión después.
      const cuerpo = {
        fecha: new Date(campos.fecha).toISOString(),
        tipo: esMateriales ? ('MATERIALES' as const) : ('REIMPRESION' as const),
        bodegaSac: campos.bodegaSac || undefined,
        idArea: campos.idArea ? Number(campos.idArea) : undefined,
        comentario: campos.comentario || undefined,
        defectos: defectosForm.map((d) => ({
          idDefecto: Number(d.idDefecto),
          idDepartamento: Number(d.idDepartamento),
          ...(esMateriales
            ? {}
            : { yardasPapel: Number(d.yardasPapel), yardasTela: Number(d.yardasTela) }),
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
        ...(esMateriales
          ? {
              materiales: materiales.map((m) => ({
                idInsumo: m.idInsumo,
                cantidad: Number(m.cantidad),
              })),
            }
          : {
              idCalandra: campos.idCalandra ? Number(campos.idCalandra) : undefined,
              idInsumoTela: Number(campos.idInsumoTela),
            }),
      }
      if (enCorreccion) {
        const r = await costeoReposicionesApi.corregir(enCorreccion.idReposicion, { ...cuerpo, nota: nota.trim() || undefined })
        avisarExito(`Reposición ${r.codigoRepo} corregida y reenviada: vuelve a la validación del responsable del área.`)
        queryClient.invalidateQueries({ queryKey: ['costeo-reposiciones'] })
        salirDeCorreccion()
        navigate('/costeo/reposiciones/seguimiento')
        return
      }
      const resultado = await costeoReposicionesApi.crear({ ...cuerpo, codigoOp: opBuscada })
      const sinImpresora = resultado.tipo === 'REIMPRESION' && !resultado.impresora
      if (resultado.estado === 'HISTORICA') {
        // Modo sin validaciones: quedó autorizada y se imprime como siempre.
        avisarExito(
          `Reposición ${resultado.codigoRepo} registrada correctamente.${
            sinImpresora ? ' El papel se descuenta cuando el equipo de impresión asigne la impresora.' : ''
          }`,
          {
            etiqueta: 'Imprimir',
            onClick: () => imprimirReposicion(resultado, usuario?.nombreCompleto ?? '', marcaEmpresa),
          },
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

            <label className="flex items-start gap-2 rounded-md border border-border p-3">
              <Checkbox
                className="mt-0.5"
                checked={esMateriales}
                onCheckedChange={(v) => {
                  const marcado = v === true
                  setEsMateriales(marcado)
                  // Cambiar de tipo vuelve obsoleta cualquier marca de
                  // "falta completar" anterior: los campos que se evaluan
                  // son otros.
                  setCamposInvalidos(new Set())
                  // Al cambiar de tipo se limpia lo del otro. Dejarlo cargado
                  // haria que el servidor rechace la reposicion por mezclar
                  // los dos tipos, que son excluyentes.
                  if (marcado) {
                    setCampos((prev) => ({ ...prev, idCalandra: '', idInsumoTela: '' }))
                    setDefectosForm((prev) =>
                      prev.map((d) => ({ ...d, yardasPapel: '', yardasTela: '', telaTocada: false })),
                    )
                  } else {
                    setMateriales([])
                  }
                }}
              />
              <span className="text-sm">
                <span className="font-medium text-ink">Materiales</span>
                <span className="mt-0.5 block text-xs text-ink-faint">
                  Requisicion de insumos de bodega en lugar de una reimpresion. No lleva
                  papel ni tela, y no se descuenta de ningun rollo.
                </span>
              </span>
            </label>

            {!esMateriales && (
              <p className="text-ink-faint rounded-md bg-black/[0.03] px-3 py-2 text-xs dark:bg-white/[0.04]">
                La impresora no se elige acá: la asigna el equipo de impresión (Diseño) en cuanto
                recibe el aviso. El papel sale del rollo cuando la reposición está autorizada y
                tiene impresora.
              </p>
            )}

            {/* ── Defectos: cada uno con su departamento, consumo y prendas ── */}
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

                  {!esMateriales && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <Label className="mb-1 block text-xs">Yardas papel</Label>
                        <Input
                          data-campo={marca(d.clave, 'yardasPapel')}
                          aria-invalid={invalido(marca(d.clave, 'yardasPapel'))}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          value={d.yardasPapel}
                          onChange={(e) => setYardasPapel(d.clave, e.target.value)}
                        />
                      </div>
                      <div>
                        <Label className="mb-1 block text-xs">Yardas tela</Label>
                        <Input
                          data-campo={marca(d.clave, 'yardasTela')}
                          aria-invalid={invalido(marca(d.clave, 'yardasTela'))}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          value={d.yardasTela}
                          onChange={(e) => {
                            actualizarDefecto(d.clave, { telaTocada: true, yardasTela: e.target.value })
                            limpiarInvalido(marca(d.clave, 'yardasTela'))
                          }}
                        />
                        {d.telaTocada && d.yardasPapel && d.yardasTela !== d.yardasPapel ? (
                          <button
                            type="button"
                            className="mt-1 text-[11px] text-ink-faint underline underline-offset-2"
                            onClick={() => actualizarDefecto(d.clave, { telaTocada: false, yardasTela: d.yardasPapel })}
                          >
                            Igualar a las yardas de papel ({d.yardasPapel})
                          </button>
                        ) : (
                          <p className="mt-1 text-[11px] text-ink-faint">
                            Se copia de las yardas de papel. Editala si esta vez no coinciden.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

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
                </div>
              ))}

              <Button type="button" variant="outline" disabled={guardando} onClick={agregarDefecto}>
                + Agregar otro defecto
              </Button>
            </div>

            {esMateriales ? (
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
            ) : (
              <div className="rounded-md border border-border p-3">
                <p className="mb-2 text-xs font-medium text-ink-muted">Calandra y tela (de toda la reposición)</p>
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
                  <div>
                    <Label className="mb-1 block text-xs">Insumo de tela</Label>
                    <Select value={campos.idInsumoTela || SIN_VALOR} onValueChange={(v) => set('idInsumoTela', v === SIN_VALOR ? '' : v)}>
                      <SelectTrigger
                        data-campo="idInsumoTela"
                        aria-invalid={invalido('idInsumoTela')}
                        className="w-full"
                      >
                        <SelectValue placeholder="Seleccionar…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={SIN_VALOR}>Seleccionar…</SelectItem>
                        {/* El código adelante es solo visual: lo que se guarda
                            sigue siendo el id. Los operarios identifican la tela
                            por su código antes que por la descripción. */}
                        {insumosTela.map((i) => (
                          <SelectItem key={i.idInsumo} value={String(i.idInsumo)}>
                            {i.codigo} - {i.descripcion}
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

            {/* Total a descontar: solo informativo, el servidor lo recalcula. Fijo al pie
                para verlo mientras se llenan los defectos. */}
            <div className="sticky bottom-2 z-10 space-y-2 rounded-md border border-border bg-background p-3 shadow-md">
              <p className="text-sm text-ink">
                <b>{defectosForm.length}</b> {defectosForm.length === 1 ? 'defecto' : 'defectos'}
                {!esMateriales && (
                  <>
                    {' · '}Total a descontar: <b className="tabular-nums">{totalPapel.toFixed(2)} yd papel</b>
                    {' · '}
                    <b className="tabular-nums">{totalTela.toFixed(2)} yd tela</b>
                  </>
                )}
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
                  <Button className="flex-1" disabled={guardando} onClick={() => registrar(true)}>
                    {guardando ? 'Guardando…' : 'Registrar y capturar otra'}
                  </Button>
                  <Button variant="outline" className="flex-1" disabled={guardando} onClick={() => registrar(false)}>
                    Registrar y salir
                  </Button>
                </div>
              )}
              {sinValidacion && !esMateriales && (
                <p className="text-[11px] text-ink-faint">
                  Modo sin validaciones: queda autorizada al registrar; el papel sale del rollo en
                  cuanto el equipo de impresión le asigne la impresora.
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
                      {r.tipo === 'MATERIALES'
                        ? resumirMateriales(
                            r.reposicionInsumos.map((m) => ({
                              codigo: m.insumo.codigo,
                              cantidad: m.cantidad,
                              unidad: m.insumo.unidad.nombre,
                            })),
                          )
                        : `${r.yardasPapel} yd papel · ${r.yardasTela} yd tela${
                            !r.anuladoEn && !r.impresora ? ' · impresora pendiente' : ''
                          }`}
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
                        {r.estado === 'HISTORICA' && !r.anuladoEn && (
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
