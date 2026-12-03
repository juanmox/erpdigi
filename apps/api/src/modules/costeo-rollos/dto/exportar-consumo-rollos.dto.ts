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

export const ESTADOS_MONTAJE = ['todos', 'abiertos', 'cerrados'] as const;
export const ESTADOS_ROLLO = [
  'EN_BODEGA',
  'MONTADO',
  'AGOTADO',
  'DESCARTADO',
  'CONSUMIDO_FUERA',
] as const;
export const ORIGENES_CONSUMO = [
  'PRODUCCION',
  'REPOSICION',
  'EN_BLANCO',
] as const;

/**
 * Filtros del informe de consumo de papel. Todos opcionales: sin ninguno exporta
 * todo lo registrado.
 *
 * Hay dos clases de filtro y conviene no mezclarlas:
 *  - del CONSUMO (se aplican a los registros de papel): fechas, impresora, tipo
 *    de papel, origen, anulados;
 *  - del MONTAJE (se aplican a las sesiones de rollo en impresora): quién montó,
 *    quién desmontó, abierto/cerrado, cambio de turno, estado del rollo. Cuando
 *    se usa alguno, el consumo que se exporta es solo el de esos montajes.
 */
export class ExportarConsumoRollosDto {
  /** Primer día (inclusive), en hora de Guatemala. */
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
  idTipoPapel?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idImpresora?: number;

  /** Quién montó el rollo. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  montadoPor?: number;

  /** Quién lo desmontó. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  desmontadoPor?: number;

  @IsOptional()
  @IsIn(ESTADOS_MONTAJE)
  estadoMontaje?: (typeof ESTADOS_MONTAJE)[number];

  /** Estado en que está HOY el rollo. */
  @IsOptional()
  @IsIn(ESTADOS_ROLLO)
  estadoRollo?: (typeof ESTADOS_ROLLO)[number];

  /** Solo montajes cerrados por alguien distinto de quien los montó. */
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  soloCambioTurno?: boolean;

  @IsOptional()
  @IsIn(ORIGENES_CONSUMO)
  origen?: (typeof ORIGENES_CONSUMO)[number];

  /** Incluir en el detalle los registros anulados (marcados). Nunca suman. */
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  incluirAnulados?: boolean;
}
