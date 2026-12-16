import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { EmpresaActual } from '../auth/decorators/empresa-actual.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AplicarImportarUsuariosDto } from './dto/aplicar-importar-usuarios.dto';
import { AsignarRolDto } from './dto/asignar-rol.dto';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { EditarUsuarioDto } from './dto/editar-usuario.dto';
import { EstablecerPasswordDto } from './dto/establecer-password.dto';
import { UsuariosImportService } from './usuarios-import.service';
import { UsuariosService } from './usuarios.service';

@RequirePermissions('plataforma.usuarios.administrar')
@Controller('usuarios')
export class UsuariosController {
  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly importacion: UsuariosImportService,
  ) {}

  @Get()
  listar() {
    return this.usuariosService.listar();
  }

  // Antes de @Get(':id'): si no, "plantilla-importar" caería en el parámetro.
  @Get('plantilla-importar')
  async plantillaImportar(@Res() res: Response) {
    const buffer = await this.importacion.plantilla();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="plantilla_usuarios.xlsx"',
    );
    res.send(buffer);
  }

  @Post('importar/preview')
  previewImportar(@Req() req: Request, @EmpresaActual() idEmpresa: number) {
    return this.importacion.preview(req.body as Buffer, idEmpresa);
  }

  @Post('importar/aplicar')
  aplicarImportar(
    @Body() dto: AplicarImportarUsuariosDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.importacion.aplicar(dto.filas, idEmpresa, usuario.sub);
  }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.usuariosService.obtener(id);
  }

  @Post()
  crear(@Body() dto: CrearUsuarioDto, @CurrentUser() usuario: JwtPayload) {
    return this.usuariosService.crear(dto, usuario.sub);
  }

  @Patch(':id')
  editar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarUsuarioDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.usuariosService.editar(id, dto, usuario.sub);
  }

  @Post(':id/roles')
  asignarRol(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AsignarRolDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.usuariosService.asignarRol(id, dto, usuario.sub);
  }

  @Delete(':id/roles/:idEmpresa/:idRol')
  quitarRol(
    @Param('id', ParseIntPipe) id: number,
    @Param('idEmpresa', ParseIntPipe) idEmpresa: number,
    @Param('idRol', ParseIntPipe) idRol: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.usuariosService.quitarRol(id, idEmpresa, idRol, usuario.sub);
  }

  @Patch(':id/desactivar')
  desactivar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.usuariosService.desactivar(id, usuario.sub);
  }

  @Patch(':id/activar')
  activar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.usuariosService.activar(id, usuario.sub);
  }

  @Patch(':id/password')
  establecerPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EstablecerPasswordDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.usuariosService.establecerPassword(id, dto, usuario.sub);
  }
}
