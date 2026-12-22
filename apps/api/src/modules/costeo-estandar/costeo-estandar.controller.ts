import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EmpresaActual } from '../auth/decorators/empresa-actual.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { CosteoEstandarService } from './costeo-estandar.service';
import { AplicarImportarConsumoEstandarDto } from './dto/aplicar-importar.dto';
import { CrearConsumoEstandarDto } from './dto/crear-consumo-estandar.dto';
import { FuentePapelDto } from './dto/fuente-papel.dto';
import { FuentePapelService } from './fuente-papel.service';

@Controller('costeo/estandar')
export class CosteoEstandarController {
  constructor(
    private readonly service: CosteoEstandarService,
    private readonly fuente: FuentePapelService,
  ) {}

  // ---------- Papel desde la receta ----------

  @RequirePermissions('costeo.estandar.ver')
  @Get('comparacion-receta')
  comparacion(@EmpresaActual() idEmpresa: number) {
    return this.fuente.comparacion(idEmpresa);
  }

  @RequirePermissions('costeo.estandar.ver')
  @Get('comparacion-receta/excel')
  async comparacionExcel(
    @EmpresaActual() idEmpresa: number,
    @Res() res: Response,
  ) {
    const buffer = await this.fuente.excel(idEmpresa);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="receta_vs_estandar.xlsx"',
    );
    res.send(buffer);
  }

  @RequirePermissions('costeo.estandar.ver')
  @Get('fuente-papel')
  estadoFuente(@EmpresaActual() idEmpresa: number) {
    return this.fuente.estado(idEmpresa);
  }

  @RequirePermissions('costeo.consumo.configurar_fuente')
  @Patch('fuente-papel')
  cambiarFuente(
    @EmpresaActual() idEmpresa: number,
    @Body() dto: FuentePapelDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.fuente.cambiar(idEmpresa, dto.activo, usuario.sub);
  }

  @RequirePermissions('costeo.estandar.ver')
  @Get()
  listar(
    @Query('producto') producto?: string,
    @Query('historial') historial?: string,
  ) {
    return this.service.listar(producto, historial === 'true');
  }

  @RequirePermissions('costeo.estandar.ver')
  @Get('plantilla-importar')
  async plantilla(@Res() res: Response) {
    const buffer = await this.service.plantillaImportar();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="plantilla_consumo_estandar.xlsx"',
    );
    res.send(buffer);
  }

  @RequirePermissions('costeo.estandar.administrar')
  @Post('importar/preview')
  previewImportar(@Req() req: Request) {
    return this.service.previewImportar(req.body as Buffer);
  }

  @RequirePermissions('costeo.estandar.administrar')
  @Post('importar/aplicar')
  // El cuerpo se tipa con una CLASE, no con la interfaz del preview: las
  // interfaces se borran al compilar, así que el ValidationPipe global no
  // validaba nada de lo que llegaba acá.
  aplicarImportar(
    @Body() dto: AplicarImportarConsumoEstandarDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.aplicarImportar(dto.filas, usuario.sub);
  }

  @RequirePermissions('costeo.estandar.administrar')
  @Post()
  crear(
    @Body() dto: CrearConsumoEstandarDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.crear(dto, usuario.sub);
  }
}
