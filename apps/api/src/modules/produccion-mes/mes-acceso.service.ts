import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  estacionesPermitidas,
  estacionPermitida,
  type AccesoEstaciones,
} from '../../common/mes-acceso';
import { PrismaService } from '../../prisma/prisma.service';

/** Quién es la persona que escanea y si puede ver todas las estaciones. */
export interface ActorAcceso {
  idUsuario: number;
  /** Tiene `produccion.estacion.todas`. */
  estacionesTodas?: boolean;
}

/** Lo mínimo de la base que se necesita para decidir (el cliente puede ser una transacción). */
type Db = Pick<
  PrismaService,
  'configuracionMes' | 'usuarioEstacion' | 'estacion'
>;

/**
 * Escanear solo en las estaciones asignadas (interruptor en Configuración de planta).
 * Se lee de la base en cada acción, así que prender, apagar o asignar aplica al
 * instante, sin que nadie tenga que volver a entrar.
 */
@Injectable()
export class MesAccesoService {
  constructor(private readonly prisma: PrismaService) {}

  async cargar(
    actor: ActorAcceso,
    db: Db = this.prisma,
  ): Promise<AccesoEstaciones> {
    const config = await db.configuracionMes.findFirst({
      select: { escaneoPorEstacion: true },
    });
    const activo = config?.escaneoPorEstacion ?? false;
    const todas = !!actor.estacionesTodas;
    // Sin restricción no hace falta leer las asignaciones.
    if (!activo || todas) return { activo, todas, asignadas: new Set() };
    const filas = await db.usuarioEstacion.findMany({
      where: { idUsuario: actor.idUsuario },
      select: { idEstacion: true },
    });
    return {
      activo,
      todas,
      asignadas: new Set(filas.map((f) => f.idEstacion)),
    };
  }

  /** 403 si la persona no puede escanear en esa estación. */
  async exigir(
    idEstacion: number | null | undefined,
    actor: ActorAcceso,
    db: Db = this.prisma,
  ): Promise<void> {
    if (idEstacion == null) return;
    const acceso = await this.cargar(actor, db);
    if (!acceso.activo || acceso.todas) return;
    const e = await db.estacion.findUnique({
      where: { idEstacion },
      select: { nombre: true, idEstacionPadre: true },
    });
    if (!e) return;
    if (!estacionPermitida(acceso, idEstacion, e.idEstacionPadre))
      throw new ForbiddenException({
        message: `No tenés asignada la estación ${e.nombre}. Pedile acceso a un administrador.`,
        motivo: 'ESTACION_NO_ASIGNADA',
      });
  }

  /** Para Escanear: qué estaciones ofrece. `permitidas` null = todas. */
  async resumen(
    actor: ActorAcceso,
    estaciones: { idEstacion: number; idEstacionPadre: number | null }[],
  ) {
    const acceso = await this.cargar(actor);
    return {
      restringido: acceso.activo && !acceso.todas,
      permitidas: estacionesPermitidas(acceso, estaciones),
    };
  }
}
