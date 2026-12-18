import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { EmpresaActual } from '../auth/decorators/empresa-actual.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { ExportarReposicionesDto } from './dto/exportar-reposiciones.dto';
import { ReposicionesAuditoriaService } from './reposiciones-auditoria.service';

/**
 * Reporte de reposiciones para auditoría. `costeo.reposicion.exportar` lo reciben ADMIN,
 * ADMIN_IT_COSTEO y `REPOSICION_AUDITORIA`; a otra persona se le abre con el rol aditivo
 * `REPOSICIONES_REPORTE` o desde /roles.
 */
@Controller('costeo/reportes/reposiciones')
export class ReposicionesAuditoriaController {
  constructor(private readonly service: ReposicionesAuditoriaService) {}

  @RequirePermissions('costeo.reposicion.exportar')
  @Get('opciones')
  opciones(@EmpresaActual() idEmpresa: number) {
    return this.service.opciones(idEmpresa);
  }

  @RequirePermissions('costeo.reposicion.exportar')
  @Get('excel')
  async excel(
    @Query() filtro: ExportarReposicionesDto,
    @EmpresaActual() idEmpresa: number,
    @Res() res: Response,
  ) {
    const { buffer, nombre } = await this.service.exportar(filtro, {
      idEmpresa,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.send(buffer);
  }
}
