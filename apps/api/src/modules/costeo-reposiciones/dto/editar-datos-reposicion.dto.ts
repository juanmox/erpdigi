import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class EditarDefectoDto {
  @Type(() => Number)
  @IsInt()
  idReposicionDefecto!: number;

  @Type(() => Number)
  @IsInt()
  idDefecto!: number;

  @Type(() => Number)
  @IsInt()
  idDepartamento!: number;
}

/**
 * Lo que un administrador puede corregir de una reposición ya registrada: solo datos
 * que NO mueven papel ni tela. Para cambiar yardas, prendas u OP se anula y se
 * registra de nuevo. Se manda el estado completo de estos campos, no un delta.
 */
export class EditarDatosReposicionDto {
  @IsString()
  @MinLength(5, { message: 'Explicá en pocas palabras por qué se edita.' })
  @MaxLength(300)
  motivo!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idArea?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idCalandra?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  bodegaSac?: string;

  @IsOptional()
  @IsString()
  comentario?: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EditarDefectoDto)
  defectos!: EditarDefectoDto[];
}
