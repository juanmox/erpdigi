import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Estados que se pueden poner a mano. MONTADO sale solo de montar y
 * CONSUMIDO_FUERA tiene su propio camino, con su motivo en la tabla.
 */
export const ESTADOS_EDITABLES = [
  'EN_BODEGA',
  'AGOTADO',
  'DESCARTADO',
] as const;
export type EstadoEditable = (typeof ESTADOS_EDITABLES)[number];

/** Corregir el estado en que quedó un rollo (por ejemplo, al desmontarlo). */
export class CambiarEstadoRolloDto {
  @IsIn(ESTADOS_EDITABLES)
  estado!: EstadoEditable;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3, { message: 'Escribí por qué se corrige (mínimo 3 letras)' })
  @MaxLength(200)
  motivo!: string;
}
