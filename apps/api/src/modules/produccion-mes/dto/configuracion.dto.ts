import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const recortado = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class EditarLineaPlantaDto {
  @IsOptional()
  @Transform(recortado)
  @IsString()
  @MaxLength(60)
  nombre?: string | null;

  @IsOptional()
  @IsBoolean()
  activa?: boolean;

  /** El conjunto completo de estilos que hace la línea. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @Type(() => Number)
  @IsInt({ each: true })
  estilos?: number[];
}

export class CrearRackDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{1,3}$/, {
    message: 'El código del rack son de 1 a 3 letras, sin números',
  })
  codigo!: string;

  @IsOptional()
  @Transform(recortado)
  @IsString()
  @MaxLength(60)
  nombre?: string | null;

  @IsInt()
  idEstacion!: number;

  @IsInt()
  @Min(0)
  @Max(50)
  niveles!: number;
}

export class EditarRackDto {
  @Transform(recortado)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  nombre?: string | null;
}

export class AgregarNivelesDto {
  @IsInt()
  @Min(1)
  @Max(50)
  cantidad!: number;
}

export class CrearContenedoresDto {
  @IsIn(['TOTE', 'UNIPACK'])
  tipo!: 'TOTE' | 'UNIPACK';

  @IsInt()
  @Min(1)
  @Max(200)
  cantidad!: number;
}

export class EditarHojaRutaDto {
  @IsBoolean()
  colorSemana!: boolean;
}

export class EditarContenedorDto {
  @IsBoolean()
  activo!: boolean;
}
