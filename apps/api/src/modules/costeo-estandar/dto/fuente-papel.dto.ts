import { IsBoolean } from 'class-validator';

export class FuentePapelDto {
  @IsBoolean()
  activo: boolean;
}
