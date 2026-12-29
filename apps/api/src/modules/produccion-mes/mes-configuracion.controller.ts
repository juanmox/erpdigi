import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EmpresaActual } from '../auth/decorators/empresa-actual.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import {
  AgregarNivelesDto,
  AsignarEstacionesDto,
  CrearContenedoresDto,
  CrearRackDto,
  EditarAliasRutaDto,
  EditarContenedorDto,
  EditarHojaRutaDto,
  EditarInterruptorAccesoDto,
  EditarLineaPlantaDto,
  EditarRackDto,
} from './dto/configuracion.dto';
import { MesConfiguracionService } from './mes-configuracion.service';

const actor = (idEmpresa: number, usuario: JwtPayload) => ({
  idUsuario: usuario.sub,
  idEmpresa,
});

/** Líneas, racks, totes, unipacks y hoja de ruta: solo quien administra el MES. */
@RequirePermissions('produccion.configurar')
@Controller('produccion/mes/configuracion')
export class MesConfiguracionController {
  constructor(private readonly servicio: MesConfiguracionService) {}

  // El color de la semana es decisión de un administrador: el permiso del método
  // sustituye al de la clase (`getAllAndOverride`), así MES_CONFIGURACION no lo recibe.
  @RequirePermissions('produccion.hoja_color.configurar')
  @Get('hoja-ruta')
  hojaRuta() {
    return this.servicio.hojaRuta();
  }

  @RequirePermissions('produccion.hoja_color.configurar')
  @Patch('hoja-ruta')
  editarHojaRuta(
    @Body() dto: EditarHojaRutaDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.editarHojaRuta(
      dto.colorSemana,
      actor(idEmpresa, usuario),
    );
  }

  // El alias de las rutas tiene su propio permiso (el del método sustituye al de la clase).
  @RequirePermissions('produccion.ruta.alias')
  @Get('rutas')
  rutas() {
    return this.servicio.rutas();
  }

  @RequirePermissions('produccion.ruta.alias')
  @Patch('rutas/:id/alias')
  editarAlias(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarAliasRutaDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.editarAlias(
      id,
      dto.alias ?? null,
      actor(idEmpresa, usuario),
    );
  }

  // ── Escanear solo en las estaciones asignadas ──
  @Get('acceso')
  acceso(@EmpresaActual() idEmpresa: number) {
    return this.servicio.acceso(idEmpresa);
  }

  @Patch('acceso/interruptor')
  editarInterruptor(
    @Body() dto: EditarInterruptorAccesoDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.editarInterruptor(
      dto.activo,
      actor(idEmpresa, usuario),
    );
  }

  @Put('acceso/usuarios/:id')
  asignarEstaciones(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AsignarEstacionesDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.asignarEstaciones(
      id,
      dto.idEstaciones,
      actor(idEmpresa, usuario),
    );
  }

  @Get('lineas')
  lineas() {
    return this.servicio.lineas();
  }

  @Post('lineas')
  crearLinea(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.crearLinea(actor(idEmpresa, usuario));
  }

  @Patch('lineas/:id')
  editarLinea(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarLineaPlantaDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.editarLinea(id, dto, actor(idEmpresa, usuario));
  }

  @Delete('lineas/:id')
  quitarLinea(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.quitarLinea(id, actor(idEmpresa, usuario));
  }

  @Get('contenedores')
  contenedores() {
    return this.servicio.contenedores();
  }

  @Post('racks')
  crearRack(
    @Body() dto: CrearRackDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.crearRack(dto, actor(idEmpresa, usuario));
  }

  @Patch('racks/:id')
  editarRack(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarRackDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.editarRack(id, dto, actor(idEmpresa, usuario));
  }

  @Delete('racks/:id')
  quitarRack(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.quitarRack(id, actor(idEmpresa, usuario));
  }

  @Post('racks/:id/niveles')
  agregarNiveles(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AgregarNivelesDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.agregarNiveles(id, dto, actor(idEmpresa, usuario));
  }

  @Delete('niveles/:id')
  quitarNivel(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.quitarNivel(id, actor(idEmpresa, usuario));
  }

  @Post('contenedores')
  crearContenedores(
    @Body() dto: CrearContenedoresDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.crearContenedores(dto, actor(idEmpresa, usuario));
  }

  @Patch('contenedores/:id')
  editarContenedor(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarContenedorDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.editarContenedor(
      id,
      dto.activo,
      actor(idEmpresa, usuario),
    );
  }

  @Delete('contenedores/:id')
  quitarContenedor(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.servicio.quitarContenedor(id, actor(idEmpresa, usuario));
  }
}
