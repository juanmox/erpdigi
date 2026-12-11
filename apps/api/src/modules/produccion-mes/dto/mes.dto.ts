import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
  Max,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class MovimientoDto {
  @Type(() => Number)
  @IsInt()
  idLinea!: number;

  /** Sin bulto: lo que el ítem tiene "por iniciar" y todavía no se creó. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idBulto?: number | null;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  cantidad!: number;

  /** La línea elegida; sin ella el servidor asigna la que le toca por estilo. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idLineaPlanta?: number | null;
}

export class RegistrarLecturaDto {
  /** Lo genera el equipo: reenviarla no la duplica. */
  @IsUUID()
  idLectura!: string;

  @IsIn(['INGRESO', 'SALIDA'])
  accion!: 'INGRESO' | 'SALIDA';

  @Type(() => Number)
  @IsInt()
  idEstacion!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idArea?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  codigoLeido?: string;

  /** El tote o unipack activo: lo que se lee queda dentro. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idContenedor?: number | null;

  @IsIn(['LECTOR', 'TECLEO', 'CAMARA', 'PANTALLA'])
  origen!: 'LECTOR' | 'TECLEO' | 'CAMARA' | 'PANTALLA';

  @IsOptional()
  @IsDateString()
  fechaEquipo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivo?: string;

  /** Ya se vieron los avisos de secuencia y se mueve igual. */
  @IsOptional()
  @IsBoolean()
  confirmar?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => MovimientoDto)
  movimientos!: MovimientoDto[];
}

export class MotivoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  motivo!: string;
}

export class UnirBultosDto {
  @IsUUID()
  idLectura!: string;

  @Type(() => Number)
  @IsInt()
  idBultoDestino!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @Type(() => Number)
  @IsInt({ each: true })
  idBultos!: number[];
}

export class AjustarBultoDto extends MotivoDto {
  @IsUUID()
  idLectura!: string;

  /** La cantidad con la que debe quedar. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  cantidad!: number;
}

export class CambiarLineaDto {
  @IsUUID()
  idLectura!: string;

  /** null = sin línea. */
  @ValidateIf((o: CambiarLineaDto) => o.idLineaPlanta !== null)
  @Type(() => Number)
  @IsInt()
  idLineaPlanta!: number | null;

  /** Para mandar solo una parte; sin ella va el bulto entero. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  cantidad?: number;
}

export class UbicarContenedorDto {
  /** null = sacarlo del rack. */
  @ValidateIf((o: UbicarContenedorDto) => o.idRackNivel !== null)
  @IsInt()
  idRackNivel!: number | null;
}

/** Límite de horas de una estación; null = el de la madre o el general (24 h). */
export class HorasAtrasoDto {
  @ValidateIf((o: HorasAtrasoDto) => o.horasAtraso !== null)
  @IsInt()
  @Min(1)
  @Max(720)
  horasAtraso!: number | null;
}
