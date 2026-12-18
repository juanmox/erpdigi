import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Min,
} from 'class-validator';

/** `aaaa-mm-dd`: un día calendario, no un instante. */
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Un query string manda `'true'`/`'false'` como texto: `Boolean('false')` es `true`. */
const aBooleano = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

export const TIPOS_AUDITORIA = ['REIMPRESION', 'MATERIALES'] as const;
export const ESTADOS_AUDITORIA = ['autorizadas', 'todas'] as const;

/**
 * Filtros del reporte de reposiciones para auditoría. Todos opcionales: sin
 * ninguno exporta todas las reposiciones autorizadas.
 */
export class ExportarReposicionesDto {
  /** Primer día (inclusive), en hora de Guatemala, sobre la fecha de la reposición. */
  @IsOptional()
  @Matches(DIA, { message: 'desde debe tener el formato aaaa-mm-dd' })
  desde?: string;

  /** Último día (inclusive), en hora de Guatemala. */
  @IsOptional()
  @Matches(DIA, { message: 'hasta debe tener el formato aaaa-mm-dd' })
  hasta?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idCliente?: number;

  /** Subcliente de las PRENDAS repuestas (la reposición es de la orden entera). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idSubcliente?: number;

  /** Planta de origen (DT1 / DT2). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idArea?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idDepartamento?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idDefecto?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idImpresora?: number;

  /** REIMPRESION = papel y tela; MATERIALES = lleva algún material (sola o con tela). */
  @IsOptional()
  @IsIn(TIPOS_AUDITORIA)
  tipo?: (typeof TIPOS_AUDITORIA)[number];

  /**
   * `autorizadas` (por defecto): las que ya consumieron, o sea las que cuenta el reporte de
   * costeo. `todas`: también las que esperan validación o fueron devueltas.
   */
  @IsOptional()
  @IsIn(ESTADOS_AUDITORIA)
  estado?: (typeof ESTADOS_AUDITORIA)[number];

  /** Incluye las anuladas, marcadas como tales. */
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  incluirAnuladas?: boolean;
}
