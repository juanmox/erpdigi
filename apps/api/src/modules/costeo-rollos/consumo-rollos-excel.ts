import ExcelJS from 'exceljs';
import {
  AZUL,
  FMT_ENTERO,
  FMT_FECHA,
  FMT_FECHA_HORA,
  FMT_PCT,
  FMT_Q,
  FMT_YD,
  dia,
  hoja,
  instante,
  r4,
  type Celda,
  type Col,
} from '../../common/excel-hojas';
import type { CalculoMontaje, TotalesConsumo } from './consumo-rollos-calculo';
import { TOLERANCIA_YD } from './consumo-rollos-calculo';

/**
 * Excel del informe de consumo de papel: qué se montó, qué se gastó y cuánto
 * papel queda, con resúmenes para leerlo sin armar una tabla dinámica.
 *
 * Función PURA sobre datos ya resueltos (el servicio consulta y mapea): el
 * armado de hojas se lee de corrido y no mezcla consultas con formato.
 *
 * Reglas que atraviesan todas las hojas:
 *  - Los registros ANULADOS no suman en ningún resumen ni total: solo aparecen
 *    en el detalle (si se pidió) y como columna informativa por montaje.
 *  - Las yardas que salen de un rollo son SIEMPRE los cuatro conceptos juntos
 *    —impresión, enguiamiento, papel en blanco y reposiciones—, igual que el
 *    panel y el inventario. Cada hoja los muestra por separado Y sumados.
 *  - El dinero solo existe si `verDinero`; sin el permiso las columnas ni se
 *    crean (no se dejan vacías: una columna vacía ya dice que hay un dato).
 *  - Sin fila TOTAL dentro de las tablas: se colaría en cualquier filtro o tabla
 *    dinámica. Los totales viven en la hoja "Resumen".
 */

export interface FilaMontaje {
  idMontajeRollo: number;
  impresora: string;
  rollo: string;
  tipoPapel: string;
  factura: string;
  /** yyyy-mm-dd */
  fechaFactura: string;
  estadoRollo: string;
  ydInicialesRollo: number | null;
  /** Costo por yarda del rollo; null sin permiso o sin costo declarado. */
  costoYd: number | null;
  montadoEn: Date;
  montadoPor: string;
  desmontadoEn: Date | null;
  desmontadoPor: string | null;
  abierto: boolean;
  cambioDeTurno: boolean;
  /** Cerrado: hasta el desmontaje. Abierto: hasta el momento de generar el informe. */
  horas: number;
  calculo: CalculoMontaje;
  totales: TotalesConsumo;
  alertas: string[];
}

export interface FilaRollo {
  rollo: string;
  tipoPapel: string;
  factura: string;
  fechaFactura: string;
  secuencia: number;
  totalRollos: number;
  estado: string;
  ubicacion: string | null;
  ydIniciales: number | null;
  /** Todo lo registrado contra el rollo, en todos sus montajes. */
  ydConsumidas: number;
  ydRestantes: number | null;
  montajes: number;
  impresoras: string;
  primerMontaje: Date | null;
  ultimoDesmontaje: Date | null;
  costoYd: number | null;
}

/** Un registro de consumo reducido a lo que se necesita para los resúmenes. */
export interface RegistroResumen {
  fecha: Date;
  origen: string;
  consumoYd: number;
  enguiamientoYd: number;
  enBlancoYd: number;
  anulado: boolean;
  idOrdenProduccion: number;
  tipoPapel: string;
  impresora: string;
  enviadoPor: string;
  costoYd: number | null;
}

export interface FilaDetalle {
  idConsumoPapel: number;
  fecha: Date;
  empresa: string;
  origen: string;
  /** null si la OP es de otra empresa: la planta es compartida, el detalle de la OP no. */
  op: string | null;
  cliente: string | null;
  item: string | null;
  producto: string | null;
  talla: string | null;
  cantidad: number | null;
  reposicion: string | null;
  impresora: string;
  rollo: string | null;
  tipoPapel: string;
  idMontajeRollo: number | null;
  impresion: number;
  enguiamiento: number;
  enBlanco: number;
  enviadoPor: string;
  anulado: boolean;
  anuladoEn: Date | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
  costoYd: number | null;
}

export interface DatosInforme {
  planta: string;
  generadoPor: string;
  generadoEn: Date;
  /** Texto de cada filtro aplicado, para dejarlo escrito en el archivo. */
  filtros: string[];
  hayRango: boolean;
  verDinero: boolean;
  /** Si el tope cortó el detalle: cuántos hay y cuántos se exportaron. */
  truncadoDetalle: { total: number; exportados: number } | null;
  montajes: FilaMontaje[];
  rollos: FilaRollo[];
  /** Los registros que cumplen los filtros del CONSUMO (vigentes y anulados). */
  registros: RegistroResumen[];
  detalle: FilaDetalle[];
}

const ETIQUETA_ORIGEN: Record<string, string> = {
  PRODUCCION: 'Impresión',
  REPOSICION: 'Reposición',
  EN_BLANCO: 'Papel en blanco',
};

const ETIQUETA_ESTADO_ROLLO: Record<string, string> = {
  EN_BODEGA: 'En bodega',
  MONTADO: 'Montado',
  AGOTADO: 'Agotado',
  DESCARTADO: 'Descartado',
  CONSUMIDO_FUERA: 'Consumido fuera del ERP',
};

interface Campo<T> {
  col: Col;
  v: (x: T) => Celda;
  /** false = la columna ni se crea. */
  si?: boolean;
}

function tabla<T>(
  wb: ExcelJS.Workbook,
  nombre: string,
  items: T[],
  campos: Campo<T>[],
): ExcelJS.Worksheet {
  const usados = campos.filter((c) => c.si !== false);
  return hoja(
    wb,
    nombre,
    usados.map((c) => c.col),
    items.map((it) => usados.map((c) => c.v(it))),
  );
}

const suma = (xs: (number | null)[]) =>
  xs.reduce<number>((a, x) => a + (x ?? 0), 0);

function agrupar<T>(xs: T[], clave: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = clave(x);
    const l = m.get(k);
    if (l) l.push(x);
    else m.set(k, [x]);
  }
  return m;
}

/** Yardas de un conjunto de registros VIGENTES, por concepto. */
function porConcepto(rs: RegistroResumen[]) {
  const vig = rs.filter((r) => !r.anulado);
  const impresion = suma(
    vig.filter((r) => r.origen !== 'REPOSICION').map((r) => r.consumoYd),
  );
  const reposicion = suma(
    vig.filter((r) => r.origen === 'REPOSICION').map((r) => r.consumoYd),
  );
  const enguiamiento = suma(vig.map((r) => r.enguiamientoYd));
  const enBlanco = suma(vig.map((r) => r.enBlancoYd));
  return {
    impresion,
    enguiamiento,
    enBlanco,
    reposicion,
    total: impresion + enguiamiento + enBlanco + reposicion,
    registros: vig.length,
    ops: new Set(vig.map((r) => r.idOrdenProduccion)).size,
    valor: suma(
      vig.map((r) =>
        r.costoYd == null
          ? null
          : (r.consumoYd + r.enguiamientoYd + r.enBlancoYd) * r.costoYd,
      ),
    ),
  };
}

/** Día calendario de Guatemala (yyyy-mm-dd) de un instante. */
const diaGT = (d: Date) => instante(d)!.toISOString().slice(0, 10);

export async function construirExcelConsumoRollos(
  d: DatosInforme,
): Promise<ExcelJS.Buffer> {
  const { verDinero, hayRango } = d;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Digitexsa ERP';
  wb.created = d.generadoEn;

  const registros = d.registros;
  const vig = registros.filter((r) => !r.anulado);
  const tot = porConcepto(registros);
  const cerrados = d.montajes.filter((m) => !m.abierto);
  const abiertos = d.montajes.filter((m) => m.abierto);

  // ───────────────────────── Resumen ─────────────────────────
  const rs = wb.addWorksheet('Resumen');
  rs.getColumn(1).width = 50;
  rs.getColumn(2).width = 22;
  rs.getColumn(3).width = 70;
  rs.addRow(['Consumo de papel — informe']).font = { bold: true, size: 14 };
  rs.addRow([d.planta]);
  rs.addRow([
    `Generado el ${instante(d.generadoEn)!.toLocaleString('es-GT', { timeZone: 'UTC' })} por ${d.generadoPor}`,
  ]);
  rs.addRow([
    d.filtros.length
      ? `Filtros: ${d.filtros.join(' · ')}`
      : 'Sin filtros: todo lo registrado',
  ]);
  if (d.truncadoDetalle)
    rs.addRow([
      `⚠ Hay ${d.truncadoDetalle.total.toLocaleString('es-GT')} registros con estos filtros y la hoja "Detalle de consumo" trae los primeros ${d.truncadoDetalle.exportados.toLocaleString('es-GT')}. Los resúmenes sí cuentan todos: afiná los filtros para ver el resto en el detalle.`,
    ]).font = { bold: true, color: { argb: 'FFB45309' } };
  rs.addRow([]);

  const seccion = (titulo: string) => {
    const r = rs.addRow([titulo, '', '']);
    r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    for (let col = 1; col <= 3; col++)
      r.getCell(col).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: AZUL },
      };
  };
  const kv = (etiqueta: string, valor: Celda, fmt?: string, nota?: string) => {
    const r = rs.addRow([etiqueta, valor, nota ?? '']);
    if (fmt) r.getCell(2).numFmt = fmt;
    r.getCell(2).alignment = { horizontal: 'right' };
    r.getCell(3).font = { italic: true, color: { argb: 'FF6B7280' } };
  };

  seccion('Papel consumido (registros que cumplen los filtros)');
  kv(
    'Impresión (yd)',
    r4(tot.impresion),
    FMT_YD,
    'La talla impresa, sin enguiamiento ni papel en blanco',
  );
  kv('Enguiamiento (yd)', r4(tot.enguiamiento), FMT_YD);
  kv('Papel en blanco (yd)', r4(tot.enBlanco), FMT_YD);
  kv('Reposiciones (yd)', r4(tot.reposicion), FMT_YD);
  kv(
    'Total que salió de los rollos (yd)',
    r4(tot.total),
    FMT_YD,
    'Los cuatro conceptos juntos: lo mismo que descuenta el panel de rollos',
  );
  kv(
    'Registros de consumo',
    tot.registros,
    FMT_ENTERO,
    'Sin contar los anulados',
  );
  kv('OP distintas', tot.ops, FMT_ENTERO);
  const anuladosReg = registros.filter((r) => r.anulado);
  if (anuladosReg.length > 0)
    kv(
      'Registros anulados (no suman)',
      anuladosReg.length,
      FMT_ENTERO,
      'Solo aparecen en el detalle si se pidió incluirlos',
    );
  if (verDinero) {
    kv(
      'Valor del papel consumido (Q)',
      r4(tot.valor),
      FMT_Q,
      'Yardas × costo por yarda del rollo del que salieron',
    );
    const sinCosto = vig.filter((r) => r.costoYd == null).length;
    if (sinCosto > 0)
      kv(
        'Registros sin costo (no suman al valor)',
        sinCosto,
        FMT_ENTERO,
        'Rollo sin costo declarado, o consumo sin rollo montado (histórico migrado)',
      );
  }

  rs.addRow([]);
  seccion('Rollos y montajes');
  kv('Montajes en el informe', d.montajes.length, FMT_ENTERO);
  kv('  cerrados (ya desmontados)', cerrados.length, FMT_ENTERO);
  kv('  abiertos (siguen en la impresora)', abiertos.length, FMT_ENTERO);
  kv('Rollos distintos', d.rollos.length, FMT_ENTERO);
  kv(
    'Montajes cerrados por otra persona',
    cerrados.filter((m) => m.cambioDeTurno).length,
    FMT_ENTERO,
    'Cambio de turno: quien desmontó no es quien montó',
  );
  const horas = cerrados.map((m) => m.horas);
  kv(
    'Horas montado, promedio (cerrados)',
    horas.length ? r4(suma(horas) / horas.length) : null,
    '0.0',
  );
  kv(
    'Yardas gastadas según el cierre (montado − desmontado)',
    r4(suma(cerrados.map((m) => m.calculo.gastadasSegunCierre))),
    FMT_YD,
    'Suma de la columna del mismo nombre en "Por montaje"',
  );
  kv(
    'Montajes cuyo cierre no coincide con el consumo registrado',
    d.montajes.filter(
      (m) =>
        m.calculo.diferenciaCierreVsConsumo != null &&
        Math.abs(m.calculo.diferenciaCierreVsConsumo) > TOLERANCIA_YD,
    ).length,
    FMT_ENTERO,
    'Se anuló o se agregó consumo contra el montaje DESPUÉS de desmontarlo: revisar',
  );
  kv(
    'Montajes con alguna alerta',
    d.montajes.filter((m) => m.alertas.length > 0).length,
    FMT_ENTERO,
    'Columna "Alertas" en "Por montaje"',
  );
  kv(
    'Yardas iniciales de los rollos (declaradas)',
    r4(suma(d.rollos.map((r) => r.ydIniciales))),
    FMT_YD,
    'Los rollos sin yardas declaradas no suman acá',
  );
  kv(
    'Yardas restantes de esos rollos hoy',
    r4(suma(d.rollos.map((r) => r.ydRestantes))),
    FMT_YD,
    'Iniciales − todo lo registrado contra el rollo (puede dar negativo)',
  );
  const porEstado = agrupar(d.rollos, (r) => r.estado);
  for (const [estado, rs2] of [...porEstado.entries()].sort())
    kv(
      `  rollos: ${(ETIQUETA_ESTADO_ROLLO[estado] ?? estado).toLowerCase()}`,
      rs2.length,
      FMT_ENTERO,
    );

  rs.addRow([]);
  seccion('Cómo leer este informe');
  const nota = (t: string) => {
    const r = rs.addRow([t]);
    r.getCell(1).alignment = { wrapText: false };
  };
  nota(
    '• La planta y los rollos son COMPARTIDOS entre empresas: el papel que sale de un rollo cuenta completo, sea de la OP de quien sea.',
  );
  nota(
    '• El detalle de la OP (código, cliente, producto) solo se muestra para las OP de la empresa en la que se generó el informe.',
  );
  nota(
    hayRango
      ? '• Las fechas filtran el CONSUMO (cuándo se imprimió). Los montajes que aparecen son los que estuvieron en la impresora durante ese rango; sus columnas de consumo son de TODA la vida del montaje, y "Consumo dentro del rango" separa lo del período.'
      : '• Sin rango de fechas: los montajes y su consumo son de toda su vida.',
  );
  nota(
    '• "Yardas al montar" = lo que le quedaba al rollo cuando se montó (iniciales − lo consumido en montajes anteriores).',
  );
  nota(
    '• "Gastadas según el cierre" = al montar − yardas finales que quedaron guardadas al desmontar. Debe coincidir con el consumo registrado; si no, o se cambió consumo después del cierre, o el montaje es anterior al 06/10/2026 y sus yardas finales se digitaron a mano.',
  );
  nota(
    '• Las yardas finales las calcula el sistema al desmontar (no se miden con instrumento), por eso la merma no se reporta.',
  );

  // ───────────────────────── Por montaje ─────────────────────────
  const campoMontaje: Campo<FilaMontaje>[] = [
    { col: { h: 'ID montaje', w: 10 }, v: (m) => m.idMontajeRollo },
    { col: { h: 'Impresora', w: 11 }, v: (m) => m.impresora },
    { col: { h: 'Rollo', w: 18 }, v: (m) => m.rollo },
    { col: { h: 'Tipo de papel', w: 28 }, v: (m) => m.tipoPapel },
    { col: { h: 'Factura', w: 14 }, v: (m) => m.factura },
    {
      col: { h: 'Fecha factura', w: 12, fmt: FMT_FECHA },
      v: (m) => dia(m.fechaFactura),
    },
    {
      col: { h: 'Estado del rollo hoy', w: 18 },
      v: (m) => ETIQUETA_ESTADO_ROLLO[m.estadoRollo] ?? m.estadoRollo,
    },
    {
      col: { h: 'Yd iniciales del rollo', w: 13, fmt: FMT_YD },
      v: (m) => r4(m.ydInicialesRollo),
    },
    {
      col: { h: 'Montado el', w: 17, fmt: FMT_FECHA_HORA },
      v: (m) => instante(m.montadoEn),
    },
    { col: { h: 'Montado por', w: 16 }, v: (m) => m.montadoPor },
    {
      col: { h: 'Desmontado el', w: 17, fmt: FMT_FECHA_HORA },
      v: (m) => instante(m.desmontadoEn),
    },
    { col: { h: 'Desmontado por', w: 16 }, v: (m) => m.desmontadoPor },
    {
      col: { h: 'Situación', w: 11 },
      v: (m) => (m.abierto ? 'Abierto' : 'Cerrado'),
    },
    {
      col: { h: 'Cambio de turno', w: 10 },
      v: (m) => (m.cambioDeTurno ? 'Sí' : 'No'),
    },
    {
      col: { h: 'Horas montado (abierto: hasta hoy)', w: 14, fmt: '#,##0.0' },
      v: (m) => r4(m.horas),
    },
    {
      col: { h: 'Días montado', w: 10, fmt: '#,##0.0' },
      v: (m) => r4(m.horas / 24),
    },
    {
      col: { h: 'Yd al montar', w: 12, fmt: FMT_YD },
      v: (m) => r4(m.calculo.ydAlMontar),
    },
    {
      col: { h: 'Impresión (yd)', w: 12, fmt: FMT_YD },
      v: (m) => r4(m.totales.impresion),
    },
    {
      col: { h: 'Enguiamiento (yd)', w: 12, fmt: FMT_YD },
      v: (m) => r4(m.totales.enguiamiento),
    },
    {
      col: { h: 'Papel en blanco (yd)', w: 12, fmt: FMT_YD },
      v: (m) => r4(m.totales.enBlanco),
    },
    {
      col: { h: 'Reposiciones (yd)', w: 12, fmt: FMT_YD },
      v: (m) => r4(m.totales.reposicion),
    },
    {
      col: { h: 'Consumo total del montaje (yd)', w: 14, fmt: FMT_YD },
      v: (m) => r4(m.totales.total),
    },
    {
      col: { h: 'Consumo dentro del rango (yd)', w: 14, fmt: FMT_YD },
      v: (m) => r4(m.totales.enRango),
      si: hayRango,
    },
    {
      col: { h: '% del rollo usado en el montaje', w: 12, fmt: FMT_PCT },
      v: (m) => m.calculo.fraccionDelRollo,
    },
    {
      col: {
        h: 'Yd al desmontar, calculadas (abierto: restante hoy)',
        w: 16,
        fmt: FMT_YD,
      },
      v: (m) => r4(m.calculo.ydAlDesmontarCalculadas),
    },
    {
      col: { h: 'Yd finales guardadas al desmontar', w: 14, fmt: FMT_YD },
      v: (m) => r4(m.calculo.ydFinalesGuardadas),
    },
    {
      col: {
        h: 'Yardas gastadas según el cierre (montado − desmontado)',
        w: 18,
        fmt: FMT_YD,
      },
      v: (m) => r4(m.calculo.gastadasSegunCierre),
    },
    {
      col: {
        h: 'Diferencia: cierre vs consumo registrado hoy (yd)',
        w: 18,
        fmt: FMT_YD,
      },
      v: (m) => r4(m.calculo.diferenciaCierreVsConsumo),
    },
    {
      col: { h: 'Registros de consumo', w: 10, fmt: FMT_ENTERO },
      v: (m) => m.totales.registros,
    },
    {
      col: { h: 'OP distintas', w: 9, fmt: FMT_ENTERO },
      v: (m) => m.totales.opsDistintas,
    },
    {
      col: { h: 'Yd anuladas (informativo)', w: 12, fmt: FMT_YD },
      v: (m) => r4(m.totales.anuladoYd),
    },
    {
      col: { h: 'Registros anulados', w: 10, fmt: FMT_ENTERO },
      v: (m) => m.totales.anuladoRegistros,
    },
    {
      col: { h: 'Costo Q/yd', w: 10, fmt: '#,##0.0000' },
      v: (m) => r4(m.costoYd),
      si: verDinero,
    },
    {
      col: { h: 'Valor del consumo (Q)', w: 14, fmt: FMT_Q },
      v: (m) => (m.costoYd == null ? null : r4(m.totales.total * m.costoYd)),
      si: verDinero,
    },
    { col: { h: 'Alertas', w: 60 }, v: (m) => m.alertas.join(' · ') || null },
  ];
  tabla(wb, 'Por montaje', d.montajes, campoMontaje);

  // ───────────────────────── Por rollo ─────────────────────────
  tabla(wb, 'Por rollo', d.rollos, [
    { col: { h: 'Rollo', w: 18 }, v: (r) => r.rollo },
    { col: { h: 'Tipo de papel', w: 28 }, v: (r) => r.tipoPapel },
    { col: { h: 'Factura', w: 14 }, v: (r) => r.factura },
    {
      col: { h: 'Fecha factura', w: 12, fmt: FMT_FECHA },
      v: (r) => dia(r.fechaFactura),
    },
    {
      col: { h: 'N.º en la factura', w: 10, fmt: FMT_ENTERO },
      v: (r) => r.secuencia,
    },
    {
      col: { h: 'Rollos de la factura', w: 10, fmt: FMT_ENTERO },
      v: (r) => r.totalRollos,
    },
    {
      col: { h: 'Estado hoy', w: 18 },
      v: (r) => ETIQUETA_ESTADO_ROLLO[r.estado] ?? r.estado,
    },
    { col: { h: 'Ubicación', w: 14 }, v: (r) => r.ubicacion },
    {
      col: { h: 'Yd iniciales (declaradas)', w: 13, fmt: FMT_YD },
      v: (r) => r4(r.ydIniciales),
    },
    {
      col: { h: 'Yd consumidas (toda su vida)', w: 14, fmt: FMT_YD },
      v: (r) => r4(r.ydConsumidas),
    },
    {
      col: { h: 'Yd restantes hoy', w: 13, fmt: FMT_YD },
      v: (r) => r4(r.ydRestantes),
    },
    {
      col: { h: '% usado', w: 9, fmt: FMT_PCT },
      v: (r) =>
        r.ydIniciales && r.ydIniciales > 0
          ? r.ydConsumidas / r.ydIniciales
          : null,
    },
    { col: { h: 'Montajes', w: 9, fmt: FMT_ENTERO }, v: (r) => r.montajes },
    { col: { h: 'Impresoras donde estuvo', w: 20 }, v: (r) => r.impresoras },
    {
      col: { h: 'Primer montaje', w: 17, fmt: FMT_FECHA_HORA },
      v: (r) => instante(r.primerMontaje),
    },
    {
      col: { h: 'Último desmontaje', w: 17, fmt: FMT_FECHA_HORA },
      v: (r) => instante(r.ultimoDesmontaje),
    },
    {
      col: { h: 'Costo Q/yd', w: 10, fmt: '#,##0.0000' },
      v: (r) => r4(r.costoYd),
      si: verDinero,
    },
    {
      col: { h: 'Valor consumido (Q)', w: 14, fmt: FMT_Q },
      v: (r) => (r.costoYd == null ? null : r4(r.ydConsumidas * r.costoYd)),
      si: verDinero,
    },
    {
      col: { h: 'Valor restante (Q)', w: 14, fmt: FMT_Q },
      v: (r) =>
        r.costoYd == null || r.ydRestantes == null
          ? null
          : r4(r.ydRestantes * r.costoYd),
      si: verDinero,
    },
  ]);

  // ───────────────── Resúmenes por dimensión (sobre los registros filtrados) ─────────────────
  interface FilaAgregada {
    clave: string;
    rs: RegistroResumen[];
  }
  const camposConsumo = (): Campo<FilaAgregada>[] => [
    {
      col: { h: 'Impresión (yd)', w: 13, fmt: FMT_YD },
      v: (f) => r4(porConcepto(f.rs).impresion),
    },
    {
      col: { h: 'Enguiamiento (yd)', w: 13, fmt: FMT_YD },
      v: (f) => r4(porConcepto(f.rs).enguiamiento),
    },
    {
      col: { h: 'Papel en blanco (yd)', w: 13, fmt: FMT_YD },
      v: (f) => r4(porConcepto(f.rs).enBlanco),
    },
    {
      col: { h: 'Reposiciones (yd)', w: 13, fmt: FMT_YD },
      v: (f) => r4(porConcepto(f.rs).reposicion),
    },
    {
      col: { h: 'Total (yd)', w: 13, fmt: FMT_YD },
      v: (f) => r4(porConcepto(f.rs).total),
    },
    {
      col: { h: 'Registros', w: 10, fmt: FMT_ENTERO },
      v: (f) => porConcepto(f.rs).registros,
    },
    {
      col: { h: 'OP distintas', w: 10, fmt: FMT_ENTERO },
      v: (f) => porConcepto(f.rs).ops,
    },
    {
      col: { h: 'Valor (Q)', w: 13, fmt: FMT_Q },
      v: (f) => r4(porConcepto(f.rs).valor),
      si: verDinero,
    },
  ];
  const agregada = (clave: (r: RegistroResumen) => string): FilaAgregada[] =>
    [...agrupar(vig, clave).entries()]
      .map(([k, rs2]) => ({ clave: k, rs: rs2 }))
      .sort((a, b) => a.clave.localeCompare(b.clave, 'es'));

  const montajesPor = (clave: (m: FilaMontaje) => string, k: string) =>
    d.montajes.filter((m) => clave(m) === k);

  // Por tipo de papel
  tabla(
    wb,
    'Por tipo de papel',
    agregada((r) => r.tipoPapel),
    [
      { col: { h: 'Tipo de papel', w: 32 }, v: (f) => f.clave },
      ...camposConsumo(),
      {
        col: { h: 'Rollos distintos', w: 10, fmt: FMT_ENTERO },
        v: (f) =>
          new Set(montajesPor((m) => m.tipoPapel, f.clave).map((m) => m.rollo))
            .size,
      },
      {
        col: { h: 'Montajes', w: 10, fmt: FMT_ENTERO },
        v: (f) => montajesPor((m) => m.tipoPapel, f.clave).length,
      },
    ],
  );

  // Por impresora
  tabla(
    wb,
    'Por impresora',
    agregada((r) => r.impresora),
    [
      { col: { h: 'Impresora', w: 12 }, v: (f) => f.clave },
      ...camposConsumo(),
      {
        col: { h: 'Montajes', w: 10, fmt: FMT_ENTERO },
        v: (f) => montajesPor((m) => m.impresora, f.clave).length,
      },
      {
        col: { h: 'Horas montadas', w: 12, fmt: '#,##0.0' },
        v: (f) =>
          r4(
            suma(montajesPor((m) => m.impresora, f.clave).map((m) => m.horas)),
          ),
      },
    ],
  );

  // Por día
  const dias = agregada((r) => diaGT(r.fecha));
  let acumulado = 0;
  const conAcumulado = dias.map((f) => {
    acumulado += porConcepto(f.rs).total;
    return { ...f, acumulado };
  });
  tabla(wb, 'Por día', conAcumulado, [
    { col: { h: 'Fecha', w: 12, fmt: FMT_FECHA }, v: (f) => dia(f.clave) },
    ...(camposConsumo() as unknown as Campo<
      FilaAgregada & { acumulado: number }
    >[]),
    {
      col: { h: 'Acumulado (yd)', w: 14, fmt: FMT_YD },
      v: (f) => r4(f.acumulado),
    },
  ]);

  // Por operario: lo que montó/desmontó y lo que envió
  const nombres = new Set<string>();
  for (const m of d.montajes) {
    nombres.add(m.montadoPor);
    if (m.desmontadoPor) nombres.add(m.desmontadoPor);
  }
  for (const r of vig) nombres.add(r.enviadoPor);
  const operarios = [...nombres].sort((a, b) => a.localeCompare(b, 'es'));
  tabla(wb, 'Por operario', operarios, [
    { col: { h: 'Operario', w: 20 }, v: (n) => n },
    {
      col: { h: 'Rollos que montó', w: 11, fmt: FMT_ENTERO },
      v: (n) => d.montajes.filter((m) => m.montadoPor === n).length,
    },
    {
      col: { h: 'Rollos que desmontó', w: 11, fmt: FMT_ENTERO },
      v: (n) => d.montajes.filter((m) => m.desmontadoPor === n).length,
    },
    {
      col: { h: 'Cerró montajes de otra persona', w: 14, fmt: FMT_ENTERO },
      v: (n) =>
        d.montajes.filter((m) => m.desmontadoPor === n && m.montadoPor !== n)
          .length,
    },
    {
      col: {
        h: 'Sus montajes cerrados por otra persona',
        w: 16,
        fmt: FMT_ENTERO,
      },
      v: (n) =>
        d.montajes.filter(
          (m) =>
            m.montadoPor === n &&
            m.desmontadoPor != null &&
            m.desmontadoPor !== n,
        ).length,
    },
    {
      col: { h: 'Yd gastadas en los montajes que montó', w: 16, fmt: FMT_YD },
      v: (n) =>
        r4(
          suma(
            d.montajes
              .filter((m) => m.montadoPor === n)
              .map((m) => m.totales.total),
          ),
        ),
    },
    {
      col: { h: 'Registros de consumo que envió', w: 14, fmt: FMT_ENTERO },
      v: (n) => vig.filter((r) => r.enviadoPor === n).length,
    },
    {
      col: { h: 'Yd que envió (todos los conceptos)', w: 16, fmt: FMT_YD },
      v: (n) => r4(porConcepto(vig.filter((r) => r.enviadoPor === n)).total),
    },
  ]);

  // ───────────────────────── Detalle de consumo ─────────────────────────
  tabla(wb, 'Detalle de consumo', d.detalle, [
    { col: { h: 'ID', w: 9 }, v: (x) => x.idConsumoPapel },
    {
      col: { h: 'Fecha', w: 17, fmt: FMT_FECHA_HORA },
      v: (x) => instante(x.fecha),
    },
    { col: { h: 'Empresa', w: 12 }, v: (x) => x.empresa },
    {
      col: { h: 'Tipo', w: 14 },
      v: (x) => ETIQUETA_ORIGEN[x.origen] ?? x.origen,
    },
    { col: { h: 'OP', w: 13 }, v: (x) => x.op },
    { col: { h: 'Cliente', w: 22 }, v: (x) => x.cliente },
    { col: { h: 'Ítem', w: 16 }, v: (x) => x.item },
    { col: { h: 'Producto', w: 18 }, v: (x) => x.producto },
    { col: { h: 'Talla', w: 8 }, v: (x) => x.talla },
    { col: { h: 'Piezas', w: 8, fmt: FMT_ENTERO }, v: (x) => x.cantidad },
    { col: { h: 'Reposición', w: 12 }, v: (x) => x.reposicion },
    { col: { h: 'Impresora', w: 11 }, v: (x) => x.impresora },
    { col: { h: 'Rollo', w: 18 }, v: (x) => x.rollo },
    { col: { h: 'Tipo de papel', w: 28 }, v: (x) => x.tipoPapel },
    { col: { h: 'ID montaje', w: 10 }, v: (x) => x.idMontajeRollo },
    {
      col: { h: 'Impresión (yd)', w: 12, fmt: FMT_YD },
      v: (x) => r4(x.impresion),
    },
    {
      col: { h: 'Enguiamiento (yd)', w: 12, fmt: FMT_YD },
      v: (x) => r4(x.enguiamiento),
    },
    {
      col: { h: 'Papel en blanco (yd)', w: 12, fmt: FMT_YD },
      v: (x) => r4(x.enBlanco),
    },
    {
      col: { h: 'Total (yd)', w: 12, fmt: FMT_YD },
      v: (x) => r4(x.impresion + x.enguiamiento + x.enBlanco),
    },
    { col: { h: 'Enviado por', w: 16 }, v: (x) => x.enviadoPor },
    {
      col: { h: 'Estado', w: 10 },
      v: (x) => (x.anulado ? 'Anulado' : 'Vigente'),
    },
    {
      col: { h: 'Anulado el', w: 17, fmt: FMT_FECHA_HORA },
      v: (x) => instante(x.anuladoEn),
    },
    { col: { h: 'Anulado por', w: 16 }, v: (x) => x.anuladoPor },
    {
      col: { h: 'Motivo de la anulación', w: 40 },
      v: (x) => x.motivoAnulacion,
    },
    {
      col: { h: 'Costo Q/yd', w: 10, fmt: '#,##0.0000' },
      v: (x) => r4(x.costoYd),
      si: verDinero,
    },
    {
      col: { h: 'Valor (Q)', w: 12, fmt: FMT_Q },
      v: (x) =>
        x.costoYd == null || x.anulado
          ? null
          : r4((x.impresion + x.enguiamiento + x.enBlanco) * x.costoYd),
      si: verDinero,
    },
  ]);

  return wb.xlsx.writeBuffer();
}
