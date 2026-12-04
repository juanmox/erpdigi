import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ConsumoRollosReporteService } from './consumo-rollos-reporte.service';
import { ConsumosReporteService } from './consumos-reporte.service';
import { CosteoRollosController } from './costeo-rollos.controller';
import { CosteoRollosService } from './costeo-rollos.service';

@Module({
  imports: [AuditoriaModule],
  controllers: [CosteoRollosController],
  providers: [
    CosteoRollosService,
    ConsumoRollosReporteService,
    ConsumosReporteService,
  ],
  exports: [CosteoRollosService],
})
export class CosteoRollosModule {}
