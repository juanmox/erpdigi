import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { MesConsultasService } from './mes-consultas.service';
import { MesMovimientosService } from './mes-movimientos.service';
import { ProduccionMesController } from './produccion-mes.controller';

@Module({
  imports: [AuditoriaModule],
  controllers: [ProduccionMesController],
  providers: [MesConsultasService, MesMovimientosService],
})
export class ProduccionMesModule {}
