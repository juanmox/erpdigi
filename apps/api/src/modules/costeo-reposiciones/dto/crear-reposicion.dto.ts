import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const TIPOS_REPOSICION = ['REIMPRESION', 'MATERIALES'] as const;
export type TipoReposicion = (typeof TIPOS_REPOSICION)[number];

/** Las opciones de la columna "DESPACHOS" de la hoja FR-RE-0002 (lista estricta allá). */
export const PRIORIDADES_DESPACHO = [
  'EXPORTACIÓN - PRIORIDAD 1',
  'COSTURA - PRIORIDAD 2',
  'PRECONFECCION - PRIORIDAD 3',
] as const;

/** Una línea de material de una reposición tipo MATERIALES. */
export class MaterialReposicionDto {
  @Type(() => Number)
  @IsInt()
  idInsumo!: number;

  /**
   * En la unidad del insumo, que se lee del catálogo y NO se manda: de los 443
   * materiales, 248 están en UNIDAD y 195 en YARDAS.
   */
  @Type(() => Number)
  @IsNumber()
  @Min(0.0001)
  cantidad!: number;
}

/**
 * Una PRENDA repuesta: ÍTEM de la orden + talla + pieza + cuántas ("de la talla L del
 * ítem 7013425919-2, 3 mangas"). Va dentro del defecto que la causó.
 *
 * Se elige por ÍTEM y no por producto: el mismo producto aparece en varios ítems de
 * una orden, y el ítem es lo que el operario ve en la OP impresa. El servidor verifica
 * que el ítem sea de esa orden y que la talla exista en ese ítem.
 */
export class PrendaReposicionDto {
  @Type(() => Number)
  @IsInt()
  idLineaProduccion!: number;

  @Type(() => Number)
  @IsInt()
  idTalla!: number;

  /** Del catálogo de piezas (costeo.pieza); "PRENDA COMPLETA" es una de ellas. */
  @Type(() => Number)
  @IsInt()
  idPieza!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  cantidad!: number;
}

/**
 * Un DEFECTO de la reposición, con su departamento, responsable y prendas.
 *
 * Impresora, tela y yardas SOLO viajan al registrar SIN validaciones, donde quien registra
 * los captura en el mismo formulario y el papel sale del rollo en ese acto. Con
 * validaciones no se mandan: los asigna el equipo de impresión después
 * (POST asignar-consumo), que es quien monta y sabe cuánto se gastó. El servidor rechaza
 * (400) los consumos que llegan por la ruta con validaciones.
 *
 * En una reposición de MATERIALES las prendas son OPCIONALES: reponer una etiqueta no
 * implica reemplazar la prenda. En REIMPRESION, si la orden tiene ítems, cada defecto
 * exige prendas.
 */
export class DefectoReposicionDto {
  @Type(() => Number)
  @IsInt()
  idDefecto!: number;

  @Type(() => Number)
  @IsInt()
  idDepartamento!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idEmpleado?: number;

  /** Obligatoria si el defecto gastó papel (la valida el servicio). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idImpresora?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idInsumoTela?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yardasPapel?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yardasTela?: number;

  /** Tope de 50, defensivo: una requisición real lleva unas pocas. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PrendaReposicionDto)
  prendas?: PrendaReposicionDto[];
}

export class CrearReposicionDto {
  @IsDateString()
  fecha!: string;

  // Formato "26OP014154" — se resuelve en el servidor contra el maestro
  // (§6.1 corrección #3: "validar la OP contra el maestro, si no existe
  // mostrar error claro, no crear basura").
  @IsString()
  @MinLength(1)
  codigoOp!: string;

  /**
   * REIMPRESION (papel + tela, que puede llevar además `materiales`) o MATERIALES (solo
   * N insumos, sin papel ni tela). Desde 2026-12-18 los materiales conviven con la tela.
   *
   * ⚠️ El tipo decide qué se exige, pero las reglas se verifican contra lo que
   * de verdad llegó, no contra este campo: si el servicio confiara en él, un
   * cliente podría saltarse la validación mandando el tipo que le conviene.
   * Por defecto REIMPRESION, que es lo que eran las 3,623 existentes.
   */
  @IsOptional()
  @IsIn(TIPOS_REPOSICION)
  tipo?: TipoReposicion;

  /**
   * Los defectos (1..N). El departamento y el responsable del defecto 1 quedan como los
   * "principales" de la reposición. Tope de 50, defensivo (no hay tope de negocio).
   */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DefectoReposicionDto)
  defectos!: DefectoReposicionDto[];

  @IsOptional()
  @IsString()
  bodegaSac?: string;

  /**
   * Planta de la que sale la reposición (Digitexsa 1 / Digitexsa 2), una por reposición.
   * Es OPCIONAL en el DTO a propósito: que sea obligatoria depende de la EMPRESA (Digitalpro
   * no tiene áreas), y eso solo lo sabe el servicio. Un decorador no puede decidirlo.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idArea?: number;

  // Datos de la hoja FR-RE-0002: solo cuentan si la planta elegida la usa
  // (`area_reposicion.hoja_solicitudes`); cuáles son obligatorios lo decide el servicio.
  /** Día calendario `aaaa-mm-dd`. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La fecha de exportación no es válida.',
  })
  fechaExportacion?: string;

  @IsOptional()
  @IsIn(PRIORIDADES_DESPACHO)
  prioridadDespacho?: string;

  /** Quién pide la reposición (persona o área). */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  solicitante?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idCalandra?: number;

  /**
   * Las líneas de una reposición MATERIALES. El tope de 50 es defensivo: una
   * requisición real lleva unas pocas, y sin límite un POST armado a mano
   * podría mandar miles dentro de una sola transacción.
   */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => MaterialReposicionDto)
  materiales?: MaterialReposicionDto[];

  @IsOptional()
  @IsString()
  comentario?: string;

  /**
   * La ruta que eligió quien registra: `true` = SIN validaciones (el papel sale del rollo y
   * se copia a Sheets al registrar, con los consumos de cada defecto); `false` = con
   * validaciones. Solo la puede pedir `true` quien tenga `costeo.reposicion.sin_validacion`
   * (403 si no). Sin este campo (una pestaña con la versión anterior) se mantiene el
   * comportamiento previo: quien tiene el permiso registra sin validaciones y el consumo
   * lo asigna impresión después.
   */
  @IsOptional()
  @IsBoolean()
  sinValidacion?: boolean;
}
