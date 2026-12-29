/**
 * Cómo se leen la Ruta y el Tipo de orden que llegan como texto (plantilla de
 * Órdenes o edición de un ítem). Una sola implementación para el preview, el
 * aplicar y la edición: si cada uno interpretara distinto, el preview prometería
 * algo que después no se guarda.
 *
 * Los valores se resuelven contra el catálogo de la base, así que agregar un tipo
 * o una ruta no exige tocar este archivo.
 */

export interface TipoOrdenCatalogo {
  idTipoOrden: number;
  codigo: string;
  nombre: string;
  activo: boolean;
}

export interface RutaCatalogo {
  idRuta: number;
  numero: number;
  nombre: string;
  /** Nombre que se ve en pantalla en lugar del oficial. */
  alias?: string | null;
  activa: boolean;
}

/** El nombre con que se ve una ruta: su alias si lo tiene. */
export function nombreDeRuta(r: {
  nombre: string;
  alias?: string | null;
}): string {
  return r.alias?.trim() || r.nombre;
}

/** El id de NORMAL, el default de `linea_produccion.id_tipo_orden`. */
export const CODIGO_TIPO_NORMAL = 'NORMAL';

/** Sin tildes, en mayúsculas y solo letras y números. */
function clave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** Formas de escribirlo que no son ni el código ni el nombre del catálogo. */
const ALIAS_TIPO_ORDEN: Record<string, string> = {
  MUESTRAS: 'MUESTRA',
  SAMPLE: 'MUESTRA',
};

export type ResultadoTipoOrden =
  { ok: true; tipo: TipoOrdenCatalogo } | { ok: false; motivo: string };

/**
 * Vacío = Normal. Acepta el código (`RUSH`, también `"RUSH"` o `!!RUSH!!`, que es
 * como llegan en las plantillas reales) o el nombre (`Urgente`, `Ship to Home`).
 */
export function resolverTipoOrden(
  texto: string | null | undefined,
  catalogo: readonly TipoOrdenCatalogo[],
): ResultadoTipoOrden {
  const k = clave(texto ?? '');
  const buscado = k === '' ? CODIGO_TIPO_NORMAL : (ALIAS_TIPO_ORDEN[k] ?? k);
  const tipo = catalogo.find(
    (t) => clave(t.codigo) === buscado || clave(t.nombre) === buscado,
  );
  if (!tipo) {
    const validos = catalogo
      .filter((t) => t.activo)
      .map((t) =>
        t.codigo === t.nombre.toUpperCase()
          ? t.nombre
          : `${t.nombre} (${t.codigo})`,
      )
      .join(', ');
    return {
      ok: false,
      motivo: `Tipo de orden "${texto}" no reconocido. Usá: ${validos}, o dejá la celda vacía.`,
    };
  }
  if (!tipo.activo)
    return {
      ok: false,
      motivo: `El tipo de orden "${tipo.nombre}" está retirado`,
    };
  return { ok: true, tipo };
}

export type ResultadoRuta =
  { ok: true; ruta: RutaCatalogo | null } | { ok: false; motivo: string };

/** Vacío = sin ruta. Acepta `3`, `R3`, `Ruta 3` su nombre o su alias. */
export function resolverRuta(
  texto: string | null | undefined,
  catalogo: readonly RutaCatalogo[],
): ResultadoRuta {
  const k = clave(texto ?? '');
  if (k === '') return { ok: true, ruta: null };
  const numero = /^(?:RUTA|R)?(\d+)$/.exec(k)?.[1];
  const ruta = numero
    ? catalogo.find((r) => r.numero === Number(numero))
    : catalogo.find(
        (r) => clave(r.nombre) === k || (!!r.alias && clave(r.alias) === k),
      );
  if (!ruta) {
    const validas = catalogo
      .filter((r) => r.activa)
      .map((r) => r.numero)
      .join(', ');
    return {
      ok: false,
      motivo: `Ruta "${texto}" no existe. Usá un número de ruta (${validas}) o dejá la celda vacía.`,
    };
  }
  if (!ruta.activa)
    return { ok: false, motivo: `La ruta ${ruta.numero} está retirada` };
  return { ok: true, ruta };
}
