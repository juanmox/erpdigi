import { textoClienteSheetsDeOrden } from '../../common/cliente-sheets';
import {
  formatearFechaSheets,
  GoogleSheetsService,
} from '../../common/google-sheets/google-sheets.service';
import {
  comentarioParaSheets,
  etiquetaItem,
  resumirMaterialesParaSheets,
} from '../../common/prendas-texto';
import type { PrismaService } from '../../prisma/prisma.service';

/** Lo mínimo de una reposición que el espejo necesita. */
export interface ReposicionParaEspejo {
  fecha: Date;
  idOrdenProduccion: number;
  ordenProduccion: { codigo: string };
  codigoRepo: string;
  bodegaSac: string | null;
  calandra: { codigo: string } | null;
  /** Planta de origen (DT1 / DT2); null en las anteriores al campo y en empresas sin áreas. */
  area: { codigo: string } | null;
  comentario: string | null;
  /**
   * Los materiales que la reposición lleva además de la tela (una requisición mixta). La
   * hoja no tiene columnas de material: van dentro del comentario de la primera fila.
   */
  reposicionInsumos?: {
    cantidad: unknown;
    insumo: {
      codigo: string;
      descripcion: string;
      unidad: { nombre: string };
    };
  }[];
  /** Los defectos (1..N): cada uno con su departamento, responsable y consumo propio. */
  defectos: {
    idReposicionDefecto: number;
    defecto: { nombre: string };
    departamento: { nombre: string };
    empleado: { nombres: string } | null;
    yardasPapel: unknown;
    yardasTela: unknown;
    insumoTela: { descripcion: string } | null;
    impresora: { codigo: string } | null;
    tipoPapel: { nombre: string } | null;
    montajeRollo: {
      rolloPapel: {
        secuencia: number;
        facturaPapel: { numeroFactura: string; totalRollos: number };
      };
    } | null;
  }[];
  prendas: {
    idReposicionDefecto: number;
    producto: { codigo: string };
    lineaProduccion?: { codigoLine: string } | null;
    talla: { nombre: string };
    pieza: { nombre: string };
    cantidad: number;
  }[];
}

/** El NRollo de un defecto, con el formato de `costeo.v_rollo_codigo`. */
function nrolloDe(d: ReposicionParaEspejo['defectos'][number]) {
  const rollo = d.montajeRollo?.rolloPapel;
  return rollo
    ? `${rollo.facturaPapel.numeroFactura}-${rollo.facturaPapel.totalRollos}-${rollo.secuencia}`
    : '';
}

/**
 * Espejo hacia los dos Google Sheets legacy que todavía alimentan Data Studio.
 *
 * Se dispara cuando el papel SALE DEL ROLLO: al autorizar si el consumo ya estaba
 * asignado y había rollo, o al asignarlo si faltaba. La FECHA sigue siendo la de la
 * reposición (como siempre); el NRollo es el resuelto al descontar.
 *
 * "Registro": UNA FILA POR DEFECTO, todas con el mismo No. REPO y la misma OP, y cada
 * una con SU departamento, responsable, defecto, tela, impresora, rollo y yardas. Así
 * las sumas en Data Studio salen bien y el total de la reposición sigue cuadrando (es la
 * suma de sus filas). El comentario va solo en la primera fila.
 * "Datos": UNA fila por rollo usado, con la suma de su papel (con una sola impresora,
 * como siempre, es una fila; esa hoja no tiene columna de defecto).
 *
 * Nunca bloquea ni puede fallar el guardado: `GoogleSheetsService` no lanza.
 */
export async function espejarReposicionEnSheets(
  prisma: PrismaService,
  googleSheets: GoogleSheetsService,
  detalle: ReposicionParaEspejo,
) {
  const fechaTexto = formatearFechaSheets(detalle.fecha);
  // "<subcliente o cliente> - <deporte>" de los productos de la ORDEN: la
  // reposición todavía es de toda la OP. Ver common/cliente-sheets.ts.
  const cliente = await textoClienteSheetsDeOrden(
    prisma,
    detalle.idOrdenProduccion,
  );

  // Hoja "Registro" (libro Repos) — réplica de guardarRepo()/hojasRepos.appendRow() del
  // Código.gs legacy, más la columna P "Comentario" (a pedido del usuario, solo en este
  // libro): el comentario del ERP y, a continuación, las piezas repuestas DE ESE DEFECTO
  // ("Piezas: BSNS-VB-0003W (7013425919-4) S×6 MANGA IZQ"), y la Q "AREA" (DT1 / DT2).
  // ⚠️ La hoja necesita el encabezado "AREA" en la columna Q; sin él el dato igual se escribe,
  // pero Data Studio no sabe cómo llamarlo.
  const materiales = resumirMaterialesParaSheets(
    (detalle.reposicionInsumos ?? []).map((m) => ({
      codigo: m.insumo.codigo,
      descripcion: m.insumo.descripcion,
      cantidad: Number(m.cantidad),
      unidad: m.insumo.unidad.nombre,
    })),
  );
  const filasRegistro = detalle.defectos.map((d, i) => [
    fechaTexto,
    detalle.ordenProduccion.codigo,
    detalle.codigoRepo,
    d.departamento.nombre,
    d.empleado?.nombres ?? 'Sin responsable',
    d.defecto.nombre,
    detalle.bodegaSac ?? '',
    Number(d.yardasPapel),
    d.tipoPapel?.nombre ?? '',
    d.insumoTela?.descripcion ?? '',
    Number(d.yardasTela),
    cliente,
    d.impresora?.codigo ?? '',
    detalle.calandra?.codigo ?? '',
    nrolloDe(d),
    comentarioParaSheets(
      i === 0 ? detalle.comentario : null,
      detalle.prendas
        .filter((p) => p.idReposicionDefecto === d.idReposicionDefecto)
        .map((p) => ({
          producto: etiquetaItem(
            p.producto.codigo,
            p.lineaProduccion?.codigoLine,
          ),
          talla: p.talla.nombre,
          pieza: p.pieza.nombre,
          cantidad: p.cantidad,
        })),
      // Los materiales de la reposición, una sola vez (en la primera fila).
      i === 0 ? materiales : null,
    ),
    // Columna Q "AREA" (planta de origen: DT1 / DT2), AL FINAL como la P "Comentario": no
    // corre ninguna de las columnas que ya leen los Dashboards. Vacía si no hay área. Solo en
    // "Registro": "Datos" no tiene columna para esto (mismo criterio que el comentario).
    detalle.area?.codigo ?? '',
  ]);

  // Hoja "Datos" (libro ConsumosFinal DIGITEXSA, compartido con Forma 2) —
  // mismas columnas que hojaCostos.appendRow() del Código.gs legacy; una
  // reposición solo llena las de papel, el resto queda en blanco (nunca
  // se manda tela ahí, igual que el legacy).
  const porRollo = new Map<
    string,
    { impresora: string; tipoPapel: string; nrollo: string; yardas: number }
  >();
  for (const d of detalle.defectos) {
    if (Number(d.yardasPapel) <= 0) continue;
    const nrollo = nrolloDe(d);
    const impresora = d.impresora?.codigo ?? '';
    const clave = `${impresora}|${nrollo}`;
    const g = porRollo.get(clave) ?? {
      impresora,
      tipoPapel: d.tipoPapel?.nombre ?? '',
      nrollo,
      yardas: 0,
    };
    g.yardas = Math.round((g.yardas + Number(d.yardasPapel)) * 10_000) / 10_000;
    porRollo.set(clave, g);
  }
  const filasDatos = [...porRollo.values()].map((g) => [
    fechaTexto,
    '',
    detalle.ordenProduccion.codigo,
    detalle.codigoRepo,
    cliente,
    g.impresora,
    '',
    g.tipoPapel,
    '',
    '',
    '',
    '',
    g.yardas,
    '',
    g.nrollo,
  ]);

  await Promise.all([
    googleSheets.agregarFilas(
      process.env.GOOGLE_SHEETS_ID_REGISTRO,
      'Registro',
      filasRegistro,
    ),
    googleSheets.agregarFilas(
      process.env.GOOGLE_SHEETS_ID_CONSUMOS,
      'Datos',
      filasDatos,
    ),
  ]);
}
