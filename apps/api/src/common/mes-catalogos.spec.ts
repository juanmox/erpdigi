import {
  nombreDeRuta,
  resolverRuta,
  resolverTipoOrden,
  RutaCatalogo,
  TipoOrdenCatalogo,
} from './mes-catalogos';

const TIPOS: TipoOrdenCatalogo[] = [
  { idTipoOrden: 1, codigo: 'NORMAL', nombre: 'Normal', activo: true },
  { idTipoOrden: 2, codigo: 'RUSH', nombre: 'Urgente', activo: true },
  { idTipoOrden: 3, codigo: 'STH', nombre: 'Ship to Home', activo: true },
  { idTipoOrden: 4, codigo: 'MTS', nombre: 'My Team Shop', activo: true },
  { idTipoOrden: 5, codigo: 'MUESTRA', nombre: 'Muestra', activo: true },
  { idTipoOrden: 9, codigo: 'VIEJO', nombre: 'Retirado', activo: false },
];

const RUTAS: RutaCatalogo[] = [
  { idRuta: 11, numero: 1, nombre: 'Corte', activa: true },
  { idRuta: 13, numero: 3, nombre: 'Corte + Láser', activa: true },
  { idRuta: 16, numero: 6, nombre: 'Láser sin Heat Transfer', activa: false },
];

const tipo = (t: string | null) => {
  const r = resolverTipoOrden(t, TIPOS);
  return r.ok ? r.tipo.codigo : r.motivo;
};

describe('resolverTipoOrden', () => {
  it('vacío es Normal', () => {
    expect(tipo(null)).toBe('NORMAL');
    expect(tipo('')).toBe('NORMAL');
    expect(tipo('   ')).toBe('NORMAL');
  });

  it('acepta los valores sucios que traen las plantillas reales', () => {
    expect(tipo('"RUSH"')).toBe('RUSH');
    expect(tipo('!!RUSH!!')).toBe('RUSH');
    expect(tipo('STH')).toBe('STH');
    expect(tipo('mts')).toBe('MTS');
  });

  it('acepta el nombre', () => {
    expect(tipo('Urgente')).toBe('RUSH');
    expect(tipo('ship to home')).toBe('STH');
    expect(tipo('My Team Shop')).toBe('MTS');
    expect(tipo('Muestras')).toBe('MUESTRA');
  });

  it('rechaza lo desconocido y lo retirado, diciendo qué se puede usar', () => {
    expect(tipo('RSH')).toContain('Urgente (RUSH)');
    expect(tipo('Retirado')).toContain('retirado');
  });
});

describe('resolverRuta', () => {
  const ruta = (t: string | null) => {
    const r = resolverRuta(t, RUTAS);
    return r.ok ? (r.ruta?.idRuta ?? null) : r.motivo;
  };

  it('vacío es sin ruta', () => {
    expect(ruta(null)).toBeNull();
    expect(ruta(' ')).toBeNull();
  });

  it('acepta número, R3, Ruta 3 y el nombre', () => {
    expect(ruta('3')).toBe(13);
    expect(ruta('R3')).toBe(13);
    expect(ruta('ruta 3')).toBe(13);
    expect(ruta('corte + laser')).toBe(13);
    expect(ruta('Corte')).toBe(11);
  });

  it('rechaza una ruta inexistente o retirada', () => {
    expect(ruta('8')).toContain('no existe');
    expect(ruta('3.5')).toContain('no existe');
    expect(ruta('6')).toContain('retirada');
  });
});

describe('alias de ruta', () => {
  const CON_ALIAS: RutaCatalogo[] = [
    { idRuta: 11, numero: 1, nombre: 'Corte', alias: 'Playera', activa: true },
    { idRuta: 12, numero: 2, nombre: 'Láser', alias: null, activa: true },
  ];

  it('se ve el alias y, sin él, el nombre oficial', () => {
    expect(nombreDeRuta(CON_ALIAS[0])).toBe('Playera');
    expect(nombreDeRuta(CON_ALIAS[1])).toBe('Láser');
    expect(nombreDeRuta({ nombre: 'Corte', alias: '  ' })).toBe('Corte');
  });

  it('la plantilla acepta el alias, el nombre oficial y el número', () => {
    const id = (t: string) => {
      const r = resolverRuta(t, CON_ALIAS);
      return r.ok ? (r.ruta?.idRuta ?? null) : r.motivo;
    };
    expect(id('playera')).toBe(11);
    expect(id('Corte')).toBe(11);
    expect(id('1')).toBe(11);
    expect(id('Láser')).toBe(12);
  });
});
