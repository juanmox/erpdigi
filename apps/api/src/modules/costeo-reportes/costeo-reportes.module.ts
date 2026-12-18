import { Module } from '@nestjs/common';
import { CosteoReportesController } from './costeo-reportes.controller';
import { CosteoReportesService } from './costeo-reportes.service';
import { ReposicionesAuditoriaController } from './reposiciones-auditoria.controller';
import { ReposicionesAuditoriaService } from './reposiciones-auditoria.service';

@Module({
  controllers: [CosteoReportesController, ReposicionesAuditoriaController],
  providers: [CosteoReportesService, ReposicionesAuditoriaService],
})
export class CosteoReportesModule {}
