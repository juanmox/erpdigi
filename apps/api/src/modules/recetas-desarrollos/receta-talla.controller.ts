import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { RecetaTallaExcelService } from './receta-talla-excel.service';
import { RecetaTallaService } from './receta-talla.service';
import {
  AplicarImportTallaDto,
  CopiarDto,
  CorridoDto,
  LiberarDto,
  ReabrirDto,
  ValidarDto,
  ValoresDto,
  VariaDto,
} from './dto/receta-talla.dto';

@Controller('recetas/receta-talla')
export class RecetaTallaController {
  constructor(
    private readonly service: RecetaTallaService,
    private readonly excel: RecetaTallaExcelService,
  ) {}

  // Las rutas fijas van antes que ':id' (Nest resuelve por orden de declaración).

  @RequirePermissions('recetas.catalogo.ver')
  @Get('pendientes')
  pendientes(
    @Query('q') q?: string,
    @Query('soloPendientes') soloPendientes?: string,
  ) {
    return this.service.pendientes({
      q,
      soloPendientes: soloPendientes === 'true',
    });
  }

  @RequirePermissions('recetas.recetas.editar')
  @Get('prellenar')
  previewPrellenar(@CurrentUser() usuario: JwtPayload) {
    return this.service.previewPrellenar(usuario.sub);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Post('prellenar')
  prellenar(@CurrentUser() usuario: JwtPayload) {
    return this.service.prellenar(usuario.sub);
  }

  @RequirePermissions('recetas.catalogo.ver')
  @Get('excel')
  async exportar(
    @Res() res: Response,
    @Query('q') q?: string,
    @Query('soloPendientes') soloPendientes?: string,
    @Query('id') id?: string,
    @Query('limite') limite?: string,
  ) {
    const buffer = await this.excel.exportar({
      q,
      soloPendientes: soloPendientes === 'true',
      id: id ? Number(id) || undefined : undefined,
      limite: limite ? Number(limite) || undefined : undefined,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="recetas_por_talla.xlsx"',
    );
    res.send(buffer);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Post('importar/preview')
  previewImportar(@Req() req: Request) {
    return this.excel.preview(req.body as Buffer);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Post('importar/aplicar')
  aplicarImportar(
    @Body() dto: AplicarImportTallaDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.excel.aplicar(dto.filas, usuario.sub);
  }

  @RequirePermissions('recetas.catalogo.ver')
  @Get(':id')
  matriz(@Param('id', ParseIntPipe) id: number) {
    return this.service.matriz(id);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Put(':id/corrido')
  corrido(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CorridoDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.guardarCorrido(id, dto.idsTalla, usuario.sub);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Patch(':id/lineas/:idLinea/varia')
  varia(
    @Param('id', ParseIntPipe) id: number,
    @Param('idLinea', ParseIntPipe) idLinea: number,
    @Body() dto: VariaDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.cambiarVaria(id, idLinea, dto.varia, usuario.sub);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Put(':id/valores')
  valores(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ValoresDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.guardarValores(id, dto.valores, usuario.sub);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Post(':id/validar')
  validar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ValidarDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.validar(id, dto.idTalla, usuario.sub);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Post(':id/copiar')
  copiar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CopiarDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.copiar(
      id,
      dto.codigoOrigen,
      dto.completa ?? false,
      usuario.sub,
    );
  }

  @RequirePermissions('recetas.catalogo.ver')
  @Get(':id/etiquetas')
  previewEtiquetas(@Param('id', ParseIntPipe) id: number) {
    return this.service.previewEtiquetas(id);
  }

  @RequirePermissions('recetas.recetas.editar')
  @Post(':id/etiquetas')
  aplicarEtiquetas(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.aplicarEtiquetas(id, usuario.sub);
  }

  @RequirePermissions('recetas.talla.liberar')
  @Post(':id/liberar')
  liberar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LiberarDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.liberar(id, dto.idTalla, dto.motivo, usuario.sub);
  }

  @RequirePermissions('recetas.talla.liberar')
  @Post(':id/reabrir')
  reabrir(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReabrirDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.reabrir(id, dto.idTalla, dto.motivo, usuario.sub);
  }
}
