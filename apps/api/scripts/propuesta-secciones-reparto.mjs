// Propuesta de «sección de reparto» por producto, leída de los libros que Luis
// arma a mano («ORDENES ACTUALIZADAS PLANI # N.xlsx»).
//
// Cada hoja de deporte de esos libros reparte los ítems en secciones con un
// título combinado («BASKETBALL BASELINE SHORT», «BASEBALL V-NECK»…). Este
// script recorre las hojas, asocia cada código de producto (columna Item) con el
// título de su sección y escribe un Excel con el formato de la plantilla
// «Secciones por producto» (Gestión de datos → Productos), listo para revisar
// y cargar.
//
// No toca ninguna base de datos: solo lee y escribe archivos.
//
// Uso (desde apps/api):
//   node scripts/propuesta-secciones-reparto.mjs <salida.xlsx> <libro1.xlsx> [libro2.xlsx ...]
//
// Un producto que aparece en dos secciones distintas queda con la sección VACÍA
// (no cambia nada al cargarlo) y con el aviso «CONFLICTO» para que se decida a mano.
import ExcelJS from 'exceljs';

const IGNORAR_HOJAS = /^(reporte|hoja\d*|entregas|variantes)/i;
const AZUL = 'FF203080';

const limpiar = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const celda = (c) => {
  const v = c?.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if ('result' in v) return v.result ?? '';
    if ('richText' in v) return v.richText.map((x) => x.text).join('');
    if ('text' in v) return v.text;
  }
  return v;
};

async function leerLibro(ruta, acumulado) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(ruta);
  const archivo = ruta.split(/[\\/]/).pop();
  for (const ws of wb.worksheets) {
    if (IGNORAR_HOJAS.test(ws.title)) continue;
    let titulo = null;
    ws.eachRow((row) => {
      const a = limpiar(celda(row.getCell(1)));
      if (!a) return;
      const esOP = /^\d{2}OP\d+/i.test(a);
      const esEncabezado = /^(OP|Orden de Producci)/i.test(a);
      if (esEncabezado) return;
      if (!esOP) {
        // Fila de título de sección (celda combinada en la columna A).
        titulo = limpiar(a).toUpperCase();
        return;
      }
      const codigo = limpiar(celda(row.getCell(3)));
      if (!codigo || !titulo) return;
      const x = acumulado.get(codigo) ?? { secciones: new Map(), hojas: new Set(), archivos: new Set(), filas: 0 };
      x.secciones.set(titulo, (x.secciones.get(titulo) ?? 0) + 1);
      x.hojas.add(ws.title);
      x.archivos.add(archivo);
      x.filas++;
      acumulado.set(codigo, x);
    });
  }
}

const [salida, ...libros] = process.argv.slice(2);
if (!salida || libros.length === 0) {
  console.error('Uso: node scripts/propuesta-secciones-reparto.mjs <salida.xlsx> <libro1.xlsx> [libro2.xlsx ...]');
  process.exit(1);
}

const acumulado = new Map();
for (const l of libros) await leerLibro(l, acumulado);

const filas = [...acumulado.entries()]
  .sort(([a], [b]) => a.localeCompare(b, 'es'))
  .map(([codigo, x]) => {
    const titulos = [...x.secciones.keys()];
    const conflicto = titulos.length > 1;
    return {
      codigo,
      seccion: conflicto ? '' : titulos[0],
      hojas: [...x.hojas].join(', '),
      archivos: [...x.archivos].join(', '),
      filas: x.filas,
      aviso: conflicto ? `CONFLICTO: ${titulos.join('  /  ')}` : '',
    };
  });

const wb = new ExcelJS.Workbook();
wb.creator = 'Digitexsa ERP';
const ws = wb.addWorksheet('Secciones por producto');
ws.mergeCells('A1:F1');
ws.getCell('A1').value = 'Sección de reparto por producto — PROPUESTA (revisar antes de cargar)';
ws.getCell('A1').font = { bold: true, size: 14, color: { argb: AZUL } };
ws.mergeCells('A2:F2');
ws.getCell('A2').value =
  'Sacada de los libros de Luis. Cargar con Gestión de datos → Productos → «Secciones por producto». ' +
  'Solo se leen las columnas A y B; las demás son para revisar. Los CONFLICTOS quedan con la sección vacía (no cambian nada): decidir y llenar a mano.';
ws.getCell('A2').alignment = { wrapText: true, vertical: 'top' };
ws.getRow(2).height = 42;
const enc = ws.getRow(4);
enc.values = ['Código de producto', 'Sección de reparto', 'Hoja de origen', 'Libro', 'Filas', 'Aviso'];
enc.eachCell((c) => {
  c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
});
[28, 46, 24, 44, 8, 70].forEach((w, i) => (ws.getColumn(i + 1).width = w));
for (const f of filas) {
  const r = ws.addRow([f.codigo, f.seccion, f.hojas, f.archivos, f.filas, f.aviso]);
  if (f.aviso) r.getCell(6).font = { color: { argb: 'FFB91C1C' }, bold: true };
}
ws.views = [{ state: 'frozen', ySplit: 4 }];
await wb.xlsx.writeFile(salida);

const conflictos = filas.filter((f) => f.aviso).length;
console.log(`Productos: ${filas.length} · con sección: ${filas.length - conflictos} · conflictos: ${conflictos}`);
console.log(`Secciones distintas: ${new Set(filas.map((f) => f.seccion).filter(Boolean)).size}`);
console.log(`Escrito: ${salida}`);
