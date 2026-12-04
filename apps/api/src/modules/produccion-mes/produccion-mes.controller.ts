import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EmpresaActual } from '../auth/decorators/empresa-actual.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import {
  AjustarBultoDto,
  MotivoDto,
  RegistrarLecturaDto,
  UnirBultosDto,
} from './dto/mes.dto';
import { MesConsultasService } from './mes-consultas.service';
import { MesMovimientosService } from './mes-movimientos.service';

const VER = 'produccion.mes.ver';
const CAPTURAR = 'produccion.movimiento.capturar';
const CORREGIR = 'produccion.movimiento.corregir';
const DIA = /^\d{4}-\d{2}-\d{2}$/;

@Controller('produccion/mes')
export class ProduccionMesController {
  constructor(
    private readonly consultas: MesConsultasService,
    private readonly movimientos: MesMovimientosService,
  ) {}

  @RequirePermissions(VER)
  @Get('catalogos')
  catalogos(@EmpresaActual() idEmpresa: number) {
    return this.consultas.catalogos(idEmpresa);
  }

  @RequirePermissions(CAPTURAR)
  @Get('leer')
  leer(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query('codigo') codigo = '',
    @Query('idEstacion') idEstacion?: string,
    @Query('accion') accion?: string,
  ) {
    const estacion = Number(idEstacion);
    return this.consultas.leer(
      codigo,
      Number.isInteger(estacion) && estacion > 0 ? estacion : undefined,
      accion === 'SALIDA' ? 'SALIDA' : 'INGRESO',
      { idUsuario: usuario.sub, idEmpresa },
    );
  }

  @RequirePermissions(CAPTURAR)
  @Post('lecturas')
  registrar(
    @Body() dto: RegistrarLecturaDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.movimientos.registrar(dto, {
      idUsuario: usuario.sub,
      idEmpresa,
    });
  }

  // Anular la propia basta con capturar; la de otra persona pide corregir.
  @RequirePermissions(CAPTURAR)
  @Post('lecturas/:id/anular')
  anular(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.movimientos.anular(
      id,
      dto.motivo,
      { idUsuario: usuario.sub, idEmpresa },
      usuario.permisos.includes(CORREGIR),
    );
  }

  @RequirePermissions(CAPTURAR)
  @Post('bultos/unir')
  unir(
    @Body() dto: UnirBultosDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.movimientos.unir(dto, { idUsuario: usuario.sub, idEmpresa });
  }

  @RequirePermissions(CORREGIR)
  @Post('bultos/:id/ajustar')
  ajustar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AjustarBultoDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.movimientos.ajustar(id, dto, {
      idUsuario: usuario.sub,
      idEmpresa,
    });
  }

  @RequirePermissions(VER)
  @Get('hojas-viajeras')
  hojas(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query('codigos') codigos?: string,
    @Query('cargadasEl') cargadasEl?: string,
  ) {
    return this.consultas.hojas(
      {
        codigos: codigos?.split(/[\s,;]+/).filter(Boolean),
        cargadasEl: cargadasEl && DIA.test(cargadasEl) ? cargadasEl : undefined,
      },
      { idUsuario: usuario.sub, idEmpresa },
    );
  }

  @RequirePermissions(VER)
  @Get('ordenes/:codigo')
  seguimiento(
    @Param('codigo') codigo: string,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.consultas.seguimiento(
      codigo,
      { idUsuario: usuario.sub, idEmpresa },
      {
        capturar: usuario.permisos.includes(CAPTURAR),
        corregir: usuario.permisos.includes(CORREGIR),
      },
    );
  }
}
