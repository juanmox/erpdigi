/**
 * Agrega la línea de papel de rollo TEXTPRINT (173014) a las recetas que no tienen ninguna,
 * para poder llenar y liberar las tallas de la receta por talla (docs/06).
 *
 *   node apps/api/scripts/agregar-papel-textprint.mjs                       solo muestra qué haría
 *   node apps/api/scripts/agregar-papel-textprint.mjs --informe salida.xlsx guarda el detalle en Excel
 *   node apps/api/scripts/agregar-papel-textprint.mjs --aplicar             escribe en la base
 *
 * Sin `--aplicar` NO escribe nada. Es repetible: una receta que ya tiene papel de rollo no se toca.
 *
 * Qué agrega, por receta:
 *   - la línea del insumo ligado al tipo de papel TEXTPRINT, en el área Diseño (igual que las
 *     30 que ya existen), con el consumo del Consumo Estándar vigente de la TALLA BASE;
 *   - `varia_por_talla = false`: es un solo valor (el de la base). Los valores por talla se
 *     llenan después con "Prellenar sugeridos".
 *
 * Qué deja FUERA (queda en el informe, para hacerlo a mano):
 *   - recetas cuyo producto usó en producción otro papel además de textprint (Digital Protect,
 *     Chino Alemán…): una línea no puede decir cuál va;
 *   - sin producto, sin talla base o sin Consumo Estándar en la talla base (no hay cantidad que poner);
 *   - recetas con alguna talla ya liberada (el candado de papel lo impide).
 *
 * Las recetas sin producción todavía SÍ entran como textprint (no hay evidencia en contra).
 * Cada línea queda en la bitácora a nombre de "script-papel-textprint".
 */
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import ExcelJS from 'exceljs'

if (!process.env.DATABASE_URL) {
  const env = join(dirname(fileURLToPath(import.meta.url)), '..', '.env')
  if (existsSync(env)) process.loadEnvFile(env)
}
if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL y no se encontró apps/api/.env')
  process.exit(1)
}

const aplicar = process.argv.includes('--aplicar')
const iInforme = process.argv.indexOf('--informe')
const informe = iInforme > -1 ? process.argv[iInforme + 1] : null

const TIPO_PAPEL = 'TEXTPRINT_XP_105_K2_1000'
const AREA = 'Diseño'
const USUARIO = 'script-papel-textprint'
const DECIMALES = 4

const url = new URL(process.env.DATABASE_URL)
console.log(`Base: ${url.hostname}:${url.port || '5432'}${url.pathname}  ·  ${aplicar ? 'MODO APLICAR' : 'solo revisión'}`)

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

const [papel] = await prisma.$queryRaw`
  SELECT tp.id_insumo, i.codigo, i.descripcion, i.costo_promedio::float8 AS costo
  FROM costeo.tipo_papel tp JOIN recetas.insumos i ON i.id_insumo = tp.id_insumo
  WHERE tp.codigo = ${TIPO_PAPEL}`
if (!papel) {
  console.error(`El tipo de papel ${TIPO_PAPEL} no existe o no está ligado a un insumo.`)
  process.exit(1)
}
const [area] = await prisma.$queryRaw`SELECT id_area FROM recetas.areas_uso WHERE nombre = ${AREA}`
if (!area) {
  console.error(`No existe el área "${AREA}".`)
  process.exit(1)
}
console.log(`Papel: ${papel.codigo} ${papel.descripcion} (Q${papel.costo.toFixed(4)}/yd) · Área: ${AREA}`)

// Todas las recetas con líneas, con lo necesario para decidir. Una sola consulta.
const recetas = await prisma.$queryRaw`
  WITH papeles_rollo AS (SELECT DISTINCT id_insumo FROM costeo.tipo_papel WHERE id_insumo IS NOT NULL),
  uso AS (
    SELECT lp.id_producto,
           array_agg(DISTINCT tp.codigo::text ORDER BY tp.codigo::text) AS papeles
    FROM costeo.consumo_papel cp
    JOIN costeo.linea_produccion lp ON lp.id_linea_produccion = cp.id_linea_produccion
    JOIN costeo.tipo_papel tp ON tp.id_tipo_papel = cp.id_tipo_papel
    WHERE cp.anulado_en IS NULL AND cp.origen = 'PRODUCCION'
    GROUP BY lp.id_producto)
  SELECT d.id_desarrollo, d.codigo AS desarrollo, p.id_producto, p.codigo AS producto,
         t.nombre AS talla_base, d.id_talla_base,
         EXISTS (SELECT 1 FROM recetas.desarrollo_insumos x
                 WHERE x.id_desarrollo = d.id_desarrollo
                   AND x.id_insumo IN (SELECT id_insumo FROM papeles_rollo)) AS tiene_rollo,
         EXISTS (SELECT 1 FROM recetas.desarrollo_talla dt
                 WHERE dt.id_desarrollo = d.id_desarrollo AND dt.liberada_en IS NOT NULL) AS hay_liberadas,
         u.papeles AS papeles_usados,
         (SELECT ce.yardas::float8 FROM costeo.consumo_estandar ce
           WHERE ce.id_producto = p.id_producto AND ce.id_talla = d.id_talla_base
             AND ce.vigencia @> current_date LIMIT 1) AS estandar_yd
  FROM recetas.desarrollos d
  LEFT JOIN recetas.productos p ON p.desarrollo = d.codigo
  LEFT JOIN recetas.tallas t ON t.id_talla = d.id_talla_base
  LEFT JOIN uso u ON u.id_producto = p.id_producto
  WHERE EXISTS (SELECT 1 FROM recetas.desarrollo_insumos x WHERE x.id_desarrollo = d.id_desarrollo)
  ORDER BY d.codigo`

const agregan = []
const pendientes = []
let yaTienen = 0
for (const r of recetas) {
  if (r.tiene_rollo) {
    yaTienen++
    continue
  }
  const base = { desarrollo: r.desarrollo, producto: r.producto ?? '', tallaBase: r.talla_base ?? '' }
  const otros = (r.papeles_usados ?? []).filter((c) => c !== TIPO_PAPEL)
  let motivo = null
  if (!r.id_producto) motivo = 'Sin producto'
  else if (!r.id_talla_base) motivo = 'Sin talla base'
  else if (r.hay_liberadas) motivo = 'Tiene tallas liberadas'
  else if (otros.length) motivo = `En producción usó también: ${otros.join(', ')}`
  else if (r.estandar_yd == null) motivo = 'Sin Consumo Estándar vigente en la talla base'
  if (motivo) {
    pendientes.push({ ...base, motivo })
    continue
  }
  const consumo = Number(r.estandar_yd.toFixed(DECIMALES))
  agregan.push({
    ...base,
    idDesarrollo: r.id_desarrollo,
    consumo,
    sinProduccion: !r.papeles_usados,
    costo: consumo * papel.costo,
  })
}

const sinProd = agregan.filter((a) => a.sinProduccion).length
const porMotivo = new Map()
for (const p of pendientes) {
  const k = p.motivo.startsWith('En producción') ? 'En producción usó otro papel' : p.motivo
  porMotivo.set(k, (porMotivo.get(k) ?? 0) + 1)
}
console.log(`\nRecetas con líneas: ${recetas.length}`)
console.log(`  Ya tienen papel de rollo (no se tocan): ${yaTienen}`)
console.log(`  Se agregaría la línea: ${agregan.length} (${agregan.length - sinProd} con producción solo textprint, ${sinProd} sin producción)`)
console.log(`  Quedan para hacer a mano: ${pendientes.length}`)
for (const [k, n] of [...porMotivo].sort((a, b) => b[1] - a[1])) console.log(`    - ${k}: ${n}`)
if (agregan.length) {
  const costos = agregan.map((a) => a.costo).sort((a, b) => a - b)
  console.log(
    `  Sube el costo de esas recetas entre Q${costos[0].toFixed(2)} y Q${costos[costos.length - 1].toFixed(2)} ` +
      `(mediana Q${costos[Math.floor(costos.length / 2)].toFixed(2)}) por prenda en talla base.`,
  )
}

if (informe) {
  const libro = new ExcelJS.Workbook()
  const hojaA = libro.addWorksheet('Se agregan')
  hojaA.addRow(['Desarrollo', 'Producto', 'Talla base', 'Consumo (yd)', 'Sube el costo (Q)', 'Producción'])
  for (const a of agregan)
    hojaA.addRow([a.desarrollo, a.producto, a.tallaBase, a.consumo, Number(a.costo.toFixed(4)), a.sinProduccion ? 'Sin producción' : 'Solo textprint'])
  const hojaP = libro.addWorksheet('A mano')
  hojaP.addRow(['Desarrollo', 'Producto', 'Talla base', 'Por qué queda fuera'])
  for (const p of pendientes) hojaP.addRow([p.desarrollo, p.producto, p.tallaBase, p.motivo])
  for (const h of [hojaA, hojaP]) {
    h.getRow(1).font = { bold: true }
    h.views = [{ state: 'frozen', ySplit: 1 }]
    h.columns.forEach((c) => (c.width = 24))
  }
  await libro.xlsx.writeFile(informe)
  console.log(`\nInforme guardado en ${informe}`)
}

if (!aplicar) {
  console.log('\nNo se escribió nada. Agregá --aplicar para guardar.')
  await prisma.$disconnect()
  process.exit(0)
}

const creadas = await prisma.$transaction(
  async (tx) => {
    // Se vuelve a mirar dentro de la transacción: nadie le puso papel a una receta mientras tanto.
    const ids = agregan.map((a) => a.idDesarrollo)
    const ocupadas = new Set(
      (
        await tx.$queryRaw`
          SELECT DISTINCT di.id_desarrollo FROM recetas.desarrollo_insumos di
          WHERE di.id_desarrollo = ANY(${ids}::int[])
            AND di.id_insumo IN (SELECT id_insumo FROM costeo.tipo_papel WHERE id_insumo IS NOT NULL)`
      ).map((f) => f.id_desarrollo),
    )
    const lista = agregan.filter((a) => !ocupadas.has(a.idDesarrollo))
    for (const a of lista) {
      const linea = await tx.desarrolloInsumo.create({
        data: {
          idDesarrollo: a.idDesarrollo,
          idInsumo: papel.id_insumo,
          consumo: a.consumo,
          idArea: area.id_area,
          variaPorTalla: false,
        },
      })
      await tx.auditoria.create({
        data: {
          usuarioNombre: USUARIO,
          entidad: 'desarrollo_insumos',
          idEntidad: String(linea.idDesarrolloInsumo),
          accion: 'CREATE',
          datosNuevos: {
            idDesarrollo: a.idDesarrollo,
            idInsumo: papel.id_insumo,
            consumo: a.consumo,
            idArea: area.id_area,
            origen: 'script agregar-papel-textprint',
          },
        },
      })
    }
    return lista.length
  },
  { timeout: 120_000 },
)
console.log(`\nAplicado: ${creadas} líneas de ${papel.codigo} creadas.`)
await prisma.$disconnect()
