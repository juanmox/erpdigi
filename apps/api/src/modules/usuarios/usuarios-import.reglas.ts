import { isEmail } from 'class-validator';
import {
  MENSAJE_USERNAME_INVALIDO,
  PATRON_USERNAME,
} from '../../common/username';

/** Una fila de la plantilla tal como se leyó (o como volvió del navegador). */
export interface FilaUsuario {
  fila: number;
  username: string;
  nombreCompleto: string;
  email: string;
  password: string;
  /** Vacío = la empresa de quien carga. */
  empresaCodigo: string;
  roles: string[];
}

export interface CatalogoImport {
  empresaActual: number;
  empresas: { idEmpresa: number; codigo: string; nombre: string }[];
  roles: { idRol: number; codigo: string; nombre: string }[];
  /** Usuarios que ya están en la base, por username. */
  existentes: Map<
    string,
    {
      idUsuario: number;
      nombreCompleto: string;
      activo: boolean;
      asignaciones: { idEmpresa: number; idRol: number; activo: boolean }[];
    }
  >;
}

export type EstadoFila = 'NUEVO' | 'AGREGA_ROLES' | 'SIN_CAMBIOS' | 'ERROR';

export interface FilaEvaluada extends FilaUsuario {
  empresaNombre: string;
  idEmpresa: number | null;
  estado: EstadoFila;
  /** Roles que esta fila va a otorgar (los que todavía no tiene). */
  rolesNuevos: { idRol: number; codigo: string }[];
  avisos: string[];
  error: string | null;
}

export const ROL_ACCESO_TOTAL = 'ADMIN';
const MINIMO_PASSWORD = 8;
/** bcrypt ignora lo que pase de 72 bytes. */
const MAXIMO_PASSWORD_BYTES = 72;

/** "OPERADOR_IMPRESION, BODEGUERO; DISENO" → códigos en mayúsculas. */
export function separarRoles(texto: string): string[] {
  return texto
    .split(/[,;\n]+/)
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean);
}

/**
 * Todas las reglas de la carga, sin tocar la base: las usan el preview y el
 * aplicar para que no puedan decir cosas distintas.
 */
export function evaluarFilas(
  filas: FilaUsuario[],
  catalogo: CatalogoImport,
): FilaEvaluada[] {
  const empresas = new Map(catalogo.empresas.map((e) => [e.codigo, e]));
  const actual = catalogo.empresas.find(
    (e) => e.idEmpresa === catalogo.empresaActual,
  );
  const roles = new Map(catalogo.roles.map((r) => [r.codigo, r]));

  // La primera fila de cada usuario manda; las demás tienen que coincidir.
  const primera = new Map<string, FilaUsuario>();
  const vistos = new Set<string>();

  return filas.map((original) => {
    const username = original.username.trim().toLowerCase();
    const nombreCompleto = original.nombreCompleto.trim();
    const email = original.email.trim();
    const password = original.password;
    const codigoEmpresa = original.empresaCodigo.trim().toUpperCase();
    const empresa = codigoEmpresa ? empresas.get(codigoEmpresa) : actual;
    const codigos = original.roles.map((r) => r.trim().toUpperCase());
    const existente = catalogo.existentes.get(username);

    const errores: string[] = [];
    const avisos: string[] = [];

    if (!PATRON_USERNAME.test(username))
      errores.push(MENSAJE_USERNAME_INVALIDO);

    if (!existente) {
      if (!nombreCompleto) errores.push('Falta el nombre completo');
      if (email && !isEmail(email)) errores.push('E-mail mal escrito');
      if (!password) errores.push('Falta la contraseña inicial');
      else if (password !== password.trim())
        errores.push('La contraseña empieza o termina con un espacio');
      else if (password.length < MINIMO_PASSWORD)
        errores.push(
          `La contraseña debe tener al menos ${MINIMO_PASSWORD} caracteres`,
        );
      else if (Buffer.byteLength(password) > MAXIMO_PASSWORD_BYTES)
        errores.push('La contraseña es demasiado larga');
    }

    if (!empresa) errores.push(`No existe la empresa "${codigoEmpresa}"`);

    if (codigos.length === 0) errores.push('Falta al menos un rol');
    const repetidos = codigos.filter((c, i) => codigos.indexOf(c) !== i);
    if (repetidos.length)
      errores.push(`Rol repetido: ${[...new Set(repetidos)].join(', ')}`);
    const desconocidos = codigos.filter((c) => !roles.has(c));
    if (desconocidos.length)
      errores.push(`Rol que no existe: ${desconocidos.join(', ')}`);

    const clave = `${username}|${empresa?.idEmpresa ?? codigoEmpresa}`;
    if (vistos.has(clave))
      errores.push(
        'El mismo usuario y empresa ya están en otra fila: juntá sus roles en una sola',
      );
    vistos.add(clave);

    const anterior = primera.get(username);
    if (!anterior)
      primera.set(username, { ...original, nombreCompleto, email, password });
    else if (
      !existente &&
      (anterior.nombreCompleto !== nombreCompleto ||
        anterior.password !== password ||
        anterior.email !== email)
    )
      errores.push(
        `Nombre, e-mail o contraseña distintos a los de la fila ${anterior.fila}`,
      );

    const rolesNuevos: { idRol: number; codigo: string }[] = [];
    for (const codigo of new Set(codigos)) {
      const rol = roles.get(codigo);
      if (!rol) continue;
      const asignacion = existente?.asignaciones.find(
        (a) => a.idRol === rol.idRol && a.idEmpresa === empresa?.idEmpresa,
      );
      if (asignacion?.activo) continue;
      if (asignacion) avisos.push(`Devuelve un rol que se le quitó: ${codigo}`);
      if (codigo === ROL_ACCESO_TOTAL)
        avisos.push('ADMIN da acceso total al sistema');
      rolesNuevos.push({ idRol: rol.idRol, codigo });
    }

    if (existente) {
      avisos.unshift('Ya existe: no se cambia su nombre, e-mail ni contraseña');
      if (!existente.activo) avisos.push('El usuario está desactivado');
    }

    const estado: EstadoFila = errores.length
      ? 'ERROR'
      : !existente
        ? 'NUEVO'
        : rolesNuevos.length
          ? 'AGREGA_ROLES'
          : 'SIN_CAMBIOS';

    return {
      fila: original.fila,
      username,
      nombreCompleto: existente ? existente.nombreCompleto : nombreCompleto,
      email: existente ? '' : email,
      password: existente ? '' : password,
      empresaCodigo: empresa?.codigo ?? codigoEmpresa,
      empresaNombre: empresa?.nombre ?? codigoEmpresa,
      idEmpresa: empresa?.idEmpresa ?? null,
      roles: codigos,
      rolesNuevos,
      estado,
      avisos,
      error: errores.length ? errores.join('. ') : null,
    };
  });
}
