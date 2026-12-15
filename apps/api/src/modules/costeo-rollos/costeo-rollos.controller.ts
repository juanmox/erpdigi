import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { CosteoRollosService } from './costeo-rollos.service';
import { ConsumoRollosReporteService } from './consumo-rollos-reporte.service';
import { ExportarConsumoRollosDto } from './dto/exportar-consumo-rollos.dto';
import { ConsumosReporteService } from './consumos-reporte.service';
import { ExportarConsumosDto } from './dto/exportar-consumos.dto';
import { EmpresaActual } from '../auth/decorators/empresa-actual.decorator';
import { AplicarImportarIngresosDto } from './dto/aplicar-importar-ingresos.dto';
import { AsignarUbicacionDto } from './dto/asignar-ubicacion.dto';
import { CambiarEstadoRolloDto } from './dto/cambiar-estado-rollo.dto';
import { DesmontarMontajeDto } from './dto/desmontar-montaje.dto';
import { EditarIngresoDto } from './dto/editar-ingreso.dto';
import { IngresoFacturaPapelDto } from './dto/ingreso-factura-papel.dto';
import { ListarIngresosDto } from './dto/listar-ingresos.dto';
import { ListarRollosDto } from './dto/listar-rollos.dto';
import { MarcarConsumidoFueraDto } from './dto/marcar-consumido-fuera.dto';
import { MontarRolloDto } from './dto/montar-rollo.dto';

@Controller('costeo/rollos')
export class CosteoRollosController {
  constructor(
    private readonly service: CosteoRollosService,
    private readonly informeConsumo: ConsumoRollosReporteService,
    private readonly informeSoloConsumos: ConsumosReporteService,
  ) {}

  @RequirePermissions('costeo.rollo.ver')
  @Get('impresoras')
  listarImpresoras() {
    return this.service.listarImpresoras();
  }

  @RequirePermissions('costeo.rollo.ver')
  @Get('tipos-papel')
  listarTiposPapel() {
    return this.service.listarTiposPapel();
  }

  @RequirePermissions('costeo.rollo.ver')
  @Get('ubicaciones')
  listarUbicaciones() {
    return this.service.listarUbicaciones();
  }

  // Las 3 rutas del import van ANTES de @Get(':id') y @Post(':id/montar):
  // Nest resuelve por orden de declaración, así que declaradas después,
  // 'plantilla-importar' entraría por el parámetro :id.
  @RequirePermissions('costeo.rollo.ingresar')
  @Get('plantilla-importar')
  async plantillaImportar(@Res() res: Response) {
    const buffer = await this.service.plantillaImportarIngresos();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="plantilla_ingreso_rollos.xlsx"',
    );
    res.send(buffer);
  }

  @RequirePermissions('costeo.rollo.ingresar')
  @Post('importar/preview')
  previewImportar(@Req() req: Request) {
    return this.service.previewImportarIngresos(req.body as Buffer);
  }

  @RequirePermissions('costeo.rollo.ingresar')
  @Post('importar/aplicar')
  // El cuerpo se tipa con una CLASE, no con la interfaz del preview: las
  // interfaces se borran al compilar y el ValidationPipe global no validaría
  // nada de lo que llega acá.
  aplicarImportar(
    @Body() dto: AplicarImportarIngresosDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.aplicarImportarIngresos(dto.filas, usuario.sub);
  }

  /**
   * Opciones de los filtros del informe de consumo. Las trae el propio informe y
   * no los catálogos de otros módulos: quien exporta puede no tener `/usuarios`
   * ni `costeo.rollo.ver`. Antes de @Get(':id'), como el resto.
   */
  @RequirePermissions('costeo.rollo.exportar')
  @Get('exportar-consumo/opciones')
  opcionesExportarConsumo() {
    return this.informeConsumo.opciones();
  }

  /**
   * Informe de consumo de papel en Excel (montajes, rollos, tipos de papel,
   * impresoras, operarios, días y detalle). `costeo.rollo.exportar` lo reciben
   * ADMIN y ADMIN_IT_COSTEO; se abre a otra persona desde /roles.
   *
   * El DINERO es aparte: `costeo.dashboard.ver_financiero` resuelto acá como
   * permiso **opcional** (`@RequirePermissions` exige TODOS los que lista). Sin
   * él el libro sale completo pero sin ninguna columna de costos ni valores.
   */
  @RequirePermissions('costeo.rollo.exportar')
  @Get('exportar-consumo')
  async exportarConsumo(
    @Query() filtro: ExportarConsumoRollosDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Res() res: Response,
  ) {
    const { buffer, nombre } = await this.informeConsumo.exportar(filtro, {
      idEmpresa,
      idUsuario: usuario.sub,
      incluyeCostos: usuario.permisos.includes(
        'costeo.dashboard.ver_financiero',
      ),
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(buffer);
  }

  /** Opciones de los filtros del reporte «Consumos». Antes de @Get(':id'). */
  @RequirePermissions('costeo.rollo.exportar_consumos')
  @Get('consumos/opciones')
  opcionesConsumos() {
    return this.informeSoloConsumos.opciones();
  }

  /**
   * Reporte «Consumos» en Excel: solo yardas de papel (por impresora, por día,
   * detalle y resumen). No lee ningún costo, tenga quien lo pida el permiso
   * financiero o no. Se asigna por persona con el rol `ROLLOS_CONSUMOS`.
   */
  @RequirePermissions('costeo.rollo.exportar_consumos')
  @Get('consumos')
  async exportarConsumos(
    @Query() filtro: ExportarConsumosDto,
    @EmpresaActual() idEmpresa: number,
    @CurrentUser() usuario: JwtPayload,
    @Res() res: Response,
  ) {
    const { buffer, nombre } = await this.informeSoloConsumos.exportar(filtro, {
      idEmpresa,
      idUsuario: usuario.sub,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(buffer);
  }

  // Antes de @Get(':id'), como el resto: si no, 'montajes' entraría por el
  // parámetro.
  @RequirePermissions('costeo.rollo.historial')
  @Get('montajes')
  historialMontajes(
    @Query('idImpresora') idImpresora?: string,
    @Query('soloAbiertos') soloAbiertos?: string,
    @Query('limite') limite?: string,
  ) {
    return this.service.historialMontajes({
      idImpresora: idImpresora ? Number(idImpresora) : undefined,
      soloAbiertos: soloAbiertos === 'true',
      limite: limite ? Number(limite) : undefined,
    });
  }

  /**
   * Historial de lo cargado a bodega. Gateado con `costeo.rollo.ingresar` y no
   * con `.ver`: es para que quien carga vea lo que cargó, y es el mismo permiso
   * que ya le deja crearlo — BODEGUERO lo tiene.
   *
   * Va antes de `@Get(':id')`, como el resto: si no, 'ingresos' entraría por
   * esa ruta y fallaría al parsear el id.
   */
  @RequirePermissions('costeo.rollo.ingresar')
  @Get('ingresos')
  historialIngresos(@Query() filtro: ListarIngresosDto) {
    return this.service.historialIngresos(filtro);
  }

  /**
   * Inventario de rollos, para el conteo físico y la auditoría.
   *
   * `costeo.rollo.ver` —no `costeo.dashboard.ver`— porque quien hace el
   * inventario es BODEGUERO, que no tiene el de tableros. Misma lección que el
   * estado del rollo en Impresión de OPs: pedirlo del endpoint equivocado le
   * habría dado 403 justo al rol que lo necesita.
   *
   * La VALORIZACIÓN es aparte: `costeo.dashboard.ver_financiero` resuelto acá
   * como permiso **opcional**, porque `@RequirePermissions` exige TODOS los que
   * lista. Sin él el informe sale completo pero sin dinero — contar papel no
   * necesita saber cuánto costó, y mostrárselo a los operarios de planta sería
   * una divulgación nueva que hoy no tienen en ninguna pantalla.
   */
  @RequirePermissions('costeo.rollo.ver')
  @Get('inventario')
  inventario(@CurrentUser() usuario: JwtPayload) {
    return this.service.inventario(
      usuario.permisos.includes('costeo.dashboard.ver_financiero'),
    );
  }

  @RequirePermissions('costeo.rollo.ver')
  @Get('panel')
  panel() {
    return this.service.panel();
  }

  @RequirePermissions('costeo.rollo.ver')
  @Get('disponibles')
  disponibles(@Query('idImpresora') idImpresora?: string) {
    return this.service.listarDisponiblesParaMontar(
      idImpresora ? Number(idImpresora) : undefined,
    );
  }

  @RequirePermissions('costeo.rollo.ver')
  @Get('montajes/:idMontaje')
  detalleMontaje(@Param('idMontaje', ParseIntPipe) idMontaje: number) {
    return this.service.detalleMontaje(idMontaje);
  }

  @RequirePermissions('costeo.rollo.desmontar')
  @Patch('montajes/:idMontaje/desmontar')
  desmontar(
    @Param('idMontaje', ParseIntPipe) idMontaje: number,
    @Body() dto: DesmontarMontajeDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.desmontar(idMontaje, dto, usuario.sub);
  }

  @RequirePermissions('costeo.rollo.ingresar')
  @Post('ingreso')
  ingreso(
    @Body() dto: IngresoFacturaPapelDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.ingreso(dto, usuario.sub);
  }

  /** Devuelve TODOS los artículos cargados con ese número: ver el servicio. */
  @RequirePermissions('costeo.rollo.ver')
  @Get('facturas/:numeroFactura')
  buscarFacturas(@Param('numeroFactura') numeroFactura: string) {
    return this.service.buscarFacturasPorNumero(numeroFactura);
  }

  /**
   * Permiso propio y NO `costeo.rollo.ingresar`: BODEGUERO tiene ese y esto es
   * una excepción que, mal usada, saca rollos buenos de circulación. Vive en
   * PERMISOS_COSTEO, así que lo reciben solo ADMIN y ADMIN_IT_COSTEO — y se le
   * puede dar a otro rol desde /roles sin tocar código.
   */
  @RequirePermissions('costeo.rollo.marcar_consumido_fuera')
  @Patch('marcar-consumido-fuera')
  marcarConsumidoFuera(
    @Body() dto: MarcarConsumidoFueraDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.marcarConsumidoFuera(dto, usuario.sub);
  }

  /** Buscar un rollo para corregirle el estado. Antes de @Get(':id'). */
  @RequirePermissions('costeo.rollo.corregir_estado')
  @Get('estado')
  buscarParaEstado(@Query('texto') texto?: string) {
    return this.service.buscarParaEstado(String(texto ?? ''));
  }

  @RequirePermissions('costeo.rollo.corregir_estado')
  @Patch(':id/estado')
  cambiarEstado(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CambiarEstadoRolloDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.cambiarEstado(id, dto, usuario.sub);
  }

  // Mismo permiso que el ingreso (`costeo.rollo.ingresar`), a diferencia de
  // "marcar consumido fuera": ubicar un rollo es una tarea normal de bodega,
  // no una excepción que mal usada saque rollos buenos de circulación.
  @RequirePermissions('costeo.rollo.ingresar')
  @Patch('asignar-ubicacion')
  asignarUbicacion(
    @Body() dto: AsignarUbicacionDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.asignarUbicacion(dto, usuario.sub);
  }

  @RequirePermissions('costeo.rollo.ingresar')
  @Patch('facturas/:idFacturaPapel')
  editarIngreso(
    @Param('idFacturaPapel', ParseIntPipe) idFacturaPapel: number,
    @Body() dto: EditarIngresoDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.editarIngreso(idFacturaPapel, dto, usuario.sub);
  }

  @RequirePermissions('costeo.rollo.ver')
  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.service.obtenerRollo(id);
  }

  @RequirePermissions('costeo.rollo.montar')
  @Post(':id/montar')
  montar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: MontarRolloDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.service.montar(id, dto, usuario.sub);
  }

  @RequirePermissions('costeo.rollo.ver')
  @Get()
  listar(@Query() dto: ListarRollosDto) {
    return this.service.listarRollos(dto);
  }
}
