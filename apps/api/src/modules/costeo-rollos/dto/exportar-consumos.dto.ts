import { PickType } from '@nestjs/mapped-types';
import { ExportarConsumoRollosDto } from './exportar-consumo-rollos.dto';

/**
 * Filtros del reporte «Consumos»: solo los del consumo. Los de montaje (quién
 * montó o desmontó, situación, estado del rollo) son del informe completo, cuyas
 * hojas sí hablan de montajes.
 */
export class ExportarConsumosDto extends PickType(ExportarConsumoRollosDto, [
  'desde',
  'hasta',
  'idTipoPapel',
  'idImpresora',
  'origen',
  'incluirAnulados',
] as const) {}
