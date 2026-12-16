import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export const MAXIMO_FILAS_USUARIOS = 500;

/**
 * Lo que vuelve del preview. Acá solo se valida la forma: las reglas (usuario,
 * contraseña, empresa, roles, existentes) las vuelve a evaluar el servicio
 * contra la base, porque el preview pasó por el navegador.
 */
export class FilaAplicarUsuarioDto {
  @IsInt()
  fila!: number;

  @IsString()
  @MaxLength(60)
  username!: string;

  @IsString()
  @MaxLength(150)
  nombreCompleto!: string;

  @IsString()
  @MaxLength(150)
  email!: string;

  @IsString()
  @MaxLength(100)
  password!: string;

  @IsString()
  @MaxLength(30)
  empresaCodigo!: string;

  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  roles!: string[];
}

export class AplicarImportarUsuariosDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAXIMO_FILAS_USUARIOS)
  @ValidateNested({ each: true })
  @Type(() => FilaAplicarUsuarioDto)
  filas!: FilaAplicarUsuarioDto[];
}
