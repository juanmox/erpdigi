import {
  CatalogoImport,
  evaluarFilas,
  FilaUsuario,
  separarRoles,
} from './usuarios-import.reglas';

const catalogo: CatalogoImport = {
  empresaActual: 1,
  empresas: [
    { idEmpresa: 1, codigo: 'DIGITEXSA', nombre: 'Digitexsa' },
    { idEmpresa: 2, codigo: 'CASTA', nombre: 'digitalPRO' },
  ],
  roles: [
    { idRol: 1, codigo: 'ADMIN', nombre: 'Administrador' },
    { idRol: 2, codigo: 'BODEGUERO', nombre: 'Bodeguero' },
    { idRol: 3, codigo: 'DISENO', nombre: 'Diseño' },
  ],
  existentes: new Map([
    [
      'juan',
      {
        idUsuario: 9,
        nombreCompleto: 'Juan Real',
        activo: true,
        asignaciones: [
          { idEmpresa: 1, idRol: 2, activo: true },
          { idEmpresa: 1, idRol: 3, activo: false },
        ],
      },
    ],
  ]),
};

const fila = (extra: Partial<FilaUsuario> = {}): FilaUsuario => ({
  fila: 5,
  username: 'ana.lopez',
  nombreCompleto: 'Ana López',
  email: 'planta@ejemplo.com',
  password: 'Cambiar.2026',
  empresaCodigo: '',
  roles: ['BODEGUERO'],
  ...extra,
});

describe('evaluarFilas', () => {
  it('usuario nuevo en la empresa actual, con el usuario en minúsculas', () => {
    const [f] = evaluarFilas([fila({ username: 'Ana.Lopez' })], catalogo);
    expect(f).toMatchObject({
      estado: 'NUEVO',
      username: 'ana.lopez',
      idEmpresa: 1,
      error: null,
    });
    expect(f.rolesNuevos).toEqual([{ idRol: 2, codigo: 'BODEGUERO' }]);
  });

  it('el mismo e-mail en dos usuarios no es error', () => {
    const r = evaluarFilas(
      [fila(), fila({ fila: 6, username: 'luis' })],
      catalogo,
    );
    expect(r.map((f) => f.error)).toEqual([null, null]);
  });

  it('a uno existente solo le agrega lo que falta, sin pedir nombre ni clave', () => {
    const [f] = evaluarFilas(
      [
        fila({
          username: 'juan',
          nombreCompleto: '',
          password: '',
          roles: ['BODEGUERO', 'DISENO', 'ADMIN'],
        }),
      ],
      catalogo,
    );
    expect(f.estado).toBe('AGREGA_ROLES');
    expect(f.nombreCompleto).toBe('Juan Real');
    expect(f.rolesNuevos.map((r) => r.codigo)).toEqual(['DISENO', 'ADMIN']);
    expect(f.avisos.join(' ')).toMatch(/se le quitó: DISENO/);
    expect(f.avisos.join(' ')).toMatch(/acceso total/);
  });

  it('existente sin nada que agregar', () => {
    const [f] = evaluarFilas([fila({ username: 'juan' })], catalogo);
    expect(f.estado).toBe('SIN_CAMBIOS');
  });

  it.each([
    [{ username: 'a b' }, /usuario debe tener/],
    [{ nombreCompleto: '' }, /Falta el nombre/],
    [{ email: 'no-es-correo' }, /E-mail mal escrito/],
    [{ password: '' }, /Falta la contraseña/],
    [{ password: 'corta' }, /al menos 8/],
    [{ password: ' conespacio1 ' }, /espacio/],
    [{ password: 'x'.repeat(73) }, /demasiado larga/],
    [{ empresaCodigo: 'OTRA' }, /No existe la empresa/],
    [{ roles: [] }, /al menos un rol/],
    [{ roles: ['BODEGUERO', 'BODEGUERO'] }, /repetido/],
    [{ roles: ['NADA'] }, /no existe: NADA/],
  ])('rechaza %j', (extra, mensaje) => {
    const [f] = evaluarFilas([fila(extra)], catalogo);
    expect(f.estado).toBe('ERROR');
    expect(f.error).toMatch(mensaje);
  });

  it('un usuario en dos empresas: vale; repetido en la misma, no', () => {
    const r = evaluarFilas(
      [
        fila(),
        fila({ fila: 6, empresaCodigo: 'casta' }),
        fila({ fila: 7, empresaCodigo: 'DIGITEXSA' }),
        fila({ fila: 8, empresaCodigo: 'CASTA', password: 'OtraClave.1' }),
      ],
      catalogo,
    );
    expect(r[0].error).toBeNull();
    expect(r[1].error).toBeNull();
    expect(r[2].error).toMatch(/otra fila/);
    expect(r[3].error).toMatch(/distintos a los de la fila 5/);
  });
});

describe('separarRoles', () => {
  it('acepta comas, punto y coma y saltos de línea', () => {
    expect(separarRoles(' bodeguero, DISENO;\nadmin ,')).toEqual([
      'BODEGUERO',
      'DISENO',
      'ADMIN',
    ]);
  });
});
