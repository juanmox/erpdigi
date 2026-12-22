import { BadRequestException, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { TALLA_YARDAS } from '../../common/enguiamiento';
import { textoCelda } from '../../common/excel-celda';
import { estiloEncabezado } from '../../common/excel-hojas';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  cargarCatalogo,
  cargarRecetas,
  Catalogo,
  clave,
  esLiberada,
  liberadas,
  Receta,
} from './receta-talla.datos';
import { FiltroPendientes, RecetaTallaService } from './receta-talla.service';
import { FilaImportTallaDto } from './dto/receta-talla.dto';

const FILA_ENCABEZADO = 4;
const COLOR = {
  sugerido: 'FFFFE9A8',
  liberada: 'FFD6F0D6',
  fuera: 'FFE5E7EB',
  llenar: 'FFFFFFFF',
};
const FIJAS = [
  { h: 'Desarrollo', w: 18 },
  { h: 'Producto', w: 18 },
  { h: 'Código insumo', w: 14 },
  { h: 'Insumo', w: 44 },
  { h: 'Área', w: 14 },
  { h: 'Unidad', w: 9 },
  { h: 'Talla base', w: 10 },
  { h: 'Consumo base', w: 13 },
  { h: 'Modo', w: 16 },
];
const COL_REVISADO = 'Revisado (SI)';

export interface CambioImport {
  talla: string;
  antes: number | null;
  despues: number;
}

export interface FilaPreviewTalla {
  fila: number;
  desarrollo: string;
  insumo: string;
  area: string | null;
  error: string | null;
  avisos: string[];
  cambios: CambioImport[];
  /** Sugeridos que pasan a revisados porque la fila dice SI. */
  validados: number;
  idDesarrollo: number | null;
  idLinea: number | null;
  valores: { idTalla: number; consumo: number }[];
  revisado: boolean;
}

interface FilaCruda {
  n: number;
  des: string;
  insumo: string;
  area: string;
  revisado: boolean;
  celdas: { idTalla: number; texto: string }[];
}

const texto = (c: ExcelJS.Cell) => textoCelda(c.value).trim();

const igual = (a: number, b: number) => Math.abs(a - b) < 0.0000005;

@Injectable()
export class RecetaTallaExcelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly tallas: RecetaTallaService,
  ) {}

  /**
   * La matriz en una hoja, para llenar muchas recetas de una vez. Con un
   * desarrollo, solo ese; sin él, los pendientes que más se producen.
   */
  async exportar(filtro: FiltroPendientes & { id?: number; limite?: number }) {
    const catalogo = await cargarCatalogo(this.prisma);
    const ids = filtro.id
      ? [filtro.id]
      : (await this.tallas.pendientes(filtro))
          .slice(0, Math.min(filtro.limite || 100, 500))
          .map((p) => p.idDesarrollo);
    const recetas = ids.length
      ? await cargarRecetas(this.prisma, catalogo, ids)
      : [];
    // Mismo orden que la lista de pendientes (por volumen), no alfabético.
    recetas.sort(
      (a, b) => ids.indexOf(a.idDesarrollo) - ids.indexOf(b.idDesarrollo),
    );

    const orden = (t: number) => catalogo.tallas.get(t)?.orden ?? 0;
    const columnas = [...new Set(recetas.flatMap((r) => r.corrido))].sort(
      (a, b) => orden(a) - orden(b),
    );
    const nombre = (t: number) => catalogo.tallas.get(t)!.nombre;

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Recetas por talla');
    const total = FIJAS.length + columnas.length + 1;
    ws.mergeCells(1, 1, 1, total);
    ws.getCell(1, 1).value = 'Recetas por talla';
    ws.getCell(1, 1).font = { bold: true, size: 14 };
    ws.mergeCells(2, 1, 2, total);
    ws.getCell(2, 1).value =
      'Cambiá solo las columnas de talla. Amarillo = sugerido sin revisar · Verde = talla liberada (no se puede cambiar) · Gris = esa talla no está en la receta o es la base. Poné SI en "Revisado" para dar por buenos los valores de la fila. El consumo base no se cambia desde acá. Una celda vacía no cambia nada.';
    ws.getCell(2, 1).alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(2).height = 34;
    ws.getRow(FILA_ENCABEZADO).values = [
      ...FIJAS.map((c) => c.h),
      ...columnas.map(nombre),
      COL_REVISADO,
    ];
    ws.getRow(FILA_ENCABEZADO).eachCell(estiloEncabezado);
    FIJAS.forEach((c, i) => (ws.getColumn(i + 1).width = c.w));
    columnas.forEach((_, i) => (ws.getColumn(FIJAS.length + i + 1).width = 9));
    ws.getColumn(total).width = 13;

    const pintar = (c: ExcelJS.Cell, color: string) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
      c.border = { bottom: { style: 'hair' }, right: { style: 'hair' } };
    };
    let numero = FILA_ENCABEZADO;
    for (const r of recetas) {
      // Solo lo que tiene sentido llenar por talla.
      const lineas = r.lineas.filter(
        (l) =>
          l.varia ||
          ['telas', 'papel'].some((c) =>
            l.categoria.toLowerCase().startsWith(c),
          ),
      );
      for (const l of lineas) {
        const fila = ws.getRow(++numero);
        fila.values = [
          r.codigo,
          r.producto ?? '',
          l.codigo,
          l.descripcion,
          l.area ?? '',
          l.unidad,
          r.idTallaBase ? nombre(r.idTallaBase) : '(sin asignar)',
          l.consumoBase,
          l.varia ? 'Varía por talla' : 'Igual en todas',
        ];
        columnas.forEach((t, i) => {
          const c = fila.getCell(FIJAS.length + i + 1);
          if (!r.corrido.includes(t)) return pintar(c, COLOR.fuera);
          if (t === r.idTallaBase) {
            c.value = l.consumoBase;
            c.font = { italic: true, color: { argb: 'FF6B7280' } };
            return pintar(c, esLiberada(r, t) ? COLOR.liberada : COLOR.fuera);
          }
          const v = l.varia ? r.valores.get(clave(l.idLinea, t)) : undefined;
          if (v) c.value = v.consumo;
          pintar(
            c,
            esLiberada(r, t)
              ? COLOR.liberada
              : v?.estado === 'SUGERIDO'
                ? COLOR.sugerido
                : COLOR.llenar,
          );
        });
      }
    }
    ws.views = [{ state: 'frozen', ySplit: FILA_ENCABEZADO, xSplit: 4 }];
    ws.autoFilter = {
      from: { row: FILA_ENCABEZADO, column: 1 },
      to: { row: FILA_ENCABEZADO, column: total },
    };
    return wb.xlsx.writeBuffer();
  }

  async preview(buffer: Buffer): Promise<{ filas: FilaPreviewTalla[] }> {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0)
      throw new BadRequestException('No llegó ningún archivo');
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException('El archivo no es un Excel válido');
    }
    const ws = wb.worksheets[0];
    const catalogo = await cargarCatalogo(this.prisma);
    const porNombre = new Map(
      [...catalogo.tallas.values()].map((t) => [t.nombre.toUpperCase(), t]),
    );

    // Las columnas se ubican por nombre: se pueden reordenar u ocultar.
    let filaEncabezado = 0;
    const col: Record<string, number> = {};
    const colTallas: { col: number; idTalla: number }[] = [];
    for (let n = 1; n <= Math.min(ws.rowCount, 10) && !filaEncabezado; n++) {
      const nombres: string[] = [];
      ws.getRow(n).eachCell((c, i) => (nombres[i] = texto(c)));
      if (!nombres.includes('Desarrollo') || !nombres.includes('Código insumo'))
        continue;
      filaEncabezado = n;
      nombres.forEach((h, i) => {
        if (!h) return;
        col[h] = i;
        const talla = porNombre.get(h.toUpperCase());
        if (talla && talla.nombre !== TALLA_YARDAS)
          colTallas.push({ col: i, idTalla: talla.idTalla });
      });
    }
    if (!filaEncabezado)
      throw new BadRequestException(
        'No se encontraron las columnas "Desarrollo" y "Código insumo": exportá la plantilla desde Recetas por talla',
      );

    const crudas: FilaCruda[] = [];
    ws.eachRow((fila, n) => {
      if (n <= filaEncabezado) return;
      const des = texto(fila.getCell(col['Desarrollo']));
      const insumo = texto(fila.getCell(col['Código insumo']));
      if (!des && !insumo) return;
      crudas.push({
        n,
        des,
        insumo,
        area: col['Área'] ? texto(fila.getCell(col['Área'])) : '',
        revisado:
          !!col[COL_REVISADO] &&
          /^(si|sí|s|x|1)$/i.test(texto(fila.getCell(col[COL_REVISADO]))),
        celdas: colTallas
          .map((c) => ({
            idTalla: c.idTalla,
            texto: texto(fila.getCell(c.col)),
          }))
          .filter((c) => c.texto !== ''),
      });
    });
    if (crudas.length > 5000)
      throw new BadRequestException('El archivo tiene más de 5,000 filas');

    const desarrollos = await this.prisma.desarrollo.findMany({
      where: { codigo: { in: [...new Set(crudas.map((c) => c.des))] } },
      select: { idDesarrollo: true },
    });
    const recetas = desarrollos.length
      ? await cargarRecetas(
          this.prisma,
          catalogo,
          desarrollos.map((d) => d.idDesarrollo),
        )
      : [];
    const porCodigo = new Map(recetas.map((r) => [r.codigo, r]));

    const vistas = new Set<string>();
    const filas = crudas.map((c) =>
      this.revisarFila(c, porCodigo.get(c.des), catalogo, vistas),
    );
    return {
      // Las filas sin nada que hacer no se muestran.
      filas: filas.filter(
        (f) => f.error || f.cambios.length || f.validados || f.avisos.length,
      ),
    };
  }

  private revisarFila(
    c: FilaCruda,
    r: Receta | undefined,
    catalogo: Catalogo,
    vistas: Set<string>,
  ): FilaPreviewTalla {
    const salida: FilaPreviewTalla = {
      fila: c.n,
      desarrollo: c.des,
      insumo: c.insumo,
      area: c.area || null,
      error: null,
      avisos: [],
      cambios: [],
      validados: 0,
      idDesarrollo: r?.idDesarrollo ?? null,
      idLinea: null,
      valores: [],
      revisado: c.revisado,
    };
    if (!r) {
      salida.error = `El desarrollo "${c.des}" no existe o no tiene insumos`;
      return salida;
    }
    const linea = r.lineas.find(
      (l) =>
        l.codigo === c.insumo &&
        (l.area ?? '').toLowerCase() === c.area.toLowerCase(),
    );
    if (!linea) {
      salida.error = `La receta no tiene el insumo ${c.insumo}${c.area ? ` en ${c.area}` : ''}`;
      return salida;
    }
    salida.idLinea = linea.idLinea;
    const k = `${r.idDesarrollo}|${linea.idLinea}`;
    if (vistas.has(k)) {
      salida.error = 'Fila repetida en el archivo';
      return salida;
    }
    vistas.add(k);

    const nombre = (t: number) => catalogo.tallas.get(t)!.nombre;
    for (const celda of c.celdas) {
      const n = Number(celda.texto.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) {
        salida.error = `Talla ${nombre(celda.idTalla)}: "${celda.texto}" no es un número válido`;
        return salida;
      }
      const consumo = +n.toFixed(6);
      if (celda.idTalla === r.idTallaBase) {
        if (!igual(consumo, linea.consumoBase))
          salida.avisos.push(
            `El consumo de la talla base (${nombre(celda.idTalla)}) no se cambia desde esta plantilla`,
          );
        continue;
      }
      const v = linea.varia
        ? r.valores.get(clave(linea.idLinea, celda.idTalla))
        : undefined;
      const cambia = !v || !igual(v.consumo, consumo);
      const valida = !cambia && c.revisado && v?.estado === 'SUGERIDO';
      if (!cambia && !valida) continue;
      if (esLiberada(r, celda.idTalla)) {
        salida.error = `La talla ${nombre(celda.idTalla)} está liberada: reabrila antes de cambiarla`;
        return salida;
      }
      if (!r.corrido.includes(celda.idTalla))
        salida.avisos.push(
          `Agrega la talla ${nombre(celda.idTalla)} a la receta`,
        );
      if (cambia)
        salida.cambios.push({
          talla: nombre(celda.idTalla),
          antes: v?.consumo ?? null,
          despues: consumo,
        });
      else salida.validados++;
      salida.valores.push({ idTalla: celda.idTalla, consumo });
    }
    if (
      salida.cambios.length &&
      linea.esPapelRollo &&
      !linea.varia &&
      liberadas(r).length
    )
      salida.error =
        'Es el papel de rollo y hay tallas liberadas: reabrilas antes de hacerlo variar por talla';
    return salida;
  }

  /**
   * Aplica lo revisado en el preview. Todo o nada, y todo se vuelve a comprobar
   * contra la base: lo que llega pasó por el navegador.
   */
  async aplicar(filas: FilaImportTallaDto[], idUsuario: number) {
    const resultado = await this.prisma.$transaction(
      async (tx) => {
        const ids = [...new Set(filas.map((f) => f.idDesarrollo))];
        await tx.$queryRaw`
          SELECT 1 FROM recetas.desarrollos
          WHERE id_desarrollo = ANY(${ids}) FOR UPDATE
        `;
        const catalogo = await cargarCatalogo(tx);
        const recetas = new Map(
          (await cargarRecetas(tx, catalogo, ids)).map((r) => [
            r.idDesarrollo,
            r,
          ]),
        );
        let escritos = 0;
        for (const f of filas) {
          const r = recetas.get(f.idDesarrollo);
          const linea = r?.lineas.find((l) => l.idLinea === f.idLinea);
          if (!r || !linea)
            throw new BadRequestException(
              'La receta cambió desde que se revisó el archivo: volvé a cargarlo',
            );
          const aEscribir = f.valores.filter(
            (v) => v.idTalla !== r.idTallaBase,
          );
          if (aEscribir.length === 0) continue;
          for (const v of aEscribir) {
            const talla = catalogo.tallas.get(v.idTalla);
            if (!talla || talla.nombre === TALLA_YARDAS)
              throw new BadRequestException('Talla no válida');
            if (esLiberada(r, v.idTalla))
              throw new BadRequestException(
                `${r.codigo}: la talla ${talla.nombre} está liberada`,
              );
          }
          if (linea.esPapelRollo && !linea.varia && liberadas(r).length)
            throw new BadRequestException(
              `${r.codigo}: el papel de rollo no se puede cambiar con tallas liberadas`,
            );
          await tx.desarrolloTalla.createMany({
            data: [...r.corrido, ...aEscribir.map((v) => v.idTalla)].map(
              (idTalla) => ({ idDesarrollo: r.idDesarrollo, idTalla }),
            ),
            skipDuplicates: true,
          });
          if (!linea.varia)
            await tx.desarrolloInsumo.update({
              where: { idDesarrolloInsumo: linea.idLinea },
              data: { variaPorTalla: true, tallaDecidida: true },
            });
          for (const v of aEscribir) {
            const actual = linea.varia
              ? r.valores.get(clave(linea.idLinea, v.idTalla))
              : undefined;
            const cambia = !actual || !igual(actual.consumo, v.consumo);
            // Un sugerido sin tocar sigue sugerido, salvo que la fila diga SI.
            if (!cambia && !f.revisado) continue;
            const datos = {
              consumo: v.consumo,
              estado: 'VALIDADO',
              origen: actual && !cambia ? actual.origen : 'EXCEL',
              actualizadoPor: idUsuario,
              actualizadoEn: new Date(),
            };
            await tx.desarrolloInsumoTalla.upsert({
              where: {
                idDesarrolloInsumo_idTalla: {
                  idDesarrolloInsumo: linea.idLinea,
                  idTalla: v.idTalla,
                },
              },
              create: {
                idDesarrolloInsumo: linea.idLinea,
                idDesarrollo: r.idDesarrollo,
                idTalla: v.idTalla,
                ...datos,
              },
              update: datos,
            });
            escritos++;
          }
        }
        return { recetas: ids.length, valores: escritos };
      },
      { timeout: 180_000 },
    );
    await this.auditoria.registrar({
      idUsuario,
      entidad: 'recetas.desarrollo_talla',
      idEntidad: 'excel',
      accion: 'UPDATE',
      datosNuevos: { operacion: 'importar recetas por talla', ...resultado },
    });
    return resultado;
  }
}
