import { BadRequestException, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { textoCelda } from '../../common/excel-celda';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';

/**
 * Asignación masiva de la «sección del reporte» de los productos, por plantilla
 * (Código · Sección). Es el agrupador del reporte «Órdenes actualizadas».
 *
 * Reglas de la celda Sección:
 *  - vacía  → no cambia nada (el producto se queda como está);
 *  - «-»    → le quita la sección (vuelve a repartirse por su estilo);
 *  - texto  → la asigna; si la sección todavía no existe, se crea al aplicar.
 *
 * Los nombres se guardan en MAYÚSCULAS y con espacios dobles colapsados, igual
 * que en el catálogo de secciones.
 */

const AZUL = 'FF203080';
/** Título + instrucciones + fila en blanco + encabezado: datos desde la 5. */
const FILA_INICIO_DATOS = 5;
const MAX_NOMBRE = 80;
export const QUITAR_SECCION = '-';

export interface FilaPreviewSeccion {
  fila: number;
  codigo: string;
  idProducto: number | null;
  descripcion: string | null;
  deporte: string | null;
  estilo: string | null;
  /** Sección que tiene hoy el producto. */
  seccionActual: string | null;
  /** Sección que quedaría (MAYÚSCULAS); null = quitar. */
  seccion: string | null;
  accion: 'ASIGNAR' | 'QUITAR' | 'IGUAL';
  /** La sección todavía no existe y se crea al aplicar. */
  seccionNueva: boolean;
  error: string | null;
}

export interface CambioSeccionInput {
  idProducto: number;
  /** null = quitar la sección. */
  seccion: string | null;
}

/** Normaliza el nombre de una sección como lo hace el catálogo. */
export function normalizarSeccion(crudo: string): string {
  return crudo.trim().replace(/\s+/g, ' ').toUpperCase();
}

@Injectable()
export class ProductosSeccionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async plantilla(): Promise<ExcelJS.Buffer> {
    const secciones = await this.prisma.seccionReparto.findMany({
      where: { activo: true },
      orderBy: { nombre: 'asc' },
    });
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Digitexsa ERP';
    const ws = wb.addWorksheet('Secciones por producto');
    ws.mergeCells('A1:B1');
    ws.getCell('A1').value = 'Sección del reporte por producto';
    ws.getCell('A1').font = { bold: true, size: 14, color: { argb: AZUL } };
    ws.mergeCells('A2:B2');
    ws.getCell('A2').value =
      'Una fila por producto. Sección vacía = no cambia · «-» = quitarla · si la sección no existe, se crea. ' +
      'La sección es el título que lleva el producto en las hojas del reporte «Órdenes actualizadas».';
    ws.getCell('A2').alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(2).height = 42;
    const enc = ws.getRow(4);
    enc.values = ['Código de producto', 'Sección del reporte'];
    enc.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
    });
    ws.getColumn(1).width = 28;
    ws.getColumn(2).width = 46;
    ws.views = [{ state: 'frozen', ySplit: 4 }];

    const wr = wb.addWorksheet('Secciones existentes');
    wr.getRow(1).values = ['Secciones del reporte activas'];
    wr.getRow(1).font = { bold: true };
    secciones.forEach((s, i) => (wr.getRow(i + 2).getCell(1).value = s.nombre));
    if (secciones.length === 0)
      wr.getRow(2).getCell(1).value = '(todavía no hay)';
    wr.getColumn(1).width = 50;
    return wb.xlsx.writeBuffer();
  }

  async preview(buffer: Buffer): Promise<{ filas: FilaPreviewSeccion[] }> {
    if (!buffer || buffer.length === 0)
      throw new BadRequestException('No se recibió ningún archivo');
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    } catch {
      throw new BadRequestException('El archivo no es un Excel (.xlsx) válido');
    }
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('El libro no tiene hojas');

    const crudas: { fila: number; codigo: string; seccion: string }[] = [];
    for (let r = FILA_INICIO_DATOS; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const codigo = textoCelda(row.getCell(1).value).trim();
      const seccion = textoCelda(row.getCell(2).value).trim();
      if (!codigo && !seccion) continue;
      crudas.push({ fila: r, codigo, seccion });
    }
    if (crudas.length === 0)
      throw new BadRequestException(
        'El archivo no trae filas (los datos empiezan en la fila 5)',
      );

    const [productos, secciones] = await Promise.all([
      this.prisma.producto.findMany({
        select: {
          idProducto: true,
          codigo: true,
          descripcion: true,
          deporte: true,
          estilo: { select: { nombre: true } },
          seccionReparto: { select: { nombre: true } },
        },
      }),
      this.prisma.seccionReparto.findMany(),
    ]);
    const porCodigo = new Map(productos.map((p) => [p.codigo, p]));
    const porCodigoMin = new Map(
      productos.map((p) => [p.codigo.toLowerCase(), p]),
    );
    const seccionPorNombre = new Map(
      secciones.map((s) => [s.nombre.toLowerCase(), s]),
    );

    // Un producto repetido en el archivo con secciones distintas es ambiguo:
    // las dos filas quedan con error en vez de ganar la última en silencio.
    const veces = new Map<string, Set<string>>();
    for (const c of crudas) {
      const k = c.codigo.toLowerCase();
      if (!veces.has(k)) veces.set(k, new Set());
      veces.get(k)!.add(normalizarSeccion(c.seccion));
    }
    const repetidos = new Map<string, number>();

    const filas: FilaPreviewSeccion[] = crudas.map((c) => {
      const p =
        porCodigo.get(c.codigo) ?? porCodigoMin.get(c.codigo.toLowerCase());
      const base = {
        fila: c.fila,
        codigo: c.codigo,
        idProducto: p?.idProducto ?? null,
        descripcion: p?.descripcion ?? null,
        deporte: p?.deporte ?? null,
        estilo: p?.estilo?.nombre ?? null,
        seccionActual: p?.seccionReparto?.nombre ?? null,
      };
      const fallo = (error: string): FilaPreviewSeccion => ({
        ...base,
        seccion: null,
        accion: 'IGUAL',
        seccionNueva: false,
        error,
      });
      if (!c.codigo) return fallo('Falta el código de producto');
      if (!p) return fallo(`El producto "${c.codigo}" no existe`);
      const k = c.codigo.toLowerCase();
      repetidos.set(k, (repetidos.get(k) ?? 0) + 1);
      if ((veces.get(k)?.size ?? 0) > 1)
        return fallo(
          'El producto aparece en el archivo con secciones distintas: dejá una sola fila',
        );
      if ((repetidos.get(k) ?? 0) > 1)
        return fallo('El producto está repetido en el archivo');
      if (!c.seccion)
        return {
          ...base,
          seccion: base.seccionActual,
          accion: 'IGUAL',
          seccionNueva: false,
          error: null,
        };

      if (c.seccion === QUITAR_SECCION)
        return {
          ...base,
          seccion: null,
          accion: base.seccionActual ? 'QUITAR' : 'IGUAL',
          seccionNueva: false,
          error: null,
        };

      const nombre = normalizarSeccion(c.seccion);
      if (nombre.length > MAX_NOMBRE)
        return fallo(`La sección admite hasta ${MAX_NOMBRE} caracteres`);
      const existente = seccionPorNombre.get(nombre.toLowerCase());
      if (existente && !existente.activo)
        return fallo(`La sección "${existente.nombre}" está retirada`);
      return {
        ...base,
        seccion: existente?.nombre ?? nombre,
        accion:
          (base.seccionActual ?? '').toLowerCase() === nombre.toLowerCase()
            ? 'IGUAL'
            : 'ASIGNAR',
        seccionNueva: !existente,
        error: null,
      };
    });
    return { filas };
  }

  /**
   * Aplica los cambios. Re-resuelve todo en el servidor: el preview pasa por el
   * navegador y vuelve, así que solo se confía en (idProducto, sección).
   */
  async aplicar(cambios: CambioSeccionInput[], idUsuario: number) {
    if (!Array.isArray(cambios) || cambios.length === 0)
      throw new BadRequestException('No hay cambios para aplicar');
    if (cambios.length > 5000)
      throw new BadRequestException('Demasiados cambios en una sola carga');

    const normalizados = cambios.map((c) => {
      if (!Number.isInteger(c.idProducto))
        throw new BadRequestException('Producto inválido');
      if (c.seccion == null) return { idProducto: c.idProducto, nombre: null };
      const nombre = normalizarSeccion(String(c.seccion));
      if (!nombre || nombre.length > MAX_NOMBRE)
        throw new BadRequestException(
          `La sección "${c.seccion}" no es válida (1 a ${MAX_NOMBRE} caracteres)`,
        );
      return { idProducto: c.idProducto, nombre };
    });
    const ids = [...new Set(normalizados.map((c) => c.idProducto))];
    if (ids.length !== normalizados.length)
      throw new BadRequestException('Hay productos repetidos en los cambios');

    const resultado = await this.prisma.$transaction(
      async (tx) => {
        const existentes = await tx.producto.findMany({
          where: { idProducto: { in: ids } },
          select: { idProducto: true, codigo: true, idSeccionReparto: true },
        });
        if (existentes.length !== ids.length)
          throw new BadRequestException('Algún producto ya no existe');
        const actual = new Map(existentes.map((p) => [p.idProducto, p]));

        const secciones = await tx.seccionReparto.findMany();
        const porNombre = new Map(
          secciones.map((s) => [s.nombre.toLowerCase(), s]),
        );
        let creadas = 0;
        for (const c of normalizados) {
          if (!c.nombre) continue;
          const k = c.nombre.toLowerCase();
          const s = porNombre.get(k);
          if (s && !s.activo)
            throw new BadRequestException(
              `La sección "${s.nombre}" está retirada`,
            );
          if (!s) {
            const nueva = await tx.seccionReparto.create({
              data: { nombre: c.nombre },
            });
            porNombre.set(k, nueva);
            creadas++;
          }
        }
        let cambiados = 0;
        for (const c of normalizados) {
          const idNuevo = c.nombre
            ? porNombre.get(c.nombre.toLowerCase())!.idSeccionReparto
            : null;
          if ((actual.get(c.idProducto)!.idSeccionReparto ?? null) === idNuevo)
            continue;
          await tx.producto.update({
            where: { idProducto: c.idProducto },
            data: { idSeccionReparto: idNuevo },
          });
          cambiados++;
        }
        return { cambiados, creadas };
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    await this.auditoria.registrar({
      idUsuario,
      entidad: 'recetas.secciones_reparto',
      idEntidad: 'import',
      accion: 'UPDATE',
      datosNuevos: {
        productos: resultado.cambiados,
        seccionesNuevas: resultado.creadas,
      },
    });
    return resultado;
  }
}
