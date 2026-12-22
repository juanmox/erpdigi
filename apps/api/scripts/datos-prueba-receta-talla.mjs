// Datos de ejemplo para probar la receta por talla. SOLO para una base LOCAL.
//
//   node scripts/datos-prueba-receta-talla.mjs --clave=...   crea (borrando antes lo que hubiera)
//   node scripts/datos-prueba-receta-talla.mjs --limpiar     solo borra
//
// Opciones: --api=http://localhost:4000  --usuario=prueba.receta  --clave=...
// La clave es la de ese usuario local (ADMIN en las dos empresas).
//
// Las órdenes se crean en Digitalpro (CASTA), que no escribe en Google Sheets.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const ExcelJS = require('exceljs');

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.loadEnvFile(resolve(raiz, '.env'));
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const API = `${args.api ?? 'http://localhost:4000'}/erp/api`;
const EJEMPLOS = resolve(raiz, '../../docs/ejemplos-receta-talla');
const PREFIJO = 'PRUEBA-RT';
const OPS = ['26OP900001', '26OP900002'];
const FACTURA = `${PREFIJO}-ROLLOS`;
const IMPRESORA = 'MP 8';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) {
  console.error('Este script solo corre contra una base local.');
  process.exit(1);
}
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const uno = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function limpiar() {
  await db.query('begin');
  const ops = `select id_orden_produccion from costeo.orden_produccion
               where id_empresa = (select id_empresa from core.empresas where codigo = 'CASTA')
                 and anio || 'OP' || lpad(correlativo::text, 6, '0') = any($1)`;
  await db.query(`delete from costeo.consumo_papel where id_orden_produccion in (${ops})`, [OPS]);
  await db.query(
    `delete from costeo.linea_produccion_talla where id_linea_produccion in
       (select id_linea_produccion from costeo.linea_produccion where id_orden_produccion in (${ops}))`,
    [OPS],
  );
  await db.query(`delete from costeo.linea_produccion where id_orden_produccion in (${ops})`, [OPS]);
  await db.query(`delete from costeo.orden_produccion where id_orden_produccion in (${ops})`, [OPS]);
  const rollos = `select r.id_rollo_papel from costeo.rollo_papel r
                  join costeo.factura_papel f using (id_factura_papel) where f.numero_factura = $1`;
  await db.query(`delete from costeo.montaje_rollo where id_rollo_papel in (${rollos})`, [FACTURA]);
  await db.query(`delete from costeo.rollo_papel where id_rollo_papel in (${rollos})`, [FACTURA]);
  await db.query('delete from costeo.factura_papel where numero_factura = $1', [FACTURA]);
  const productos = `select id_producto from recetas.productos where codigo like '${PREFIJO}%'`;
  await db.query(`delete from costeo.consumo_estandar where id_producto in (${productos})`);
  await db.query(`delete from recetas.productos where codigo like '${PREFIJO}%'`);
  await db.query(`delete from recetas.desarrollos where codigo like '${PREFIJO}%'`);
  // El interruptor de la empresa de prueba vuelve a su estado de fábrica.
  await db.query("update core.empresas set consumo_desde_receta = false where codigo = 'CASTA'");
  await db.query('commit');
}

let token;
async function api(ruta, opciones = {}) {
  const esBinario = Buffer.isBuffer(opciones.body);
  const res = await fetch(API + ruta, {
    ...opciones,
    body: esBinario ? opciones.body : opciones.body && JSON.stringify(opciones.body),
    headers: {
      ...(esBinario ? { 'Content-Type': 'application/octet-stream' } : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const binario = res.headers.get('content-type')?.includes('spreadsheetml');
  const cuerpo = binario ? Buffer.from(await res.arrayBuffer()) : await res.json();
  if (!res.ok) throw new Error(`${opciones.method ?? 'GET'} ${ruta} → ${res.status} ${cuerpo.message ?? ''}`);
  return cuerpo;
}
const post = (ruta, body) => api(ruta, { method: 'POST', body });

try {
  await limpiar();
  if (args.limpiar) {
    console.log('Datos de ejemplo borrados.');
    await db.end();
    process.exit(0);
  }

  if (!args.clave) throw new Error('Falta --clave=... (la del usuario de prueba)');
  const login = await post('/auth/login', {
    username: args.usuario ?? 'prueba.receta',
    password: args.clave,
  });
  token = login.accessToken;
  const casta = await uno("select id_empresa from core.empresas where codigo = 'CASTA'");
  token = (await post('/auth/seleccionar-empresa', { idEmpresa: casta.id_empresa })).accessToken;

  const id = async (sql, valor) => {
    const fila = await uno(sql, [valor]);
    if (!fila) throw new Error(`No se encontró "${valor}" en la base local`);
    return Object.values(fila)[0];
  };
  const talla = (n) => id('select id_talla from recetas.tallas where nombre = $1', n);
  const insumo = (c) => id('select id_insumo from recetas.insumos where codigo = $1', c);
  const area = (n) => id('select id_area from recetas.areas_uso where nombre = $1', n);
  const cliente = await uno(
    "select id_cliente, codigo from recetas.clientes where nombre = 'BSN SPORTS'",
  );

  const K2 = ['173014', 'Diseño'];
  const comunes = [
    ['174014', 0.58, 'Corte'],
    ['174094', 0.578, 'Corte'],
    ['6120245', 14, 'Confeccion'],
    ['611009', 1, 'Empaque'],
  ];
  const etiquetas = ['61601105', '61601106', '61601107', '61601108', '61601109'].map((c) => [c, 1, 'Confeccion']);
  const recetas = [
    {
      sufijo: 'A',
      nombre: 'Jersey de prueba (completo)',
      lineas: [[K2[0], 1.22, K2[1]], ['173001', 1.5, 'Transferencia'], ...comunes, ...etiquetas],
      estandar: { S: 1.1, M: 1.16, L: 1.22, XL: 1.3, '2XL': 1.4, '3XL': 1.5 },
    },
    {
      sufijo: 'B',
      nombre: 'Jersey de prueba dama (variante, casi sin estándar)',
      lineas: [[K2[0], 1.2, K2[1]], ...comunes],
      estandar: { L: 1.2 },
    },
    {
      sufijo: 'C',
      nombre: 'Short de prueba (sin papel de rollo en la receta)',
      lineas: [['174014', 0.45, 'Corte'], ['6120245', 9, 'Confeccion']],
      estandar: { M: 0.6, L: 0.65, XL: 0.7 },
    },
    {
      sufijo: 'D',
      nombre: 'Uniforme de prueba (papel muy distinto del estándar)',
      lineas: [[K2[0], 2.7, K2[1]], ['174014', 0.9, 'Corte']],
      estandar: { L: 1.22, XL: 1.3 },
    },
  ];

  const hechos = {};
  for (const r of recetas) {
    const codigo = `${PREFIJO}-${r.sufijo}`;
    const { idDesarrollo } = await post('/recetas/desarrollos', {
      codigo: `${codigo}-DES`,
      descripcion: r.nombre,
      idCliente: cliente.id_cliente,
      idTallaBase: await talla('L'),
      minutosMo: 12,
    });
    for (const [c, consumo, donde] of r.lineas)
      await post(`/recetas/desarrollos/${idDesarrollo}/insumos`, {
        idInsumo: await insumo(c),
        consumo,
        idArea: await area(donde),
      });
    await post(`/recetas/desarrollos/${idDesarrollo}/aprobar`);
    await post('/recetas/productos', {
      codigo,
      descripcion: r.nombre,
      idCliente: cliente.id_cliente,
      desarrollo: `${codigo}-DES`,
    });
    const { id_producto } = await uno('select id_producto from recetas.productos where codigo = $1', [codigo]);
    for (const [t, yd] of Object.entries(r.estandar))
      await post('/costeo/estandar', {
        idProducto: id_producto,
        idTalla: await talla(t),
        pulgadasPapel: +(yd * 36).toFixed(2),
      });
    hechos[r.sufijo] = { idDesarrollo, codigo };
  }

  // Rollo propio para las pruebas, montado en una impresora libre.
  const libre = await uno(
    `select i.id_impresora from costeo.impresora i
     where i.codigo = $1 and not exists (select 1 from costeo.montaje_rollo m
       where m.id_impresora = i.id_impresora and m.desmontado_en is null)`,
    [IMPRESORA],
  );
  const ubicacion = await uno('select id_ubicacion from costeo.ubicacion order by 1 limit 1');
  const tipo = await uno("select id_tipo_papel from costeo.tipo_papel where codigo = 'TEXTPRINT_XP_105_K2_1000'");
  await post('/costeo/rollos/ingreso', {
    numeroFactura: FACTURA,
    fecha: new Date().toISOString().slice(0, 10),
    totalRollos: 2,
    idTipoPapel: tipo.id_tipo_papel,
    idUbicacion: ubicacion.id_ubicacion,
    yardasPorRollo: 1000,
  });
  if (libre) {
    const rollo = await uno(
      `select r.id_rollo_papel from costeo.rollo_papel r join costeo.factura_papel f using (id_factura_papel)
       where f.numero_factura = $1 order by r.secuencia limit 1`,
      [FACTURA],
    );
    await post(`/costeo/rollos/${rollo.id_rollo_papel}/montar`, { idImpresora: libre.id_impresora });
  } else console.log(`⚠ La ${IMPRESORA} ya tiene un rollo montado: montá uno a mano donde quieras probar.`);

  // Órdenes en Digitalpro, por la misma plantilla que usa Diseño.
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await api('/costeo/ordenes/plantilla-importar'));
  const ws = wb.worksheets[0];
  const col = {};
  ws.getRow(4).eachCell((c, i) => (col[String(c.value).toLowerCase()] = i));
  const buscar = (inicio) => {
    const k = Object.keys(col).find((h) => h.startsWith(inicio));
    if (!k) throw new Error(`La plantilla de Órdenes no tiene la columna "${inicio}"`);
    return col[k];
  };
  const hoy = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const filas = [
    [OPS[0], 'PRUEBA-OC-1', 'A', { S: 5, M: 10, L: 10, XL: 5, '2XL': 2 }],
    [OPS[0], 'PRUEBA-OC-1', 'D', { L: 4 }],
    [OPS[1], 'PRUEBA-OC-2', 'B', { M: 3, L: 3 }],
    [OPS[1], 'PRUEBA-OC-2', 'C', { L: 2 }],
  ];
  filas.forEach(([op, oc, sufijo, tallas], i) => {
    const fila = ws.getRow(5 + i);
    fila.getCell(buscar('op')).value = op;
    fila.getCell(buscar('cliente')).value = cliente.codigo;
    fila.getCell(buscar('orden de compra')).value = oc;
    fila.getCell(buscar('producto')).value = hechos[sufijo].codigo;
    fila.getCell(buscar('impresora')).value = IMPRESORA;
    fila.getCell(buscar('fecha cliente')).value = hoy;
    for (const [t, n] of Object.entries(tallas)) fila.getCell(col[t.toLowerCase()]).value = n;
    fila.commit();
  });
  const preview = await api('/costeo/ordenes/importar/preview', {
    method: 'POST',
    body: Buffer.from(await wb.xlsx.writeBuffer()),
  });
  const conError = preview.filas.filter((f) => f.error);
  if (conError.length) throw new Error(`Órdenes con error: ${conError.map((f) => f.error).join(' · ')}`);
  await post('/costeo/ordenes/importar/aplicar', { filas: preview.filas });

  // Plantilla de Excel ya llena, para probar el import sin escribir nada.
  mkdirSync(EJEMPLOS, { recursive: true });
  const a = hechos.A.idDesarrollo;
  const matriz = await api(`/recetas/receta-talla/${a}`);
  const tela = matriz.lineas.find((l) => l.codigo === '174014');
  await api(`/recetas/receta-talla/${a}/lineas/${tela.idLinea}/varia`, { method: 'PATCH', body: { varia: true } });
  const ex = new ExcelJS.Workbook();
  await ex.xlsx.load(await api(`/recetas/receta-talla/excel?id=${a}`));
  const hojaA = ex.worksheets[0];
  const enc = {};
  hojaA.getRow(4).eachCell((c, i) => (enc[String(c.value)] = i));
  hojaA.eachRow((fila, n) => {
    if (n <= 4) return;
    const insumoFila = String(fila.getCell(enc['Código insumo']).value);
    if (insumoFila === '174014') {
      fila.getCell(enc['M']).value = 0.55;
      fila.getCell(enc['XL']).value = 0.64;
      fila.getCell(enc['Revisado (SI)']).value = 'SI';
    }
    if (insumoFila === '173014') {
      for (const [t, v] of Object.entries({ S: 1.1, M: 1.16, XL: 1.3, '2XL': 1.4, '3XL': 1.5 }))
        fila.getCell(enc[t]).value = v;
      fila.getCell(enc['Revisado (SI)']).value = 'SI';
    }
  });
  writeFileSync(resolve(EJEMPLOS, '1-importar-recetas-correcto.xlsx'), Buffer.from(await ex.xlsx.writeBuffer()));
  // Variante con errores a propósito, para ver cómo se muestran.
  hojaA.eachRow((fila, n) => {
    if (n <= 4) return;
    const insumoFila = String(fila.getCell(enc['Código insumo']).value);
    if (insumoFila === '173001') fila.getCell(enc['M']).value = 'mucho';
    if (insumoFila === '174094') fila.getCell(enc['Código insumo']).value = '999999';
    if (insumoFila === '174014') fila.getCell(enc['L']).value = 9;
  });
  writeFileSync(resolve(EJEMPLOS, '2-importar-recetas-con-errores.xlsx'), Buffer.from(await ex.xlsx.writeBuffer()));
  // La tela se vuelve a dejar "sin llenar": así se prueba desde cero.
  await api(`/recetas/receta-talla/${a}/lineas/${tela.idLinea}/varia`, { method: 'PATCH', body: { varia: false } });
  await db.query(
    `update recetas.desarrollo_insumos set talla_decidida = false where id_desarrollo_insumo = $1`,
    [tela.idLinea],
  );

  console.log('Listo.');
  console.log('  Desarrollos:', Object.values(hechos).map((h) => `${h.codigo}-DES`).join(', '));
  console.log('  Órdenes en Digitalpro:', OPS.join(', '), `(impresora ${IMPRESORA})`);
  console.log('  Plantillas de ejemplo en docs/ejemplos-receta-talla/');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
