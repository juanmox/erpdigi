/** Lo que se trae de una reposición para mostrarla, imprimirla o espejarla. */
export const INCLUDE_REPOSICION = {
  // Planta de origen (DT1 / DT2). Null en las anteriores al 2026-12-02 y en empresas sin áreas.
  area: true,
  departamento: true,
  defecto: true,
  empleado: true,
  impresora: true,
  calandra: true,
  // Con el código de su insumo: es el que se imprime en la requisición de bodega.
  tipoPapel: { include: { insumo: { select: { codigo: true } } } },
  insumoTela: true,
  // Las lineas de material, con su insumo y unidad resueltos: la pantalla y
  // el impreso los necesitan, y la unidad NO se guarda en la linea — se lee
  // del catalogo, para que no se desincronice.
  reposicionInsumos: {
    include: {
      insumo: {
        select: {
          idInsumo: true,
          codigo: true,
          descripcion: true,
          unidad: { select: { nombre: true } },
        },
      },
    },
    orderBy: { idReposicionInsumo: 'asc' },
  },
  // Los defectos (1..N) con su departamento y responsable. `departamento`, `defecto` y
  // `empleado` de arriba son los del defecto 1 ("principal"): los consumidores que no
  // saben de varios defectos siguen funcionando con esos.
  defectos: {
    include: {
      defecto: true,
      departamento: true,
      empleado: true,
      // El consumo propio de cada defecto.
      insumoTela: {
        select: { idInsumo: true, codigo: true, descripcion: true },
      },
      impresora: { select: { idImpresora: true, codigo: true } },
      tipoPapel: {
        select: { nombre: true, insumo: { select: { codigo: true } } },
      },
      // ⚠️ `select` y no `include`: el rollo y su factura llevan el COSTO del papel, y esto
      // viaja al navegador de cualquiera que pueda ver reposiciones.
      montajeRollo: {
        select: {
          rolloPapel: {
            select: {
              secuencia: true,
              facturaPapel: {
                select: { numeroFactura: true, totalRollos: true },
              },
            },
          },
        },
      },
    },
    orderBy: { orden: 'asc' },
  },
  // Las prendas repuestas (de todos los defectos; cada una trae `idReposicionDefecto`),
  // con ítem, producto (y su estilo) y talla resueltos.
  prendas: {
    include: {
      lineaProduccion: {
        select: { idLineaProduccion: true, codigoLine: true },
      },
      producto: {
        select: {
          idProducto: true,
          codigo: true,
          descripcion: true,
          deporte: true,
          estilo: { select: { nombre: true } },
        },
      },
      talla: { select: { idTalla: true, nombre: true, orden: true } },
      pieza: { select: { idPieza: true, nombre: true } },
    },
    orderBy: { idReposicionPrenda: 'asc' },
  },
  ordenProduccion: { include: { cliente: true } },
  requisicion: true,
} as const;
