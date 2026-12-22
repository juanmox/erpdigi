import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CorridoDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  idsTalla: number[];
}

export class VariaDto {
  @IsBoolean()
  varia: boolean;
}

export class ValorTallaDto {
  @IsInt()
  idLinea: number;

  @IsInt()
  idTalla: number;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  consumo: number;
}

export class ValoresDto {
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => ValorTallaDto)
  valores: ValorTallaDto[];
}

export class ValidarDto {
  @IsOptional()
  @IsInt()
  idTalla?: number;
}

export class CopiarDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  codigoOrigen: string;

  /** Agregar además los insumos que la receta no tiene. */
  @IsOptional()
  @IsBoolean()
  completa?: boolean;
}

export class LiberarDto {
  @IsInt()
  idTalla: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}

export class ReabrirDto {
  @IsInt()
  idTalla: number;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  motivo: string;
}

export class FilaImportTallaDto {
  @IsInt()
  idDesarrollo: number;

  @IsInt()
  idLinea: number;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ValorImportDto)
  valores: ValorImportDto[];

  @IsBoolean()
  revisado: boolean;
}

export class ValorImportDto {
  @IsInt()
  idTalla: number;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  consumo: number;
}

export class AplicarImportTallaDto {
  @IsArray()
  @ArrayMaxSize(20000)
  @ValidateNested({ each: true })
  @Type(() => FilaImportTallaDto)
  filas: FilaImportTallaDto[];
}
