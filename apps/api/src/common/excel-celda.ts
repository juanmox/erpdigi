import type { CellValue } from 'exceljs';

/** Años que se aceptan como fecha de negocio; fuera de ahí es un dato mal leído. */
const ANIO_MIN = 1990;
const ANIO_MAX = 2100;

/**
 * Número de serie de Excel (días desde 1899-12-30) a fecha. Solo se acepta el
 * rango de los años 1954 a 2119 (serial 20000 a 80000): lo que quede fuera es
 * un número que no es una fecha (una cantidad, un código).
 */
export function fechaDeSerialExcel(serial: number): Date | null {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000);
}

function fechaRazonable(fecha: Date): Date | null {
  const anio = fecha.getUTCFullYear();
  if (Number.isNaN(anio) || anio < ANIO_MIN || anio > ANIO_MAX) return null;
  return fecha;
}

/**
 * Convierte el valor crudo de una celda de ExcelJS a una fecha, o null si está
 * vacía, no es fecha o cae fuera de un rango razonable (1990-2100).
 *
 * Una celda sin formato de fecha llega como NÚMERO de serie (46393) o como su
 * texto ("46393"). `new Date("46393")` lo lee como el AÑO 46393, y esa fecha
 * absurda quedaba guardada y rompía las pantallas del MES (2026-12-17): por eso
 * los números y los textos de 5 dígitos se leen como serial de Excel.
 */
export function fechaCelda(valor: CellValue): Date | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (valor instanceof Date) return fechaRazonable(valor);
  if (typeof valor === 'number') return fechaDeSerialExcel(valor);
  if (typeof valor === 'object' && 'result' in valor) {
    const resultado = valor.result;
    if (resultado instanceof Date) return fechaRazonable(resultado);
    if (typeof resultado === 'number') return fechaDeSerialExcel(resultado);
  }
  const texto = textoCelda(valor).trim();
  if (!texto) return null;
  if (/^\d{5}(\.\d+)?$/.test(texto)) return fechaDeSerialExcel(Number(texto));
  const fecha = new Date(texto);
  return Number.isNaN(fecha.getTime()) ? null : fechaRazonable(fecha);
}

/** Convierte el valor crudo de una celda de ExcelJS (string, number, Date, fórmula, rich text) a texto plano. */
export function textoCelda(valor: CellValue): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'object') {
    if (valor instanceof Date) return valor.toISOString();
    if ('richText' in valor) return valor.richText.map((r) => r.text).join('');
    if ('result' in valor) {
      const resultado = valor.result;
      if (resultado === undefined) return '';
      if (resultado instanceof Date) return resultado.toISOString();
      if (typeof resultado === 'object') return '';
      return String(resultado);
    }
    if ('text' in valor) return String(valor.text);
    return '';
  }
  return String(valor);
}
