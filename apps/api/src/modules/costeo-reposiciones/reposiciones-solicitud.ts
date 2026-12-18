import { resumirMaterialesParaSheets } from '../../common/prendas-texto';
import {
  type CeldaHoja,
  serieDeDia,
  serieDeHora,
} from '../../common/google-sheets/google-sheets.service';

/**
 * Las filas de la hoja "Solicitudes repo Digitexsa" (FR-RE-0002): UNA POR DEFECTO.
 *
 * La columna A es una fórmula de la hoja y no se escribe: estas filas van de la B a la Y.
 * El consumo de tela (U), el nombre de la tela (V) y la impresora (W) van separados; las
 * filas tecleadas a mano de antes los tenían juntos en U y la impresora en V.
 * Las columnas J, M e I son listas estrictas allá; se traducen con las equivalencias y,
 * si falta alguna, se escribe el nombre del ERP en mayúsculas (la hoja la marca en rojo,
 * que es la señal de que falta esa equivalencia).
 */

export const HOJA_SOLICITUDES = 'Solicitudes repo Digitexsa';
/** Lo que se pone en "ESTATUS": al escribirse, el consumo ya está montado. */
export const ESTATUS_SOLICITUD = 'Montado';

export type TipoEquivalencia = 'DEFECTO' | 'DEPARTAMENTO' | 'PRENDA';
export type Equivalencias = Map<string, string>;

/** Sin distinguir mayúsculas: el estilo "Jersey" y "JERSEY" son la misma prenda. */
export const claveEquivalencia = (tipo: TipoEquivalencia, clave: string) =>
  `${tipo}|${clave.trim().toUpperCase()}`;

/** Lo mínimo de una reposición que la hoja necesita. */
export interface ReposicionParaSolicitud {
  fecha: Date;
  fechaExportacion: Date | null;
  prioridadDespacho: string | null;
  solicitante: string | null;
  comentario: string | null;
  /** Materiales que lleva además de la tela: se anotan en COMENTARIOS (columna Y). */
  reposicionInsumos?: {
    cantidad: unknown;
    insumo: {
      codigo: string;
      descripcion: string;
      unidad: { nombre: string };
    };
  }[];
  ordenProduccion: { correlativo: number };
  defectos: {
    idReposicionDefecto: number;
    yardasTela: unknown;
    defecto: { nombre: string };
    departamento: { nombre: string };
    empleado: { nombres: string } | null;
    insumoTela: { descripcion: string } | null;
    impresora: { codigo: string } | null;
  }[];
  prendas: {
    idReposicionDefecto: number;
    lineaProduccion: { codigoLine: string } | null;
    producto: { deporte: string | null; estilo: { nombre: string } | null };
    talla: { nombre: string };
    pieza: { nombre: string };
    cantidad: number;
  }[];
}

/** El número del ítem: el sufijo `-n`; el formato viejo sin sufijo es el primero. */
export function numeroDeItem(codigoLine: string): number {
  const m = /-(\d{1,3})$/.exec(codigoLine);
  return m ? Number(m[1]) : 1;
}

/** "36138-1, 2": el correlativo de la OP y los ítems de ese defecto. */
export function textoOp(correlativo: number, codigosLine: string[]): string {
  const items = [...new Set(codigosLine.map(numeroDeItem))].sort(
    (a, b) => a - b,
  );
  return items.length > 0
    ? `${correlativo}-${items.join(', ')}`
    : String(correlativo);
}

/** El lado que dicen los nombres de las piezas, o "---". */
export function textoLado(piezas: string[]): string {
  const lados: string[] = [];
  if (piezas.some((p) => /\bIZQ/i.test(p))) lados.push('IZQ');
  if (piezas.some((p) => /\bDER/i.test(p))) lados.push('DER');
  return lados.join(' / ') || '---';
}

export function filasSolicitud(
  r: ReposicionParaSolicitud,
  equivalencias: Equivalencias,
): CeldaHoja[][] {
  const traducir = (
    tipo: TipoEquivalencia,
    clave: string,
    sinEquivalencia: string,
  ) => equivalencias.get(claveEquivalencia(tipo, clave)) ?? sinEquivalencia;

  // La reposición se registró en hora de Guatemala (UTC-6, sin horario de verano).
  const local = new Date(r.fecha.getTime() - 6 * 3_600_000);
  const dia = (d: Date) =>
    serieDeDia(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());

  // Los materiales de una reposición mixta van una sola vez, en la fila del primer defecto.
  const materiales = resumirMaterialesParaSheets(
    (r.reposicionInsumos ?? []).map((m) => ({
      codigo: m.insumo.codigo,
      descripcion: m.insumo.descripcion,
      cantidad: Number(m.cantidad),
      unidad: m.insumo.unidad.nombre,
    })),
  );

  return r.defectos.map((d, i) => {
    const prendas = r.prendas.filter(
      (p) => p.idReposicionDefecto === d.idReposicionDefecto,
    );
    const producto = prendas[0]?.producto;
    const deporte = producto?.deporte ?? '';
    const estilo = producto?.estilo?.nombre ?? '';
    const prenda = producto
      ? traducir(
          'PRENDA',
          `${deporte}|${estilo}`,
          `${deporte} ${estilo}`.trim().toUpperCase(),
        )
      : '';
    return [
      r.fechaExportacion ? dia(r.fechaExportacion) : null, // B
      serieDeHora(local.getUTCHours(), local.getUTCMinutes()), // C
      r.solicitante, // D
      ESTATUS_SOLICITUD, // E
      dia(local), // F
      r.prioridadDespacho, // G
      textoOp(
        r.ordenProduccion.correlativo,
        prendas.flatMap((p) => p.lineaProduccion?.codigoLine ?? []),
      ), // H
      prenda, // I
      traducir(
        'DEPARTAMENTO',
        d.departamento.nombre,
        d.departamento.nombre.toUpperCase(),
      ), // J
      prendas
        .map((p) => `${p.cantidad} ${p.pieza.nombre} TALLA ${p.talla.nombre}`)
        .join(' / '), // K
      textoLado(prendas.map((p) => p.pieza.nombre)), // L
      traducir('DEFECTO', d.defecto.nombre, d.defecto.nombre.toUpperCase()), // M
      prendas.reduce((a, p) => a + p.cantidad, 0) || null, // N
      '--', // O: el número va en el comentario
      '--', // P: el color va en el comentario
      d.empleado?.nombres ?? null, // Q
      null, // R
      null, // S
      null, // T
      d.insumoTela ? Number(d.yardasTela) : null, // U: consumo de tela, como número
      d.insumoTela?.descripcion ?? null, // V: la tela, con su nombre registrado
      d.impresora?.codigo.replace(/\s+/g, '') ?? null, // W: impresora
      null, // X
      [
        r.comentario?.trim(),
        i === 0 && materiales ? `Materiales: ${materiales}` : '',
      ]
        .filter((t) => t)
        .join(' | ') || null, // Y
    ];
  });
}
