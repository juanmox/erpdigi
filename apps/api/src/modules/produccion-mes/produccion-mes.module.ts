import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { MesAccesoService } from './mes-acceso.service';
import { MesConfiguracionController } from './mes-configuracion.controller';
import { MesConfiguracionService } from './mes-configuracion.service';
import { MesConsultasService } from './mes-consultas.service';
import { MesDashboardService } from './mes-dashboard.service';
import { MesEstacionesService } from './mes-estaciones.service';
import { MesMovimientosService } from './mes-movimientos.service';
import { ProduccionMesController } from './produccion-mes.controller';

@Module({
  imports: [AuditoriaModule],
  controllers: [ProduccionMesController, MesConfiguracionController],
  providers: [
    MesAccesoService,
    MesConsultasService,
    MesMovimientosService,
    MesEstacionesService,
    MesDashboardService,
    MesConfiguracionService,
  ],
})
export class ProduccionMesModule {}
