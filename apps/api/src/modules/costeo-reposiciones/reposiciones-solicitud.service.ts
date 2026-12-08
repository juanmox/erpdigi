import { Injectable, Logger } from '@nestjs/common';
import { GoogleSheetsService } from '../../common/google-sheets/google-sheets.service';
import { PrismaService } from '../../prisma/prisma.service';
import { INCLUDE_REPOSICION } from './reposiciones-include';
import {
  claveEquivalencia,
  filasSolicitud,
  HOJA_SOLICITUDES,
  type TipoEquivalencia,
} from './reposiciones-solicitud';

/** Reposiciones por envío: el resto sale en el siguiente. */
const POR_ENVIO = 50;

/**
 * Copia a la hoja FR-RE-0002 las reposiciones de las plantas que la usan (DT1) cuando ya
 * están completas: consumo asignado y papel fuera del rollo.
 *
 * Como allá nadie teclea nada, no alcanza con intentar una vez: se envía TODO LO
 * PENDIENTE (`solicitud_enviada_en` vacío), así lo que falló sale con el siguiente envío.
 */
@Injectable()
export class ReposicionesSolicitudService {
  private readonly logger = new Logger(ReposicionesSolicitudService.name);
  /** Un envío a la vez: dos a la vez mandarían las mismas pendientes dos veces. */
  private turno: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly googleSheets: GoogleSheetsService,
  ) {}

  enviarPendientes(idEmpresa: number): Promise<void> {
    const siguiente = this.turno.then(() => this.enviar(idEmpresa));
    this.turno = siguiente.catch(() => undefined);
    return siguiente;
  }

  private async enviar(idEmpresa: number) {
    const spreadsheetId = process.env.GOOGLE_SHEETS_ID_SOLICITUDES;
    if (!spreadsheetId) return;
    try {
      const pendientes = await this.prisma.reposicion.findMany({
        where: {
          // Quien llama ya comprobó que la empresa espeja a Sheets.
          ordenProduccion: { idEmpresa },
          anuladoEn: null,
          tipo: 'REIMPRESION',
          area: { hojaSolicitudes: true },
          consumoAsignadoEn: { not: null },
          idMontajeRollo: { not: null },
          solicitudEnviadaEn: null,
          // Solo las registradas con los datos de la hoja: las anteriores al cambio no
          // tienen solicitante y ya se teclearon allá a mano (saldrían duplicadas).
          solicitante: { not: null },
        },
        include: INCLUDE_REPOSICION,
        orderBy: { idReposicion: 'asc' },
        take: POR_ENVIO,
      });
      if (pendientes.length === 0) return;

      const equivalencias = new Map(
        (await this.prisma.equivalenciaHoja.findMany()).map((e) => [
          claveEquivalencia(e.tipo as TipoEquivalencia, e.clave),
          e.valor,
        ]),
      );
      const ok = await this.googleSheets.insertarFilas(
        spreadsheetId,
        HOJA_SOLICITUDES,
        {
          columnaClave: 7, // H, la OP
          desdeColumna: 1, // B: la A es una fórmula
          columnasFormula: [0],
          tituloUltimaColumna: 'COMENTARIOS',
        },
        pendientes.flatMap((r) => filasSolicitud(r, equivalencias)),
      );
      if (!ok) return;
      await this.prisma.reposicion.updateMany({
        where: { idReposicion: { in: pendientes.map((r) => r.idReposicion) } },
        data: { solicitudEnviadaEn: new Date() },
      });
    } catch (e) {
      this.logger.error(
        `Envío a FR-RE-0002: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
}
