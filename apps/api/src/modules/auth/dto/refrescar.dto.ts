import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';

export class RefrescarDto {
  /** La empresa en la que está esa pestaña. Es una pista: el servidor verifica el acceso. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idEmpresa?: number;
}
