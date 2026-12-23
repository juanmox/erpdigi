import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ReferenciasModule } from '../recetas-referencias/referencias.module';
import { ProductosController } from './productos.controller';
import { ProductosSeccionesService } from './productos-secciones.service';
import { ProductosService } from './productos.service';

@Module({
  imports: [AuditoriaModule, ReferenciasModule],
  controllers: [ProductosController],
  providers: [ProductosService, ProductosSeccionesService],
  exports: [ProductosService],
})
export class ProductosModule {}
