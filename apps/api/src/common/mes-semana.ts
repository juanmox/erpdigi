/**
 * La marca grande de la hoja de ruta: semana ISO de la fecha del cliente y la
 * inicial del día ("28-V"). El color se repite cada 5 semanas.
 */

/** En orden: semanas 1, 6, 11…; 2, 7, 12…; y así. */
export const COLORES_SEMANA = [
  { nombre: 'Azul cielo', hex: '#62c6f5' },
  { nombre: 'Verde', hex: '#6ed66e' },
  { nombre: 'Naranja', hex: '#ffa43b' },
  { nombre: 'Violeta', hex: '#b083e6' },
  { nombre: 'Rosa', hex: '#ff78b4' },
] as const;

// Martes es M y miércoles MI.
const INICIALES = ['D', 'L', 'M', 'MI', 'J', 'V', 'S'] as const;

const MS_DIA = 86_400_000;

/** La fecha del cliente es un día sin hora: se lee en UTC para no correrla. */
export function semanaIso(fecha: Date): number {
  const dia = Date.UTC(
    fecha.getUTCFullYear(),
    fecha.getUTCMonth(),
    fecha.getUTCDate(),
  );
  // El jueves de esa semana dice a qué año ISO pertenece.
  const jueves = new Date(
    dia + (4 - (new Date(dia).getUTCDay() || 7)) * MS_DIA,
  );
  const enero = Date.UTC(jueves.getUTCFullYear(), 0, 1);
  return Math.floor((jueves.getTime() - enero) / MS_DIA / 7) + 1;
}

export interface SemanaEntrega {
  etiqueta: string;
  semana: number;
  color: string;
  nombreColor: string;
}

export function semanaDeEntrega(fecha: Date | null): SemanaEntrega | null {
  if (!fecha) return null;
  const semana = semanaIso(fecha);
  const color = COLORES_SEMANA[(semana - 1) % COLORES_SEMANA.length];
  return {
    etiqueta: `${String(semana).padStart(2, '0')}-${INICIALES[fecha.getUTCDay()]}`,
    semana,
    color: color.hex,
    nombreColor: color.nombre,
  };
}
