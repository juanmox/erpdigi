import { OmitType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CrearReposicionDto } from './crear-reposicion.dto';

/**
 * Corrección de una reposición devuelta (o todavía sin validar). Mismos campos que
 * al crear salvo la OP: cambiar de orden es anular y crear otra.
 */
export class CorregirReposicionDto extends OmitType(CrearReposicionDto, [
  'codigoOp',
  // La ruta se elige al registrar; una devuelta que se corrige vuelve siempre al flujo.
  'sinValidacion',
] as const) {
  /** Respuesta de quien corrige a la devolución: queda en la línea de tiempo. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  nota?: string;
}

/** Tope por lote: un día pesado son ~200 reposiciones. */
const TOPE_LOTE = 300;

export class ValidarReposicionesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @Type(() => Number)
  @IsInt({ each: true })
  ids!: number[];

  /** El paso que se valida (2..6). Se manda explícito para que un lote no avance
   *  por error reposiciones que estaban en otro paso. */
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(6)
  paso!: number;
}

export class DevolverReposicionesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @Type(() => Number)
  @IsInt({ each: true })
  ids!: number[];

  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(6)
  paso!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  motivo!: string;
}

/** El número del talonario físico que corresponde a una requisición (se anota al imprimirla). */
export class TalonarioItemDto {
  @Type(() => Number)
  @IsInt()
  idReposicion!: number;

  @IsString()
  @MaxLength(30)
  numeroTalonario!: string;
}

export class ImprimirRequisicionesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @Type(() => Number)
  @IsInt({ each: true })
  ids!: number[];

  /**
   * Talonario de cada requisición que se numera por primera vez. Opcional en el
   * servidor (una pestaña con la versión anterior no lo manda); la pantalla lo pide.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TOPE_LOTE)
  @ValidateNested({ each: true })
  @Type(() => TalonarioItemDto)
  talonarios?: TalonarioItemDto[];
}

/** Confirmar que las requisiciones numeradas salieron impresas (cierra el paso 7). */
export class ConfirmarImpresionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @Type(() => Number)
  @IsInt({ each: true })
  ids!: number[];
}

/** Anotar o corregir el talonario de una requisición ya numerada. */
export class EditarTalonarioDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  numeroTalonario!: string;
}

/** Bodega deja listas las requisiciones y avisa a quienes las pidieron (paso 8). */
export class PrepararRequisicionesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @Type(() => Number)
  @IsInt({ each: true })
  ids!: number[];
}

export class EntregaItemDto {
  @Type(() => Number)
  @IsInt()
  idReposicion!: number;

  /** Quién recogió físicamente, opcional (texto libre). */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  recibidoPor?: string;

  /** Nota de bodega al entregar, opcional. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  comentario?: string;
}

/** El solicitante recogió: bodega marca la entrega (paso 9). */
export class EntregarRequisicionesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @ValidateNested({ each: true })
  @Type(() => EntregaItemDto)
  items!: EntregaItemDto[];
}

/** Autorizar de una vez lo que quedó esperando validación (modo sin validaciones). */
export class AutorizarDirectoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @Type(() => Number)
  @IsInt({ each: true })
  ids!: number[];
}

/** Prender o apagar el modo transitorio sin validaciones. */
export class ConfigurarReposicionesDto {
  @IsBoolean()
  sinValidacion!: boolean;
}

/** El consumo de UN defecto: lo captura el equipo de impresión. */
export class ConsumoDefectoDto {
  @Type(() => Number)
  @IsInt()
  idReposicionDefecto!: number;

  /** Obligatoria si el defecto gastó papel (lo valida el servicio). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idImpresora?: number;

  @Type(() => Number)
  @IsInt()
  idInsumoTela!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yardasPapel!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  yardasTela!: number;
}

export class AsignacionConsumoDto {
  @Type(() => Number)
  @IsInt()
  idReposicion!: number;

  /** TODOS los defectos de la reposición. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ConsumoDefectoDto)
  defectos!: ConsumoDefectoDto[];
}

/**
 * Asignar (o reasignar) el consumo de una o varias reposiciones. Vale mientras el papel
 * no haya salido del rollo; si la reposición ya está autorizada, descuenta en el acto.
 */
export class AsignarConsumoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TOPE_LOTE)
  @ValidateNested({ each: true })
  @Type(() => AsignacionConsumoDto)
  items!: AsignacionConsumoDto[];

  /**
   * Con motivo, la operación es una CORRECCIÓN de consumo (Auditoría y Administración,
   * `costeo.reposicion.corregir_consumo`): solo sobre lo que ya tiene consumo y sigue en
   * validación, sin devolverlo. Quien no tiene `asignar_impresora` está obligado a ponerlo.
   */
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  motivo?: string;
}

/**
 * Pasar a sin validaciones una reposición que está esperando validación: se autoriza en
 * el acto con los consumos indicados. Los `defectos` son TODOS los de la reposición y
 * van en las de reimpresión; una de materiales no lleva consumos.
 */
export class PasarSinValidacionDto {
  /** Por qué se pasa: queda en la línea de tiempo. */
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  motivo!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ConsumoDefectoDto)
  defectos?: ConsumoDefectoDto[];
}
