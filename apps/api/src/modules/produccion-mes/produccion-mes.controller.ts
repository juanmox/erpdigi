import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EmpresaActual } from '../auth/decorators/empresa-actual.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import {
  AjustarBultoDto,
  CambiarLineaDto,
  HorasAtrasoDto,
  MotivoDto,
  RegistrarLecturaDto,
  UbicarContenedorDto,
  UnirBultosDto,
} from './dto/mes.dto';
import { MesConfiguracionService } from './mes-configuracion.service';
import { MesConsultasService } from './mes-consultas.service';
import { MesDashboardService } from './mes-dashboard.service';
import { MesEstacionesService } from './mes-estaciones.service';
import {
  excelPrendasPorEstacion,
  excelResumenPrendas,
} from './mes-resumen-excel';
import { MesMovimientosService } from './mes-movimientos.service';

const VER = 'produccion.mes.ver';
const CAPTURAR = 'produccion.movimiento.capturar';
const CORREGIR = 'produccion.movimiento.corregir';
const CONSOLIDADO = 'produccion.consolidado.ver';
const CONFIGURAR = 'produccion.configurar';
const DASHBOARD = 'produccion.dashboard.ver';

const entero = (v?: string) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Los filtros de las vistas de planta, tal como vienen en la dirección. */
function filtrosDe(q: Record<string, string | undefined>) {
  return {
    idCliente: entero(q.idCliente),
    idTipoOrden: entero(q.idTipoOrden),
    // 0 = lo que no tiene línea.
    idLineaPlanta: q.idLineaPlanta === '0' ? 0 : entero(q.idLineaPlanta),
    soloAtrasados: q.soloAtrasados === 'true',
    consolidado: q.consolidado === 'true',
  };
}

function filtrosDashboard(q: Record<string, string | undefined>) {
  return {
    idCliente: entero(q.idCliente),
    deporte: q.deporte?.trim() || undefined,
    idEstilo: entero(q.idEstilo),
    consolidado: q.consolidado === 'true',
  };
}

/** Quien escanea: su empresa y si puede usar todas las estaciones. */
const actorMes = (idEmpresa: number, usuario: JwtPayload) => ({
  idUsuario: usuario.sub,
  idEmpresa,
  estacionesTodas: usuario.permisos.includes('produccion.estacion.todas'),
});

const actorPlanta = (idEmpresa: number, usuario: JwtPayload) => ({
  idEmpresa,
  puedeConsolidado: usuario.permisos.includes(CONSOLIDADO),
});

@Controller('produccion/mes')
export class ProduccionMesController {
  constructor(
    private readonly consultas: MesConsultasService,
    private readonly movimientos: MesMovimientosService,
    private readonly estaciones: MesEstacionesService,
    private readonly dashboard: MesDashboardService,
    private readonly configuracion: MesConfiguracionService,
  ) {}

  @RequirePermissions(VER)
  @Get('catalogos')
  catalogos(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.consultas.catalogos(idEmpresa, actorMes(idEmpresa, usuario));
  }

  // ── Dashboard Prod.: solo lectura, un permiso propio (`produccion.dashboard.ver`) ──
  @RequirePermissions(DASHBOARD)
  @Get('dashboard/opciones')
  dashboardOpciones(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.dashboard.opciones(actorPlanta(idEmpresa, usuario));
  }

  @RequirePermissions(DASHBOARD)
  @Get('dashboard/planta')
  dashboardPlanta(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    const { desde, hasta } = this.dashboard.rango(q.desde, q.hasta);
    return this.dashboard.planta(
      filtrosDashboard(q),
      actorPlanta(idEmpresa, usuario),
      desde,
      hasta,
    );
  }

  @RequirePermissions(DASHBOARD)
  @Get('dashboard/celda')
  dashboardCelda(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    return this.dashboard.celda(
      filtrosDashboard(q),
      actorPlanta(idEmpresa, usuario),
      {
        vista: q.vista === 'cierre' ? 'cierre' : 'flujo',
        dia: q.dia ?? '',
        idEstacion: entero(q.idEstacion) ?? 0,
      },
    );
  }

  @RequirePermissions(DASHBOARD)
  @Get('dashboard/entregas')
  dashboardEntregas(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    const { desde, hasta } = this.dashboard.rango(q.desde, q.hasta);
    return this.dashboard.entregas(
      filtrosDashboard(q),
      actorPlanta(idEmpresa, usuario),
      desde,
      hasta,
    );
  }

  @RequirePermissions(DASHBOARD)
  @Get('dashboard/tipos')
  dashboardTipos(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    const { desde, hasta } = this.dashboard.rango(q.desde, q.hasta);
    return this.dashboard.tipos(
      filtrosDashboard(q),
      actorPlanta(idEmpresa, usuario),
      desde,
      hasta,
    );
  }

  // Qué hay en cada estación ahora (solo lectura). `consolidado` suma las dos empresas.
  @RequirePermissions(VER)
  @Get('estaciones')
  resumenEstaciones(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    return this.estaciones.resumen(
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
  }

  // Horas de atraso de una estación: solo quien administra el MES. Vacío = el de la madre o el general.
  @RequirePermissions(CONFIGURAR)
  @Patch('estaciones/:id/horas-atraso')
  async horasAtraso(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: HorasAtrasoDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    const r = await this.estaciones.configurarHorasAtraso(
      id,
      dto.horasAtraso ?? null,
      actorMes(idEmpresa, usuario),
    );
    if (!r) throw new NotFoundException('No existe esa estación');
    return r;
  }

  // Todas las estaciones a la vez, con el código de producto de cada ítem.
  @RequirePermissions(VER)
  @Get('prendas-por-estacion')
  prendasPorEstacion(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    return this.estaciones.prendasPorEstacion(
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
  }

  @RequirePermissions(VER)
  @Get('prendas-por-estacion/excel')
  async prendasPorEstacionExcel(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const r = await this.estaciones.prendasPorEstacion(
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
    const { buffer, nombre } = await excelPrendasPorEstacion(
      r,
      String(q.alcance ?? '').slice(0, 300),
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(buffer);
  }

  @RequirePermissions(VER)
  @Get('estaciones/:id/resumen-prendas')
  async resumenPrendas(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    const r = await this.estaciones.resumenPrendas(
      id,
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
    if (!r) throw new NotFoundException('No existe esa estación');
    return r;
  }

  @RequirePermissions(VER)
  @Get('estaciones/:id/resumen-prendas/excel')
  async resumenPrendasExcel(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const r = await this.estaciones.resumenPrendas(
      id,
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
    if (!r) throw new NotFoundException('No existe esa estación');
    // Los filtros en palabras, para el encabezado de la hoja.
    const { buffer, nombre } = await excelResumenPrendas(
      r,
      String(q.alcance ?? '').slice(0, 300),
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(buffer);
  }

  // Antes de ':id' a propósito: es lo que salió de una estación y no ha entrado a otra.
  @RequirePermissions(VER)
  @Get('estaciones/transito/bultos')
  enTransito(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    return this.estaciones.enTransito(
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
  }

  @RequirePermissions(VER)
  @Get('estaciones/:id/racks')
  async racks(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    const r = await this.estaciones.racks(
      id,
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
    if (!r) throw new NotFoundException('No existe esa estación');
    return r;
  }

  @RequirePermissions(VER)
  @Get('estaciones/:id/bultos')
  async bultosDeEstacion(
    @Param('id', ParseIntPipe) id: number,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query() q: Record<string, string>,
  ) {
    const r = await this.estaciones.bultos(
      id,
      filtrosDe(q),
      actorPlanta(idEmpresa, usuario),
    );
    if (!r) throw new NotFoundException('No existe esa estación');
    return r;
  }

  @RequirePermissions(CAPTURAR)
  @Get('leer')
  leer(
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Query('codigo') codigo = '',
    @Query('idEstacion') idEstacion?: string,
    @Query('accion') accion?: string,
    @Query('idContenedor') idContenedor?: string,
  ) {
    return this.consultas.leer(
      codigo,
      entero(idEstacion),
      accion === 'SALIDA' ? 'SALIDA' : 'INGRESO',
      actorMes(idEmpresa, usuario),
      entero(idContenedor),
    );
  }

  // Poner un tote en un nivel de rack (o sacarlo).
  @RequirePermissions(CAPTURAR)
  @Post('contenedores/:id/ubicar')
  ubicar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbicarContenedorDto,
  ) {
    return this.configuracion.ubicar(id, dto.idRackNivel);
  }

  @RequirePermissions(CAPTURAR)
  @Post('bultos/:id/linea')
  cambiarLinea(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CambiarLineaDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.movimientos.cambiarLinea(id, dto, actorMes(idEmpresa, usuario));
  }

  @RequirePermissions(CAPTURAR)
  @Post('lecturas')
  registrar(
    @Body() dto: RegistrarLecturaDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.movimientos.registrar(dto, actorMes(idEmpresa, usuario));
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
      actorMes(idEmpresa, usuario),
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
    return this.movimientos.unir(dto, actorMes(idEmpresa, usuario));
  }

  @RequirePermissions(CORREGIR)
  @Post('bultos/:id/ajustar')
  ajustar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AjustarBultoDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.movimientos.ajustar(id, dto, actorMes(idEmpresa, usuario));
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
      actorMes(idEmpresa, usuario),
    );
  }

  @RequirePermissions(VER)
  @Get('ordenes/:codigo')
  seguimiento(
    @Param('codigo') codigo: string,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.consultas.seguimiento(codigo, actorMes(idEmpresa, usuario), {
      capturar: usuario.permisos.includes(CAPTURAR),
      corregir: usuario.permisos.includes(CORREGIR),
    });
  }
}
