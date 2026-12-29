import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Factory, Keyboard, Package, Printer, ScanLine, Undo2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/auth-context'
import { ApiError } from '@/lib/api'
import { avisarError } from '@/lib/avisos'
import { normalizarCodigoCosteo } from '@/lib/codigos-costeo'
import { cn } from '@/lib/utils'
import { mesApi } from './api'
import { BotonCamara } from './components/boton-camara'
import { TarjetaItem } from './components/tarjeta-item'
import { imprimirCarteles, imprimirEtiquetas } from './imprimir'
import type { Accion, ItemParaMover, LecturaContenedor, LecturaLinea, LineaActiva, MovimientoPayload, NivelRack, Origen, ResumenLectura, Seleccion } from './types'
import { claveBulto, conUnidad, guardarPreferencia, leerPreferencia, nuevoIdLectura, sePuedeMarcar, sonar, sumaTexto, ubicacionTexto } from './utiles'

/** Lo que se puede mover: una OP, un bulto o el contenido de un tote, unipack o rollo. */
interface Leido {
  tipo: 'OP' | 'BULTO'
  titulo: string
  subtitulo: string
  items: ItemParaMover[]
}

type ContenedorActivo = LecturaContenedor['contenedor']

/** Lo leído que todavía no se confirmó. */
interface Pendiente {
  datos: Leido
  /** El tote o unipack que estaba activo al leerlo. */
  contenedor: ContenedorActivo | null
  /** La línea elegida a mano, por ítem. */
  lineas: Record<number, number>
  /** Lo único que falta es la línea: al elegirla se registra solo. */
  soloLinea?: boolean
  codigo: string
  origen: Origen
  idLectura: string
  seleccion: Seleccion
  /** El servidor pidió confirmación: el botón la manda aunque la pantalla no viera el aviso. */
  pidioConfirmar?: boolean
}

interface Mensaje {
  tono: 'bien' | 'aviso' | 'mal'
  titulo: string
  detalle?: string
  /** Lo recién registrado: se puede deshacer desde el mismo aviso. */
  idLectura?: string
}

type EnSesion = ResumenLectura & { hora: string }

const soloCarga = (r: ResumenLectura) => r.movimientos.every((m) => m.tipo === 'CARGA' || m.tipo === 'SEPARACION')
const verbo = (r: ResumenLectura) => (soloCarga(r) ? 'Carga' : r.tipo === 'SALIDA' ? 'Salida' : 'Ingreso')

const PREF = { estacion: 'mes.estacion', accion: 'mes.accion', planta: 'mes.planta', revisar: 'mes.revisar' }

const TONOS: Record<Mensaje['tono'], string> = {
  bien: 'border-emerald-600 bg-emerald-500/15',
  aviso: 'border-amber-500 bg-amber-500/20',
  mal: 'border-red-600 bg-red-500/15',
}

function seleccionInicial(datos: Leido): Seleccion {
  const s: Seleccion = {}
  for (const item of datos.items)
    for (const b of item.bultos)
      s[claveBulto(item.idLinea, b.idBulto)] = {
        marcado: b.preseleccionado && sePuedeMarcar(datos.tipo, b.nivel),
        cantidad: String(b.cantidad),
      }
  return s
}

/** Lo que una lectura de OP dejó donde estaba, con el porqué. */
function textoSinMover(p: Pendiente): string | null {
  const fuera = p.datos.items.flatMap((i) => i.bultos.filter((b) => !p.seleccion[claveBulto(i.idLinea, b.idBulto)]?.marcado))
  if (fuera.length === 0) return null
  const porque = [...new Set(fuera.map((b) => b.mensaje ?? 'todavía no les toca'))]
  return `Sin mover: ${fuera.length} (${porque.join(' · ')})`
}

/**
 * Con una línea activa, a los ítems que se mueven donde toca línea se les pone esa:
 * la eligió quien leyó su QR, así que manda sobre la automática y sobre la pregunta.
 */
function lineasDeLaActiva(datos: Leido, seleccion: Seleccion, activa: LineaActiva | null): Record<number, number> {
  const lineas: Record<number, number> = {}
  if (!activa) return lineas
  for (const item of datos.items)
    if (item.eligeLinea && item.bultos.some((b) => seleccion[claveBulto(item.idLinea, b.idBulto)]?.marcado)) lineas[item.idLinea] = activa.idLineaPlanta
  return lineas
}

/** Ítems que van a una línea que no hace su estilo: se registra igual, pero se avisa. */
function fueraDeEstilo(datos: Leido, lineas: Record<number, number>, activa: LineaActiva | null): string[] {
  if (!activa || activa.reglas.length === 0) return []
  const hace = (i: ItemParaMover) =>
    activa.reglas.some((r) => r.estilo === i.estilo && (r.deporte === null || r.deporte.toLowerCase() === i.deporte?.trim().toLowerCase()))
  const items = datos.items.filter((i) => lineas[i.idLinea] !== undefined && !hace(i))
  if (items.length === 0) return []
  const que = [...new Set(items.map((i) => [i.estilo ?? 'Sin estilo', i.deporte].filter(Boolean).join(' ')))]
  return [`${que.join(', ')} ${que.length > 1 ? 'no están' : 'no está'} entre lo que hace la línea ${activa.numero}`]
}

/** " · Football, Soccer": dos grupos del mismo estilo se distinguen por el deporte. */
const deportesDe = (items: ItemParaMover[]) => {
  const deportes = [...new Set(items.map((i) => i.deporte).filter(Boolean))]
  return deportes.length > 0 ? ` · ${deportes.join(', ')}` : ''
}

/** Los ítems marcados que esperan línea, juntos por estilo: un toque para todos. */
function porElegirLinea(p: Pendiente) {
  const grupos = new Map<string, { estilo: string; opciones: number[]; items: ItemParaMover[] }>()
  for (const item of p.datos.items) {
    const falta = item.bultos.some((b) => b.pideLinea && p.seleccion[claveBulto(item.idLinea, b.idBulto)]?.marcado)
    if (!falta || !item.opcionesLinea) continue
    const clave = `${item.estilo ?? ''}|${item.opcionesLinea.join(',')}`
    const g = grupos.get(clave) ?? { estilo: item.estilo ?? 'Sin estilo', opciones: item.opcionesLinea, items: [] }
    g.items.push(item)
    grupos.set(clave, g)
  }
  return [...grupos.values()]
}

export function EscanearPage() {
  const { tienePermiso } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: catalogos, error: errorCatalogos } = useQuery({
    queryKey: ['produccion', 'catalogos'],
    queryFn: mesApi.catalogos,
  })

  const [idEstacion, setIdEstacion] = useState<number | null>(() => Number(leerPreferencia(PREF.estacion)) || null)
  const [accion, setAccion] = useState<Accion>(() => (leerPreferencia(PREF.accion) === 'SALIDA' ? 'SALIDA' : 'INGRESO'))
  const [idArea, setIdArea] = useState<number | null>(() => Number(leerPreferencia(PREF.planta)) || null)
  // Normalmente se registra al leer; con esto marcado se muestra antes, para mover solo una parte.
  const [revisar, setRevisar] = useState(() => leerPreferencia(PREF.revisar) === '1')
  const [texto, setTexto] = useState('')
  // En un equipo táctil el teclado en pantalla tapa media vista y el lector no
  // lo necesita: se abre solo si se pide.
  const [tactil] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  const [teclado, setTeclado] = useState(!tactil)
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)
  const [motivo, setMotivo] = useState('')
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)
  const [sesion, setSesion] = useState<EnSesion[]>([])
  const [ocupado, setOcupado] = useState(false)
  // Lo que se lea mientras haya un tote o unipack activo entra en él.
  const [contenedor, setContenedor] = useState<ContenedorActivo | null>(null)
  // Un nivel de rack leído, esperando el tote que va ahí.
  const [nivel, setNivel] = useState<NivelRack | null>(null)
  // Una línea de la planta leída por su QR: lo que se lea después se le asigna.
  const [lineaActiva, setLineaActiva] = useState<LineaActiva | null>(null)

  const campo = useRef<HTMLInputElement>(null)
  const inicioTecleo = useRef(0)
  const cola = useRef<Promise<void>>(Promise.resolve())

  const todasLasEstaciones = catalogos?.estaciones ?? []
  // Con el escaneo por estación prendido solo se ofrecen las asignadas.
  const permitidas = catalogos?.acceso.permitidas ?? null
  const estaciones = permitidas ? todasLasEstaciones.filter((e) => permitidas.includes(e.idEstacion)) : todasLasEstaciones
  const sinEstaciones = !!catalogos && !!permitidas && permitidas.length === 0
  const areas = catalogos?.areas ?? []
  const estacion = estaciones.find((e) => e.idEstacion === idEstacion) ?? null
  const area = areas.find((a) => a.idArea === idArea) ?? null
  const faltaPlanta = areas.length > 0 && !area

  // Lo que está seleccionado al momento de procesar cada lectura de la cola.
  const ajustes = useRef({ idEstacion, accion, revisar, contenedor, nivel, lineaActiva })
  ajustes.current = { idEstacion, accion, revisar, contenedor, nivel, lineaActiva }
  const lineas = (catalogos?.lineas ?? []).filter((l) => l.activa)

  function fijarLineaActiva(l: LineaActiva | null) {
    setLineaActiva(l)
    ajustes.current = { ...ajustes.current, lineaActiva: l }
  }

  function fijarContenedor(c: ContenedorActivo | null) {
    setContenedor(c)
    ajustes.current = { ...ajustes.current, contenedor: c }
  }

  function fijarNivel(n: NivelRack | null) {
    setNivel(n)
    ajustes.current = { ...ajustes.current, nivel: n }
  }

  const enfocar = () => campo.current?.focus({ preventScroll: true })

  // Lo que escriba el lector va al campo aunque el foco se haya ido a un botón.
  useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      const destino = e.target as HTMLElement
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return
      if (destino.closest('input, textarea, select, [role="dialog"]')) return
      enfocar()
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [])

  function decir(m: Mensaje) {
    setMensaje(m)
    sonar(m.tono)
  }

  // Una estación recordada de antes que ya no es de esta persona se descarta.
  useEffect(() => {
    if (catalogos && idEstacion && permitidas && !permitidas.includes(idEstacion)) {
      setIdEstacion(null)
      ajustes.current = { ...ajustes.current, idEstacion: null }
      guardarPreferencia(PREF.estacion, '')
    }
  }, [catalogos, idEstacion, permitidas])

  function soltar() {
    setPendiente(null)
    setMotivo('')
  }

  function elegirEstacion(id: number | null) {
    setIdEstacion(id)
    ajustes.current = { ...ajustes.current, idEstacion: id }
    guardarPreferencia(PREF.estacion, String(id ?? ''))
    soltar()
    fijarContenedor(null)
    fijarNivel(null)
    fijarLineaActiva(null)
  }

  function elegirAccion(a: Accion) {
    setAccion(a)
    ajustes.current = { ...ajustes.current, accion: a }
    guardarPreferencia(PREF.accion, a)
    soltar()
    enfocar()
  }

  function elegirPlanta(id: number) {
    setIdArea(id)
    guardarPreferencia(PREF.planta, String(id))
    enfocar()
  }

  function elegirRevisar(v: boolean) {
    setRevisar(v)
    ajustes.current = { ...ajustes.current, revisar: v }
    guardarPreferencia(PREF.revisar, v ? '1' : '')
    enfocar()
  }

  async function registrar(p: Pendiente, movimientos: MovimientoPayload[], confirmar: boolean, textoMotivo: string, nota: string | null = null, conAviso = false) {
    const { idEstacion: est, accion: acc } = ajustes.current
    if (!est) return
    try {
      const r = await mesApi.registrar({
        idLectura: p.idLectura,
        accion: acc,
        idEstacion: est,
        idArea: area?.idArea ?? null,
        codigoLeido: p.codigo.slice(0, 30),
        origen: p.origen,
        fechaEquipo: new Date().toISOString(),
        motivo: textoMotivo.trim() || undefined,
        confirmar,
        movimientos,
        idContenedor: p.contenedor?.idContenedor,
      })
      const movidos = r.movimientos.filter((m) => m.tipo !== 'SEPARACION')
      const total = sumaTexto(movidos)
      soltar()
      setSesion((s) => [{ ...r, hora: new Date().toLocaleTimeString('es-GT', { hour12: false }) }, ...s].slice(0, 30))
      const fuera = [...new Set(r.movimientos.filter((m) => m.fueraSecuencia && m.nota).map((m) => m.nota!.split(' · En ')[0]))]
      const avisos = [...fuera, ...r.avisos]
      const items = [...new Set(movidos.map((m) => (m.lineaPlanta ? `${m.codigoLine} → Línea ${m.lineaPlanta}` : m.codigoLine)))]
      decir({
        tono: avisos.length > 0 || conAviso ? 'aviso' : 'bien',
        titulo: soloCarga(r)
          ? `Cargado en ${p.contenedor?.nombre}: ${total}`
          : `${r.tipo === 'SALIDA' ? 'Salida de' : 'Ingreso a'} ${r.estacion}: ${total}${p.contenedor ? ` · ${p.contenedor.nombre}` : ''}`,
        detalle: [items.join(', '), ...avisos, nota].filter(Boolean).join(' · '),
        idLectura: r.idLectura,
      })
      queryClient.invalidateQueries({ queryKey: ['produccion', 'seguimiento'] })
    } catch (e) {
      if (e instanceof ApiError) {
        // El servidor no escribió nada: un reintento es una lectura nueva.
        setPendiente({ ...p, idLectura: nuevoIdLectura(), pidioConfirmar: e.motivo === 'REQUIERE_CONFIRMACION' })
        decir({ tono: e.motivo === 'REQUIERE_CONFIRMACION' ? 'aviso' : 'mal', titulo: 'No se registró', detalle: e.message })
      } else {
        // Sin saber si llegó: se reintenta con el mismo id y no se duplica.
        setPendiente(p)
        decir({ tono: 'mal', titulo: 'Sin conexión', detalle: 'Revisá la red y tocá Confirmar otra vez: no se va a duplicar.' })
      }
    }
  }

  async function ubicar(c: ContenedorActivo, n: NivelRack) {
    const r = await mesApi.ubicarTote(c.idContenedor, n.idRackNivel)
    fijarNivel(null)
    const donde = { rack: n.rack, nivel: n.numero, codigo: n.codigo }
    if (ajustes.current.contenedor?.idContenedor === c.idContenedor) fijarContenedor({ ...c, ubicacion: donde })
    decir({ tono: 'bien', titulo: `${r.nombre} → ${r.ubicacion}`, detalle: r.bultos > 0 ? `Lleva ${r.bultos} bulto(s)` : 'Está vacío' })
    return donde
  }

  /** Registra al leer, o muestra lo leído si hay algo que decidir. */
  async function mover(datos: Leido, codigo: string, origen: Origen, activo: ContenedorActivo | null) {
    const { idEstacion: est, revisar: conRevision, lineaActiva: lineaElegida } = ajustes.current
    const actual = estaciones.find((e) => e.idEstacion === est)
    const seleccion = seleccionInicial(datos)
    const nuevo: Pendiente = { datos, codigo, origen, contenedor: activo, lineas: lineasDeLaActiva(datos, seleccion, lineaElegida), idLectura: nuevoIdLectura(), seleccion }
    const avisoEstilo = fueraDeEstilo(datos, nuevo.lineas, lineaElegida)
    setMotivo('')
    const bultos = datos.items.flatMap((i) => i.bultos.map((b) => ({ item: i, b })))
    if (datos.tipo === 'BULTO') {
      const { item, b } = bultos[0]
      if (b.nivel === 'BLOQUEADO') {
        setPendiente(null)
        decir({ tono: 'mal', titulo: `${b.codigo} · ${item.codigoLine}`, detalle: b.mensaje ?? undefined })
        return
      }
    }
    const marcados = bultos.filter(({ item, b }) => nuevo.seleccion[claveBulto(item.idLinea, b.idBulto)].marcado)
    // Se registra al leer, salvo aviso grave, motivo, planta sin elegir, línea por elegir o que se haya pedido revisar.
    const directo = !conRevision && marcados.length > 0 && !marcados.some(({ b }) => b.pideConfirmar) && !actual?.requiereMotivo && !faltaPlanta
    if (directo && !marcados.some(({ item, b }) => b.pideLinea && !nuevo.lineas[item.idLinea])) {
      setPendiente(null)
      await registrar(
        nuevo,
        marcados.map(({ item, b }) => ({ idLinea: item.idLinea, idBulto: b.idBulto, cantidad: b.cantidad, idLineaPlanta: nuevo.lineas[item.idLinea] })),
        false,
        '',
        [textoSinMover(nuevo), ...avisoEstilo].filter(Boolean).join(' · ') || null,
        avisoEstilo.length > 0,
      )
      return
    }
    setPendiente({ ...nuevo, soloLinea: directo })
    const avisos = (datos.tipo === 'BULTO' ? bultos : marcados).filter(({ b }) => b.nivel !== 'OK')
    if (!bultos.some(({ b }) => sePuedeMarcar(datos.tipo, b.nivel)))
      decir({ tono: 'mal', titulo: `${datos.titulo}: nada que mover aquí`, detalle: 'Mirá abajo el motivo de cada ítem.' })
    else if (directo) decir({ tono: 'aviso', titulo: `${datos.titulo}: elegí la línea` })
    else if (marcados.length === 0 || avisos.length > 0)
      decir({ tono: 'aviso', titulo: `${datos.titulo}: revisá los avisos y confirmá` })
    else decir({ tono: 'bien', titulo: `${datos.titulo} leída: confirmá` })
  }

  /** Un tote o unipack: queda activo para cargar, y si trae algo por mover, se mueve. */
  async function procesarContenedor(datos: LecturaContenedor, codigo: string, origen: Origen) {
    const { idEstacion: est, nivel: enNivel } = ajustes.current
    let c = datos.contenedor
    if (enNivel && c.tipo === 'TOTE') c = { ...c, ubicacion: await ubicar(c, enNivel) }
    const activo = datos.aplicaAqui ? c : null
    fijarContenedor(activo)
    const donde = c.ubicacion ? ubicacionTexto(c.ubicacion) : null
    const adentro = datos.contenido.map((x) => `${x.codigoLine} (${conUnidad(x.cantidad, x.unidad)})`).join(', ')
    const hayQueMover = datos.items.some((i) => i.bultos.some((b) => b.preseleccionado && sePuedeMarcar('OP', b.nivel)))
    if (est && hayQueMover) {
      await mover({ tipo: 'OP', titulo: c.nombre, subtitulo: donde ?? '', items: datos.items }, codigo, origen, activo)
      return
    }
    setPendiente(null)
    decir({
      tono: 'bien',
      titulo: `${c.nombre}: ${datos.contenido.length === 0 ? 'vacío' : `${datos.contenido.length} bulto(s)`}`,
      detalle: [donde, adentro, datos.otraEmpresa > 0 ? `${datos.otraEmpresa} bulto(s) de la otra empresa` : null, activo ? 'Lo que leas ahora entra en él.' : null]
        .filter(Boolean)
        .join(' · '),
    })
  }

  /** Una línea de la planta: queda activa y lo que se lea ahora se le asigna. */
  function procesarLinea(datos: LecturaLinea) {
    soltar()
    const { linea: l, enProceso: e } = datos
    fijarLineaActiva(l)
    const { idEstacion: est, accion: acc } = ajustes.current
    const actual = estaciones.find((x) => x.idEstacion === est)
    const madre = actual?.idEstacionPadre ? estaciones.find((x) => x.idEstacion === actual.idEstacionPadre) : undefined
    const aplica = !!actual && (acc === 'SALIDA' ? actual.asignaLinea || !!madre?.asignaLinea : actual.usaLinea || !!madre?.usaLinea)
    const nombres = (f: (x: (typeof estaciones)[number]) => boolean) => estaciones.filter((x) => !x.idEstacionPadre && f(x)).map((x) => x.nombre).join(', ')
    const encabezado = [l.nombre, l.estilos.join(', ')].filter(Boolean).join(' · ')
    const carga = sumaTexto([
      { cantidad: e.piezas, unidad: 'pz' },
      { cantidad: e.yardas, unidad: 'yd' },
    ])
    decir({
      tono: actual && !aplica ? 'aviso' : 'bien',
      titulo: `Línea ${l.numero}${encabezado ? ` · ${encabezado}` : ''}`,
      detalle: [
        e.bultos > 0 ? `En proceso: ${e.bultos} bulto(s) de ${e.ordenes} OP (${carga}) · ${e.porEstacion.map((x) => `${x.estacion} ${x.bultos}`).join(', ')}` : 'Sin bultos en proceso',
        !actual
          ? `Elegí la estación: la línea se asigna al dar salida de ${nombres((x) => x.asignaLinea) || 'Supermercado'} o al dar ingreso a ${nombres((x) => x.usaLinea) || 'una estación de líneas'}.`
          : aplica
            ? 'Lo que leas ahora se le asigna a esta línea.'
            : `En ${actual.nombre} (${acc === 'SALIDA' ? 'salida' : 'ingreso'}) no se asigna línea: se hace al dar salida de ${nombres((x) => x.asignaLinea) || 'Supermercado'} o al dar ingreso a ${nombres((x) => x.usaLinea) || 'una estación de líneas'}.`,
      ].join(' · '),
    })
  }

  async function procesar(leido: string, origenLeido: Origen) {
    let codigo = leido.trim().toUpperCase()
    if (!codigo) return
    let origen = origenLeido
    // A mano se puede teclear solo el correlativo de la OP.
    if (/^\d{1,6}$/.test(codigo)) {
      codigo = normalizarCodigoCosteo(codigo, 'OP')
      origen = 'TECLEO'
    }
    // Sin estación, una OP dice dónde está.
    if (!ajustes.current.idEstacion && /^\d{2}OP\d{1,6}$/.test(codigo) && tienePermiso('produccion.mes.ver')) {
      navigate(`/produccion/seguimiento?op=${codigo}`)
      return
    }
    setOcupado(true)
    try {
      const { idEstacion: est, accion: acc, contenedor: activo, nivel: enNivel } = ajustes.current
      const datos = await mesApi.leer(codigo, est, acc, activo?.idContenedor)
      if (datos.tipo === 'ESTACION') {
        elegirEstacion(datos.estacion.idEstacion)
        decir({ tono: 'bien', titulo: `Estación: ${datos.estacion.nombre}` })
      } else if (datos.tipo === 'NIVEL') {
        soltar()
        // El tote y el nivel se pueden leer en cualquier orden.
        if (!enNivel && activo?.tipo === 'TOTE') await ubicar(activo, datos.nivel)
        else {
          fijarNivel(datos.nivel)
          decir({
            tono: 'bien',
            titulo: `${ubicacionTexto({ rack: datos.nivel.rack, nivel: datos.nivel.numero })}: leé el tote`,
            detalle: datos.totes.length ? `Ahí están: ${datos.totes.map((t) => `tote ${t.numero}`).join(', ')}` : 'El nivel está libre',
          })
        }
      } else if (datos.tipo === 'LINEA') procesarLinea(datos)
      else if (datos.tipo === 'CONTENEDOR') await procesarContenedor(datos, codigo, origen)
      else
        await mover(
          {
            tipo: datos.tipo,
            titulo: datos.orden.codigo,
            subtitulo: [datos.orden.cliente ?? 'Sin cliente', datos.orden.ordenCompra && `OC ${datos.orden.ordenCompra}`].filter(Boolean).join(' · '),
            items: datos.items,
          },
          codigo,
          origen,
          activo,
        )
    } catch (e) {
      soltar()
      decir({ tono: 'mal', titulo: codigo, detalle: e instanceof ApiError ? e.message : 'Sin conexión: volvé a leer.' })
    } finally {
      setOcupado(false)
    }
  }

  /** En orden: la segunda lectura espera a que termine la primera. */
  function encolar(leido: string, origen: Origen) {
    cola.current = cola.current.then(() => procesar(leido, origen))
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    const leido = texto
    if (!leido.trim()) return
    setTexto('')
    // Un lector escribe decenas de caracteres por segundo; una persona no.
    const porCaracter = (performance.now() - inicioTecleo.current) / leido.length
    const origen: Origen = leido.length >= 4 && porCaracter < 45 ? 'LECTOR' : 'TECLEO'
    encolar(leido, origen)
  }

  const elegidos = pendiente
    ? pendiente.datos.items.flatMap((item) =>
        item.bultos
          .filter((b) => pendiente.seleccion[claveBulto(item.idLinea, b.idBulto)]?.marcado)
          .map((b) => ({ item, b, cantidad: Number(pendiente.seleccion[claveBulto(item.idLinea, b.idBulto)].cantidad) })),
      )
    : []
  const cantidadesBien = elegidos.every((x) => Number.isInteger(x.cantidad) && x.cantidad >= 1 && x.cantidad <= x.b.cantidad)
  const conAvisos = elegidos.some((x) => x.b.nivel !== 'OK')
  const total = sumaTexto(elegidos.map((x) => ({ cantidad: Number.isFinite(x.cantidad) ? x.cantidad : 0, unidad: x.item.unidad })))
  const faltaMotivo = !!estacion?.requiereMotivo && motivo.trim().length < 3
  const faltaLinea = elegidos.some((x) => x.b.pideLinea && !pendiente?.lineas[x.item.idLinea])
  const impedimento = !estacion
    ? 'Elegí la estación'
    : faltaPlanta
      ? 'Elegí la planta'
      : faltaMotivo
        ? 'Escribí el motivo'
        : elegidos.length === 0
          ? 'Marcá al menos un ítem'
          : !cantidadesBien
            ? 'Revisá las cantidades'
            : faltaLinea
              ? 'Elegí la línea'
              : null

  async function confirmar() {
    if (!pendiente || impedimento || ocupado) return
    setOcupado(true)
    await registrar(
      pendiente,
      elegidos.map((x) => ({ idLinea: x.item.idLinea, idBulto: x.b.idBulto, cantidad: x.cantidad, idLineaPlanta: pendiente.lineas[x.item.idLinea] })),
      conAvisos || !!pendiente.pidioConfirmar,
      motivo,
      fueraDeEstilo(pendiente.datos, pendiente.lineas, lineaActiva).join(' · ') || null,
      fueraDeEstilo(pendiente.datos, pendiente.lineas, lineaActiva).length > 0,
    )
    setOcupado(false)
    enfocar()
  }

  /** Pone la línea a esos ítems; si era lo único que faltaba, registra. */
  async function elegirLinea(items: ItemParaMover[], id: number) {
    if (!pendiente || ocupado) return
    const nuevo: Pendiente = { ...pendiente, lineas: { ...pendiente.lineas, ...Object.fromEntries(items.map((i) => [i.idLinea, id])) } }
    setPendiente(nuevo)
    if (!nuevo.soloLinea || porElegirLinea(nuevo).some((g) => g.items.some((i) => !nuevo.lineas[i.idLinea]))) return
    setOcupado(true)
    const marcados = nuevo.datos.items.flatMap((item) =>
      item.bultos.filter((b) => nuevo.seleccion[claveBulto(item.idLinea, b.idBulto)]?.marcado).map((b) => ({ item, b })),
    )
    await registrar(
      nuevo,
      marcados.map(({ item, b }) => ({ idLinea: item.idLinea, idBulto: b.idBulto, cantidad: b.cantidad, idLineaPlanta: nuevo.lineas[item.idLinea] })),
      false,
      '',
      textoSinMover(nuevo),
    )
    setOcupado(false)
    enfocar()
  }

  const ultima = sesion.find((s) => !s.anulada)

  async function deshacer() {
    if (!ultima || ocupado) return
    setOcupado(true)
    try {
      await mesApi.anular(ultima.idLectura, 'Deshecha desde Escanear por quien la registró')
      setSesion((s) => s.map((x) => (x.idLectura === ultima.idLectura ? { ...x, anulada: true } : x)))
      soltar()
      decir({ tono: 'bien', titulo: 'Lectura deshecha', detalle: `${ultima.movimientos[0]?.codigoLine ?? ''} · ${ultima.estacion}` })
      queryClient.invalidateQueries({ queryKey: ['produccion', 'seguimiento'] })
    } catch (e) {
      decir({ tono: 'mal', titulo: 'No se pudo deshacer', detalle: e instanceof ApiError ? e.message : 'Sin conexión' })
    } finally {
      setOcupado(false)
      enfocar()
    }
  }

  const etiquetas = ultima?.etiquetas ?? []
  const padres = estaciones.filter((e) => !e.idEstacionPadre)

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-ink">Escanear</h1>
        <div className="flex flex-wrap gap-2">
          {tienePermiso('produccion.configurar') && (
            <Button variant="outline" size="sm" onClick={() => imprimirCarteles(todasLasEstaciones).catch(() => avisarError('No se pudieron generar los carteles'))}>
              <Printer /> Carteles de estación
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to="/produccion/seguimiento">Seguimiento de OP</Link>
          </Button>
        </div>
      </div>

      {errorCatalogos && <p className="text-sm text-red-600">No se pudo cargar el catálogo de estaciones.</p>}
      {sinEstaciones && (
        <p role="alert" className="rounded-lg border border-amber-500 bg-amber-50 p-3 text-sm text-ink">
          Todavía no tenés estaciones asignadas, así que no podés registrar. Pedile acceso a un administrador.
        </p>
      )}

      <div className="space-y-2 rounded-xl border border-border bg-card p-3">
        <label className="block text-xs font-semibold text-ink-muted" htmlFor="mes-estacion">
          Estación
        </label>
        <select
          id="mes-estacion"
          value={idEstacion ?? ''}
          onChange={(e) => {
            elegirEstacion(Number(e.target.value) || null)
            enfocar()
          }}
          className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base font-semibold text-ink"
        >
          <option value="">Elegí o escaneá la estación…</option>
          {padres.map((p) => {
            const hijas = estaciones.filter((h) => h.idEstacionPadre === p.idEstacion)
            return hijas.length === 0 ? (
              <option key={p.idEstacion} value={p.idEstacion}>
                {p.nombre}
              </option>
            ) : (
              <optgroup key={p.idEstacion} label={p.nombre}>
                <option value={p.idEstacion}>{p.nombre}</option>
                {hijas.map((h) => (
                  <option key={h.idEstacion} value={h.idEstacion}>
                    {h.nombre}
                  </option>
                ))}
              </optgroup>
            )
          })}
        </select>
        <div className="flex flex-wrap gap-2">
          <div className="flex min-w-[200px] flex-1 gap-1" role="group" aria-label="Acción">
            {(['INGRESO', 'SALIDA'] as const).map((a) => (
              <Button key={a} variant={accion === a ? 'default' : 'outline'} aria-pressed={accion === a} className="h-11 flex-1 text-base" onClick={() => elegirAccion(a)}>
                {a === 'INGRESO' ? 'Ingreso' : 'Salida'}
              </Button>
            ))}
          </div>
          {areas.length > 0 && (
            <div className={cn('flex gap-1 rounded-lg', faltaPlanta && 'ring-2 ring-amber-500')} role="group" aria-label="Planta">
              {areas.map((a) => (
                <Button key={a.idArea} variant={idArea === a.idArea ? 'default' : 'outline'} aria-pressed={idArea === a.idArea} title={a.nombre} className="h-11 min-w-16 text-base" onClick={() => elegirPlanta(a.idArea)}>
                  {a.codigo}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>

      <form onSubmit={enviar} className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <ScanLine className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-faint" />
          <Input
            ref={campo}
            value={texto}
            onChange={(e) => {
              if (!texto) inicioTecleo.current = performance.now()
              setTexto(e.target.value)
            }}
            inputMode={teclado ? 'text' : 'none'}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            aria-label="Código leído"
            placeholder="QR u OP"
            className="h-12 pl-11 font-mono text-lg"
          />
        </div>
        <Button
          type="button"
          variant={teclado ? 'default' : 'outline'}
          aria-pressed={teclado}
          aria-label="Teclado en pantalla"
          className="size-12"
          onClick={() => {
            setTeclado((v) => !v)
            campo.current?.blur()
            setTimeout(enfocar, 50)
          }}
        >
          <Keyboard className="size-5" />
        </Button>
        {texto.trim() ? (
          <Button key="leer" type="submit" className="h-12 px-4">
            Leer
          </Button>
        ) : (
          <BotonCamara
            key="camara"
            onLeido={(leido) => encolar(leido, 'CAMARA')}
            onFallo={(detalle) => decir({ tono: 'mal', titulo: 'No se leyó el QR', detalle })}
          />
        )}
      </form>
      <label className="flex items-center gap-2 text-sm text-ink-muted">
        <Checkbox checked={revisar} onCheckedChange={(v) => elegirRevisar(v === true)} />
        Revisar antes de registrar (para mover solo una parte)
      </label>
      {tactil && (
        <p className="text-xs text-ink-faint">
          Tocá <b>Cámara</b> para leer un QR (estación, OP, bulto, línea, tote, unipack o rollo). Para escribir la OP, tocá el ícono del teclado.
        </p>
      )}

      {contenedor && (
        <div className="flex items-center gap-2 rounded-xl border-2 border-accent-brand bg-accent-brand-soft p-3">
          <Package className="size-5 shrink-0 text-accent-brand-strong" aria-hidden />
          <div className="min-w-0 flex-1 text-sm text-ink">
            <b>Cargando en {contenedor.nombre}</b>
            {contenedor.ubicacion && ` · ${ubicacionTexto(contenedor.ubicacion)}`}
          </div>
          <Button variant="outline" size="sm" onClick={() => { fijarContenedor(null); enfocar() }}>
            <X /> Soltar
          </Button>
        </div>
      )}
      {lineaActiva && (
        <div className="flex items-center gap-2 rounded-xl border-2 border-accent-brand bg-accent-brand-soft p-3">
          <Factory className="size-5 shrink-0 text-accent-brand-strong" aria-hidden />
          <div className="min-w-0 flex-1 text-sm text-ink">
            <b>Asignando a la línea {lineaActiva.numero}</b>
            {lineaActiva.estilos.length > 0 && ` · ${lineaActiva.estilos.join(', ')}`}
          </div>
          <Button variant="outline" size="sm" onClick={() => { fijarLineaActiva(null); enfocar() }}>
            <X /> Soltar
          </Button>
        </div>
      )}
      {nivel && (
        <div className="flex items-center gap-2 rounded-xl border-2 border-dashed border-accent-brand p-3">
          <div className="min-w-0 flex-1 text-sm text-ink">
            <b>{ubicacionTexto({ rack: nivel.rack, nivel: nivel.numero })}</b>: leé el tote que va ahí
          </div>
          <Button variant="outline" size="sm" onClick={() => { fijarNivel(null); enfocar() }}>
            Cancelar
          </Button>
        </div>
      )}

      <div aria-live="assertive">
        {ocupado ? (
          <div className="rounded-xl border-2 border-border bg-card p-3 text-sm text-ink-muted">Procesando…</div>
        ) : (
          mensaje && (
            <div className={cn('rounded-xl border-2 p-3', TONOS[mensaje.tono])}>
              <div className="text-base font-bold break-words text-ink">{mensaje.titulo}</div>
              {mensaje.detalle && <div className="mt-0.5 text-sm break-words text-ink">{mensaje.detalle}</div>}
              {mensaje.idLectura && mensaje.idLectura === ultima?.idLectura && (
                <Button variant="outline" className="mt-2 h-12 w-full text-base" onClick={deshacer}>
                  <Undo2 /> Deshacer
                </Button>
              )}
            </div>
          )
        )}
      </div>

      {pendiente && (
        <section className="space-y-2">
          <div className="text-sm text-ink-muted">
            <b className="text-ink">{pendiente.datos.titulo}</b>
            {pendiente.datos.subtitulo && ` · ${pendiente.datos.subtitulo}`}
          </div>
          {porElegirLinea(pendiente).map((g) => {
            const elegida = g.items.every((i) => pendiente.lineas[i.idLinea] === pendiente.lineas[g.items[0].idLinea]) ? pendiente.lineas[g.items[0].idLinea] : undefined
            return (
              <div key={`${g.estilo}|${g.opciones.join()}`} className="rounded-xl border-2 border-amber-500 bg-amber-500/10 p-3">
                <div className="mb-2 text-sm text-ink">
                  <b>{g.estilo}</b>
                  {deportesDe(g.items)}: ¿a qué línea? <span className="text-ink-muted">({g.items.map((i) => i.codigoLine).join(', ')})</span>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {g.opciones.map((id) => {
                    const l = lineas.find((x) => x.idLineaPlanta === id)
                    return (
                      <Button
                        key={id}
                        variant={elegida === id ? 'default' : 'outline'}
                        aria-pressed={elegida === id}
                        aria-label={`Línea ${l?.numero}`}
                        title={l?.nombre ?? undefined}
                        className="h-14 text-xl font-bold"
                        disabled={ocupado}
                        onClick={() => elegirLinea(g.items, id)}
                      >
                        {l?.numero}
                      </Button>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {pendiente.datos.items.map((item) => (
            <TarjetaItem
              key={item.idLinea}
              item={item}
              tipo={pendiente.datos.tipo}
              seleccion={pendiente.seleccion}
              onCambiar={(clave, valor) =>
                setPendiente((p) => p && { ...p, soloLinea: false, seleccion: { ...p.seleccion, [clave]: valor } })
              }
              lineas={lineas}
              idLinea={pendiente.lineas[item.idLinea]}
              onLinea={(id) => elegirLinea([item], id)}
            />
          ))}
          {estacion?.requiereMotivo && (
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} inputMode="text" maxLength={300} placeholder={`Motivo de ${estacion.nombre} (obligatorio)`} aria-label="Motivo" className="h-11" />
          )}
          <div className="sticky bottom-0 z-10 flex gap-2 border-t border-border bg-surface-paper py-2">
            <Button variant="outline" className="h-12" onClick={() => { soltar(); setMensaje(null); enfocar() }} disabled={ocupado}>
              Cancelar
            </Button>
            <Button
              className={cn('h-12 min-w-0 flex-1 text-base whitespace-normal', conAvisos && !impedimento && 'bg-amber-600 text-white hover:bg-amber-700')}
              disabled={!!impedimento || ocupado}
              onClick={confirmar}
            >
              {impedimento ?? `${conAvisos ? 'Confirmar con avisos' : 'Confirmar'} (${total})`}
            </Button>
          </div>
        </section>
      )}

      {etiquetas.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-accent-brand bg-accent-brand-soft p-3">
          <div className="text-sm text-ink">
            Se separó {etiquetas.map((e) => `${e.codigo} (${conUnidad(e.cantidad, e.unidad)})`).join(', ')}: pegale la etiqueta.
          </div>
          <Button onClick={() => imprimirEtiquetas(etiquetas).catch(() => avisarError('No se pudo generar la etiqueta'))}>
            <Printer /> Imprimir etiqueta
          </Button>
        </div>
      )}

      {sesion.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">
              En esta sesión: {sesion.filter((s) => !s.anulada).length} lectura(s)
            </h2>
            <Button variant="outline" size="sm" onClick={deshacer} disabled={!ultima || ocupado}>
              <Undo2 /> Deshacer la última
            </Button>
          </div>
          <ul className="divide-y divide-border text-sm">
            {sesion.map((s) => (
              <li key={s.idLectura} className={cn('flex flex-wrap items-baseline gap-x-2 py-1.5', s.anulada && 'text-ink-faint line-through')}>
                <span className="font-mono text-xs">{s.hora}</span>
                <b>{verbo(s)}</b>
                <span>{s.estacion}</span>
                <span className="min-w-0 flex-1 text-ink-muted">
                  {s.movimientos.filter((m) => m.tipo !== 'SEPARACION').map((m) => `${m.codigoLine} (${conUnidad(m.cantidad, m.unidad)})`).join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
