import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as ExcelJS from 'exceljs';
import { textoCelda } from '../../common/excel-celda';
import { estiloEncabezado } from '../../common/excel-hojas';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { MAXIMO_FILAS_USUARIOS } from './dto/aplicar-importar-usuarios.dto';
import {
  evaluarFilas,
  FilaEvaluada,
  FilaUsuario,
  separarRoles,
} from './usuarios-import.reglas';
import { RONDAS_BCRYPT } from './usuarios.service';

/** Título, instrucciones y fila en blanco antes del encabezado. */
const FILA_ENCABEZADO = 4;

const COLUMNAS = [
  { campo: 'username', titulo: 'Usuario', ancho: 20 },
  { campo: 'nombreCompleto', titulo: 'Nombre completo', ancho: 34 },
  { campo: 'email', titulo: 'E-mail (opcional)', ancho: 30 },
  { campo: 'password', titulo: 'Contraseña inicial', ancho: 22 },
  { campo: 'empresaCodigo', titulo: 'Empresa (código)', ancho: 20 },
  { campo: 'roles', titulo: 'Roles (separados por coma)', ancho: 60 },
] as const;

const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(.*\)/, '')
    .trim();

@Injectable()
export class UsuariosImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async plantilla(): Promise<ExcelJS.Buffer> {
    const [roles, empresas] = await Promise.all([
      this.prisma.rol.findMany({ orderBy: { nombre: 'asc' } }),
      this.prisma.empresa.findMany({
        where: { activo: true },
        orderBy: { idEmpresa: 'asc' },
      }),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Digitexsa ERP';
    wb.created = new Date();

    const ws = wb.addWorksheet('Usuarios');
    ws.mergeCells(1, 1, 1, COLUMNAS.length);
    ws.getCell('A1').value = 'Carga masiva de usuarios';
    ws.getCell('A1').font = { bold: true, size: 14 };
    ws.mergeCells(2, 1, 2, COLUMNAS.length);
    ws.getCell('A2').value =
      'Una fila por usuario y empresa. Usuario: el nombre con el que entra (3 a 30, sin espacios, ej. ana.lopez). ' +
      'Contraseña inicial: mínimo 8 caracteres. El e-mail se puede repetir entre usuarios. ' +
      'Empresa: vacía = la empresa en la que estás al cargar. Roles: los códigos de la hoja "Roles". ' +
      'Si el usuario ya existe, solo se le agregan los roles que le falten (su nombre y contraseña no se tocan; pueden ir vacíos). ' +
      'Hay un ejemplo en la hoja "Ejemplo". ESTE ARCHIVO LLEVA CONTRASEÑAS: borralo después de cargarlo.';
    ws.getCell('A2').alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(2).height = 62;
    const encabezado = ws.getRow(FILA_ENCABEZADO);
    encabezado.values = COLUMNAS.map((c) => c.titulo);
    encabezado.eachCell(estiloEncabezado);
    COLUMNAS.forEach((c, i) => {
      const columna = ws.getColumn(i + 1);
      columna.width = c.ancho;
      // Texto: que Excel no convierta una contraseña numérica en número.
      columna.numFmt = '@';
    });

    const wsRoles = wb.addWorksheet('Roles');
    wsRoles.getRow(1).values = ['Código', 'Nombre', 'Qué permite'];
    wsRoles.getRow(1).eachCell(estiloEncabezado);
    [34, 52, 90].forEach((w, i) => (wsRoles.getColumn(i + 1).width = w));
    roles.forEach((r) =>
      wsRoles.addRow([r.codigo, r.nombre, r.descripcion ?? '']),
    );

    const wsEmpresas = wb.addWorksheet('Empresas');
    wsEmpresas.getRow(1).values = ['Código', 'Nombre'];
    wsEmpresas.getRow(1).eachCell(estiloEncabezado);
    [18, 40].forEach((w, i) => (wsEmpresas.getColumn(i + 1).width = w));
    empresas.forEach((e) =>
      wsEmpresas.addRow([e.codigo, e.nombreComercial ?? e.razonSocial]),
    );

    // En su propia hoja: un ejemplo en la hoja de datos terminaría creado.
    const wsEjemplo = wb.addWorksheet('Ejemplo');
    wsEjemplo.getRow(1).values = COLUMNAS.map((c) => c.titulo);
    wsEjemplo.getRow(1).eachCell(estiloEncabezado);
    COLUMNAS.forEach((c, i) => (wsEjemplo.getColumn(i + 1).width = c.ancho));
    wsEjemplo.addRow([
      'ana.lopez',
      'Ana López',
      'planta@ejemplo.com',
      'Cambiar.2026',
      empresas[0]?.codigo ?? '',
      roles
        .filter((r) => r.codigo !== 'ADMIN')
        .slice(0, 2)
        .map((r) => r.codigo)
        .join(', '),
    ]);

    return wb.xlsx.writeBuffer();
  }

  async preview(archivo: Buffer, empresaActual: number) {
    const filas = await this.leer(archivo);
    return { filas: await this.evaluar(filas, empresaActual) };
  }

  async aplicar(
    filas: FilaUsuario[],
    empresaActual: number,
    idUsuarioActor: number,
  ) {
    const evaluadas = await this.evaluar(filas, empresaActual);
    const malas = evaluadas.filter((f) => f.error);
    if (malas.length) {
      throw new BadRequestException(
        `No se cargó nada. ${malas
          .slice(0, 5)
          .map((f) => `Fila ${f.fila}: ${f.error}`)
          .join(' · ')}`,
      );
    }

    // Los hash van antes de la transacción: bcrypt tarda ~0.25 s por usuario y
    // con un lote grande la vencería.
    const hashes = new Map<string, string>();
    for (const f of evaluadas) {
      if (f.estado === 'NUEVO' && !hashes.has(f.username))
        hashes.set(f.username, await bcrypt.hash(f.password, RONDAS_BCRYPT));
    }

    const { creados, asignados } = await this.prisma.$transaction(
      async (tx) => {
        const ids = new Map<string, number>();
        const creados: { idUsuario: number; username: string }[] = [];
        const asignados: {
          idAsignacion: number;
          idUsuario: number;
          idEmpresa: number;
          idRol: number;
        }[] = [];

        for (const f of evaluadas) {
          let idUsuario = ids.get(f.username);
          if (!idUsuario) {
            const hash = hashes.get(f.username);
            const usuario = hash
              ? await tx.usuario.create({
                  data: {
                    username: f.username,
                    email: f.email || null,
                    nombreCompleto: f.nombreCompleto,
                    passwordHash: hash,
                  },
                })
              : await tx.usuario.findUniqueOrThrow({
                  where: { username: f.username },
                });
            idUsuario = usuario.idUsuario;
            ids.set(f.username, idUsuario);
            if (hash) creados.push({ idUsuario, username: f.username });
          }

          const idEmpresa = f.idEmpresa!;
          for (const { idRol } of f.rolesNuevos) {
            const asignacion = await tx.usuarioEmpresaRol.upsert({
              where: {
                idUsuario_idEmpresa_idRol: { idUsuario, idEmpresa, idRol },
              },
              update: { activo: true },
              create: { idUsuario, idEmpresa, idRol },
            });
            asignados.push({
              idAsignacion: asignacion.idUsuarioEmpresaRol,
              idUsuario,
              idEmpresa,
              idRol,
            });
          }
        }
        return { creados, asignados };
      },
      { timeout: 60_000 },
    );

    for (const u of creados) {
      await this.auditoria.registrar({
        idUsuario: idUsuarioActor,
        entidad: 'usuarios',
        idEntidad: String(u.idUsuario),
        accion: 'CREATE',
        datosNuevos: u,
      });
    }
    for (const a of asignados) {
      await this.auditoria.registrar({
        idEmpresa: a.idEmpresa,
        idUsuario: idUsuarioActor,
        entidad: 'usuario_empresa_rol',
        idEntidad: String(a.idAsignacion),
        accion: 'CREATE',
        datosNuevos: {
          idUsuario: a.idUsuario,
          idEmpresa: a.idEmpresa,
          idRol: a.idRol,
        },
      });
    }

    return {
      creados: creados.length,
      rolesAsignados: asignados.length,
      sinCambios: evaluadas.filter((f) => f.estado === 'SIN_CAMBIOS').length,
    };
  }

  private async evaluar(
    filas: FilaUsuario[],
    empresaActual: number,
  ): Promise<FilaEvaluada[]> {
    const usernames = filas.map((f) => f.username.trim().toLowerCase());
    const [empresas, roles, usuarios] = await Promise.all([
      this.prisma.empresa.findMany({ where: { activo: true } }),
      this.prisma.rol.findMany(),
      this.prisma.usuario.findMany({
        where: { username: { in: usernames } },
        include: { empresaRoles: true },
      }),
    ]);
    return evaluarFilas(filas, {
      empresaActual,
      empresas: empresas.map((e) => ({
        idEmpresa: e.idEmpresa,
        codigo: e.codigo.toUpperCase(),
        nombre: e.nombreComercial ?? e.razonSocial,
      })),
      roles,
      existentes: new Map(
        usuarios.map((u) => [
          u.username,
          {
            idUsuario: u.idUsuario,
            nombreCompleto: u.nombreCompleto,
            activo: u.activo,
            asignaciones: u.empresaRoles,
          },
        ]),
      ),
    });
  }

  private async leer(archivo: Buffer): Promise<FilaUsuario[]> {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(archivo as unknown as ExcelJS.Buffer);
    } catch {
      throw new BadRequestException('El archivo no es un Excel (.xlsx) válido');
    }
    const ws = wb.getWorksheet('Usuarios') ?? wb.worksheets[0];
    if (!ws) throw new BadRequestException('El archivo no tiene hojas');

    // Las columnas se ubican por nombre: se pueden reordenar.
    const posiciones = new Map<string, number>();
    ws.getRow(FILA_ENCABEZADO).eachCell((celda, i) => {
      posiciones.set(normalizar(textoCelda(celda.value)), i);
    });
    const faltantes = COLUMNAS.filter(
      (c) => !posiciones.has(normalizar(c.titulo)),
    );
    if (faltantes.length) {
      throw new BadRequestException(
        `No es la plantilla de usuarios: faltan las columnas ${faltantes
          .map((c) => c.titulo)
          .join(', ')}`,
      );
    }

    const filas: FilaUsuario[] = [];
    ws.eachRow((row, numero) => {
      if (numero <= FILA_ENCABEZADO) return;
      const leer = (titulo: string) =>
        textoCelda(row.getCell(posiciones.get(normalizar(titulo))!).value);
      const [username, nombreCompleto, email, password, empresaCodigo, roles] =
        COLUMNAS.map((c) => leer(c.titulo));
      const vacia = [
        username,
        nombreCompleto,
        email,
        password,
        empresaCodigo,
        roles,
      ].every((v) => !v.trim());
      if (vacia) return;
      filas.push({
        fila: numero,
        username: username.trim(),
        nombreCompleto: nombreCompleto.trim(),
        email: email.trim(),
        password,
        empresaCodigo: empresaCodigo.trim(),
        roles: separarRoles(roles),
      });
    });

    if (filas.length === 0)
      throw new BadRequestException('La hoja "Usuarios" no tiene filas');
    if (filas.length > MAXIMO_FILAS_USUARIOS)
      throw new BadRequestException(
        `Máximo ${MAXIMO_FILAS_USUARIOS} filas por archivo`,
      );
    return filas;
  }
}
