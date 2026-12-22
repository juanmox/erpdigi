import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { CosteoEstandarController } from './costeo-estandar.controller';
import { CosteoEstandarService } from './costeo-estandar.service';
import { FuentePapelService } from './fuente-papel.service';

@Module({
  imports: [AuditoriaModule],
  controllers: [CosteoEstandarController],
  providers: [CosteoEstandarService, FuentePapelService],
  exports: [CosteoEstandarService],
})
export class CosteoEstandarModule {}
