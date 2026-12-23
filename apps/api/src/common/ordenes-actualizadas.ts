/**
 * Reglas del reporte «Órdenes actualizadas» por planificación: cómo se reparten
 * los ítems en hojas (deporte) y secciones, cómo se resume el despacho de una
 * OP y cómo se nombran las hojas del libro.
 *
 * Es el libro que Luis armaba a mano con el «reporte WIP» del SAC: una hoja por
 * deporte, y dentro secciones con título («BASKETBALL BASELINE SHORT») que solo
 * muestran las tallas que traen cantidad. Todo acá es PURO — el servicio
 * consulta y el armado del Excel solo pinta lo que sale de estas funciones.
 */
import { separarCantidad } from './cantidad-linea';

export const SIN_DEPORTE = 'SIN DEPORTE';
export const SIN_ESTILO = 'SIN ESTILO';

export interface TallaItem {
  talla: string;
  /** `recetas.tallas.orden`: así salen las columnas, no alfabéticas. */
  orden: number;
  cantidad: number;
}

/** Un ítem (línea de producción) ya resuelto, listo para repartir. */
export interface ItemReporte {
  op: string;
  cliente: string | null;
  /** Código de producto: es lo que Luis llama «Item». */
  item: string;
  descripcion: string;
  deporte: string | null;
  estilo: string | null;
  /** Sección de reparto del producto; null = se usa el estilo. */
  seccion: string | null;
  tallas: TallaItem[];
}

/** Lo que se sabe del despacho de una OP dentro de la planificación. */
export interface DespachoOp {
  /** yyyy-mm-dd, distintas y ordenadas. */
  fechas: string[];
  /** Ítems de material de la OP que todavía no salen de bodega. */
  pendientes: number;
  items: number;
  salidas: string[];
}

export interface TallaColumna {
  nombre: string;
  orden: number;
}

export interface OpEnSeccion {
  op: string;
  piezas: number;
  yardas: number;
}

export interface SeccionReporte {
  titulo: string;
  tallas: TallaColumna[];
  filas: ItemReporte[];
  /** Suma por talla (clave = nombre de la talla). */
  porTalla: Record<string, number>;
  /** Prendas: no incluye las yardas de un servicio. */
  piezas: number;
  yardas: number;
  /** OP distintas de la sección, en orden de aparición. */
  ops: OpEnSeccion[];
}

export interface HojaReporte {
  deporte: string;
  secciones: SeccionReporte[];
}

const texto = (v: string | null | undefined) => (v ?? '').trim();

/** Deporte en MAYÚSCULAS; vacío = «SIN DEPORTE». */
export function nombreDeporte(i: Pick<ItemReporte, 'deporte'>): string {
  return texto(i.deporte).replace(/\s+/g, ' ').toUpperCase() || SIN_DEPORTE;
}

/**
 * Título de la sección: la sección de reparto del producto; si no tiene, su
 * estilo; si tampoco, «SIN ESTILO».
 */
export function tituloSeccion(
  i: Pick<ItemReporte, 'seccion' | 'estilo'>,
): string {
  return (
    texto(i.seccion).replace(/\s+/g, ' ').toUpperCase() ||
    texto(i.estilo).replace(/\s+/g, ' ').toUpperCase() ||
    SIN_ESTILO
  );
}

/** Piezas (prendas) y yardas (servicio) de un ítem. */
export function cantidadesDeItem(i: Pick<ItemReporte, 'tallas'>): {
  piezas: number;
  yardas: number;
} {
  return separarCantidad(
    i.tallas.map((t) => ({ talla: t.talla, cantidad: t.cantidad })),
  );
}

/**
 * Reparte los ítems en hojas (deporte) y secciones. Las hojas y las secciones
 * salen en orden alfabético (determinista); las filas conservan el orden con el
 * que llegaron (OP y luego Item). Las columnas de talla de cada sección son
 * solo las que traen cantidad ahí, en el orden del catálogo.
 */
export function agruparReporte(items: ItemReporte[]): HojaReporte[] {
  const hojas = new Map<string, Map<string, ItemReporte[]>>();
  for (const it of items) {
    const d = nombreDeporte(it);
    const s = tituloSeccion(it);
    if (!hojas.has(d)) hojas.set(d, new Map());
    const secciones = hojas.get(d)!;
    if (!secciones.has(s)) secciones.set(s, []);
    secciones.get(s)!.push(it);
  }
  const cmp = (a: string, b: string) => a.localeCompare(b, 'es');
  return [...hojas.entries()]
    .sort(([a], [b]) => cmp(a, b))
    .map(([deporte, secs]) => ({
      deporte,
      secciones: [...secs.entries()]
        .sort(([a], [b]) => cmp(a, b))
        .map(([titulo, filas]) => armarSeccion(titulo, filas)),
    }));
}

function armarSeccion(titulo: string, filas: ItemReporte[]): SeccionReporte {
  const orden = new Map<string, number>();
  const porTalla: Record<string, number> = {};
  const ops = new Map<string, OpEnSeccion>();
  let piezas = 0;
  let yardas = 0;
  for (const f of filas) {
    for (const t of f.tallas) {
      if (!(t.cantidad > 0)) continue;
      orden.set(t.talla, t.orden);
      porTalla[t.talla] = (porTalla[t.talla] ?? 0) + t.cantidad;
    }
    const c = cantidadesDeItem(f);
    piezas += c.piezas;
    yardas += c.yardas;
    const o = ops.get(f.op) ?? { op: f.op, piezas: 0, yardas: 0 };
    o.piezas += c.piezas;
    o.yardas += c.yardas;
    ops.set(f.op, o);
  }
  const tallas = [...orden.entries()]
    .map(([nombre, o]) => ({ nombre, orden: o }))
    .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  return {
    titulo,
    tallas,
    filas,
    porTalla,
    piezas,
    yardas,
    ops: [...ops.values()],
  };
}

/** Tallas con cantidad en cualquiera de los ítems, en el orden del catálogo. */
export function tallasPresentes(items: ItemReporte[]): TallaColumna[] {
  return armarSeccion('', items).tallas;
}

/**
 * Título de una sección en la hoja ENTREGAS: ahí no hay una hoja por deporte
 * que lo diga, así que se antepone el deporte salvo que el título ya lo lleve
 * («BASKETBALL BASELINE SHORT» ya dice Basketball; «JERSEY» no dice Football).
 */
export function tituloEntregas(deporte: string, titulo: string): string {
  if (deporte === SIN_DEPORTE) return titulo;
  return titulo.includes(deporte) ? titulo : `${deporte} · ${titulo}`;
}

// ── Fechas y despacho ───────────────────────────────────────────────────────

/** yyyy-mm-dd → dd/mm/yyyy. Cualquier otra cosa se devuelve igual. */
export function formatearFecha(f: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : f;
}

/** Une fechas distintas: «a», «a y b», «a, b y c» o «del a al b» si son muchas. */
export function textoFechas(fechas: string[]): string {
  const f = [...new Set(fechas)].sort().map(formatearFecha);
  if (f.length === 0) return '';
  if (f.length === 1) return f[0];
  if (f.length === 2) return `${f[0]} y ${f[1]}`;
  if (f.length === 3) return `${f[0]}, ${f[1]} y ${f[2]}`;
  return `del ${f[0]} al ${f[f.length - 1]} (${f.length} fechas)`;
}

/**
 * Despacho de una OP, en una celda:
 *  - nada despachado         → «Pendiente»
 *  - todo despachado         → la fecha («05/12/2026») o las fechas
 *  - despachado a medias     → «05/12/2026 · 2 pendientes»
 * Una OP sin ítems de material no tiene despacho que contar: «—».
 */
export function textoDespacho(d: DespachoOp | null | undefined): string {
  if (!d || d.items === 0) return '—';
  const fechas = textoFechas(d.fechas);
  if (d.pendientes === 0) return fechas || '—';
  if (!fechas) return 'Pendiente';
  return `${fechas} · ${d.pendientes} pendiente${d.pendientes === 1 ? '' : 's'}`;
}

/** Despacho de varias OP juntas (el encabezado de una hoja o del libro). */
export function combinarDespachos(ds: (DespachoOp | undefined)[]): DespachoOp {
  const fechas = new Set<string>();
  const salidas = new Set<string>();
  let pendientes = 0;
  let items = 0;
  for (const d of ds) {
    if (!d) continue;
    d.fechas.forEach((f) => fechas.add(f));
    d.salidas.forEach((s) => salidas.add(s));
    pendientes += d.pendientes;
    items += d.items;
  }
  return {
    fechas: [...fechas].sort(),
    pendientes,
    items,
    salidas: [...salidas].sort(),
  };
}

/**
 * Línea de encabezado de una hoja:
 * «Planificación 26P0000298 · Fecha del planificador 05/12/2026 · Despacho
 *  05/12/2026 (3 ítems de material pendientes)».
 */
export function lineaEncabezado(
  planificacion: string,
  fechasPlanificador: string[],
  despacho: DespachoOp,
): string {
  const partes = [`Planificación ${planificacion}`];
  const fp = textoFechas(fechasPlanificador);
  if (fp) partes.push(`Fecha del planificador ${fp}`);
  const fechas = textoFechas(despacho.fechas);
  let d = fechas
    ? `Despacho ${fechas}`
    : despacho.items > 0
      ? 'Despacho pendiente'
      : '';
  if (d && fechas && despacho.pendientes > 0)
    d += ` (${despacho.pendientes} ítem${despacho.pendientes === 1 ? '' : 's'} de material pendiente${despacho.pendientes === 1 ? '' : 's'})`;
  if (d) partes.push(d);
  return partes.join(' · ');
}

// ── Nombres ─────────────────────────────────────────────────────────────────

const INVALIDOS_HOJA = /[[\]:*?/\\]/g;

/**
 * Nombre de hoja válido para Excel: sin `[ ] : * ? / \`, máximo 31 caracteres y
 * único sin distinguir mayúsculas dentro del libro (`usados` se actualiza).
 */
export function nombreHojaSeguro(nombre: string, usados: Set<string>): string {
  const limpio =
    nombre.replace(INVALIDOS_HOJA, ' ').replace(/\s+/g, ' ').trim() || 'HOJA';
  let candidato = limpio.slice(0, 31).trim();
  let n = 2;
  while (usados.has(candidato.toLowerCase())) {
    const sufijo = ` (${n++})`;
    candidato = limpio.slice(0, 31 - sufijo.length).trim() + sufijo;
  }
  usados.add(candidato.toLowerCase());
  return candidato;
}

/** `26P0000298` → `298`; si no tiene la forma esperada, el código entero. */
export function correlativoPlanificacion(codigo: string): string {
  const m = /^\d{2}P0*(\d+)$/i.exec(codigo.trim());
  return m ? m[1] : codigo.trim();
}

/** Nombre del archivo: `ORDENES ACTUALIZADAS PLANI # 298.xlsx`. */
export function nombreArchivo(planificacion: string): string {
  return `ORDENES ACTUALIZADAS PLANI # ${correlativoPlanificacion(planificacion)}.xlsx`.replace(
    /[\\/:*?"<>|]/g,
    '-',
  );
}
