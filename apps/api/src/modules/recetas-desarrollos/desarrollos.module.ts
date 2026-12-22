import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { DesarrollosImportService } from './desarrollos-import.service';
import { DesarrollosController } from './desarrollos.controller';
import { DesarrollosService } from './desarrollos.service';
import { RecetaTallaExcelService } from './receta-talla-excel.service';
import { RecetaTallaController } from './receta-talla.controller';
import { RecetaTallaService } from './receta-talla.service';

@Module({
  imports: [AuditoriaModule],
  controllers: [DesarrollosController, RecetaTallaController],
  providers: [
    DesarrollosService,
    DesarrollosImportService,
    RecetaTallaService,
    RecetaTallaExcelService,
  ],
  exports: [DesarrollosService],
})
export class DesarrollosModule {}
