import { sumarTelas, telasDeItem } from './mes-tela';

const linea = (codigo: string, consumo: number) => ({
  codigo,
  descripcion: `Tela ${codigo}`,
  unidad: 'YARDAS',
  consumo,
});

describe('telasDeItem', () => {
  it('multiplica por las prendas y junta la tela repetida en varias áreas', () => {
    expect(
      telasDeItem([linea('A', 0.58), linea('A', 0.16), linea('B', 0.19)], 10),
    ).toEqual([
      { codigo: 'A', descripcion: 'Tela A', unidad: 'YARDAS', cantidad: 7.4 },
      { codigo: 'B', descripcion: 'Tela B', unidad: 'YARDAS', cantidad: 1.9 },
    ]);
  });
  it('no lista telas sin consumo', () => {
    expect(telasDeItem([linea('A', 0)], 10)).toEqual([]);
  });
});

describe('sumarTelas', () => {
  it('da el total de la OP sin errores de coma flotante', () => {
    const items = [
      telasDeItem([linea('A', 0.1)], 1),
      telasDeItem([linea('A', 0.2)], 1),
    ];
    expect(sumarTelas(items.flat())[0].cantidad).toBe(0.3);
  });
});
