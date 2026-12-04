import { textoClienteSheetsDeOrden } from '../../common/cliente-sheets';
import {
  formatearFechaSheets,
  GoogleSheetsService,
} from '../../common/google-sheets/google-sheets.service';
import { comentarioParaSheets, etiquetaItem } from '../../common/prendas-texto';
import type { PrismaService } from '../../prisma/prisma.service';

/** Lo mínimo de una reposición que el espejo necesita. */
export interface ReposicionParaEspejo {
  fecha: Date;
  idOrdenProduccion: number;
  ordenProduccion: { codigo: string };
  codigoRepo: string;
  bodegaSac: string | null;
  yardasPapel: unknown;
  yardasTela: unknown;
  tipoPapel: { nombre: string } | null;
  insumoTela: { descripcion: string } | null;
  impresora: { codigo: string } | null;
  calandra: { codigo: string } | null;
  /** Planta de origen (DT1 / DT2); null en las anteriores al campo y en empresas sin áreas. */
  area: { codigo: string } | null;
  comentario: string | null;
  /** Los defectos (1..N): cada uno con su departamento, responsable y consumo. */
  defectos: {
    idReposicionDefecto: number;
    defecto: { nombre: string };
    departamento: { nombre: string };
    empleado: { nombres: string } | null;
    yardasPapel: unknown;
    yardasTela: unknown;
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

/**
 * Espejo hacia los dos Google Sheets legacy que todavía alimentan Data Studio.
 *
 * Se dispara cuando el papel SALE DEL ROLLO: al autorizar si la impresora ya estaba
 * asignada y tenía rollo, o al asignar la impresora si faltaba. La FECHA sigue siendo
 * la de la reposición (como siempre); el NRollo es el resuelto al descontar.
 *
 * "Registro": UNA FILA POR DEFECTO, todas con el mismo No. REPO y la misma OP, y cada
 * una con SU departamento, responsable, defecto y yardas. Así las sumas por defecto o
 * por departamento en Data Studio salen bien y el total de la reposición sigue
 * cuadrando (es la suma de sus filas). El comentario va solo en la primera fila.
 * "Datos": UNA fila con el total, como siempre (esa hoja no tiene columna de defecto).
 *
 * Nunca bloquea ni puede fallar el guardado: `GoogleSheetsService` no lanza.
 */
export async function espejarReposicionEnSheets(
  prisma: PrismaService,
  googleSheets: GoogleSheetsService,
  detalle: ReposicionParaEspejo,
  nrolloTexto: string,
) {
  const fechaTexto = formatearFechaSheets(detalle.fecha);
  // "<subcliente o cliente> - <deporte>" de los productos de la ORDEN: la
  // reposición todavía es de toda la OP. Ver common/cliente-sheets.ts.
  const cliente = await textoClienteSheetsDeOrden(
    prisma,
    detalle.idOrdenProduccion,
  );
  const yardasPapel = Number(detalle.yardasPapel);
  const tipoPapel = detalle.tipoPapel?.nombre ?? '';
  const impresora = detalle.impresora?.codigo ?? '';

  // Hoja "Registro" (libro Repos) — réplica de guardarRepo()/hojasRepos.appendRow() del
  // Código.gs legacy, más la columna P "Comentario" (a pedido del usuario, solo en este
  // libro): el comentario del ERP y, a continuación, las piezas repuestas DE ESE DEFECTO
  // ("Piezas: BSNS-VB-0003W (7013425919-4) S×6 MANGA IZQ"), y la Q "AREA" (DT1 / DT2).
  // ⚠️ La hoja necesita el encabezado "AREA" en la columna Q; sin él el dato igual se escribe,
  // pero Data Studio no sabe cómo llamarlo.
  const filasRegistro = detalle.defectos.map((d, i) => [
    fechaTexto,
    detalle.ordenProduccion.codigo,
    detalle.codigoRepo,
    d.departamento.nombre,
    d.empleado?.nombres ?? 'Sin responsable',
    d.defecto.nombre,
    detalle.bodegaSac ?? '',
    Number(d.yardasPapel),
    tipoPapel,
    detalle.insumoTela?.descripcion ?? '',
    Number(d.yardasTela),
    cliente,
    impresora,
    detalle.calandra?.codigo ?? '',
    nrolloTexto,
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
    ),
    // Columna Q "AREA" (planta de origen: DT1 / DT2), AL FINAL como la P "Comentario": no
    // corre ninguna de las columnas que ya leen los Dashboards. Vacía si no hay área. Solo en
    // "Registro": "Datos" no tiene columna para esto (mismo criterio que el comentario).
    detalle.area?.codigo ?? '',
  ]);

  // Hoja "Datos" (libro ConsumosFinal DIGITEXSA, compartido con Forma 2) —
  // mismas columnas que hojaCostos.appendRow() del Código.gs legacy; una
  // reposición solo llena las de papel, el resto queda en blanco (nunca
  // se manda tela ahí, igual que el legacy). Lleva el TOTAL de la reposición.
  const filaDatos = [
    fechaTexto,
    '',
    detalle.ordenProduccion.codigo,
    detalle.codigoRepo,
    cliente,
    impresora,
    '',
    tipoPapel,
    '',
    '',
    '',
    '',
    yardasPapel,
    '',
    nrolloTexto,
  ];

  await Promise.all([
    googleSheets.agregarFilas(
      process.env.GOOGLE_SHEETS_ID_REGISTRO,
      'Registro',
      filasRegistro,
    ),
    googleSheets.agregarFila(
      process.env.GOOGLE_SHEETS_ID_CONSUMOS,
      'Datos',
      filaDatos,
    ),
  ]);
}
