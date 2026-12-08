/**
 * Carga en `costeo.equivalencia_hoja` el Excel de equivalencias ya revisado
 * (docs/equivalencias-hoja-solicitudes.xlsx): cómo se escribe en la hoja FR-RE-0002 cada
 * defecto, departamento y tipo de prenda del ERP. Las telas van con su nombre registrado.
 *
 *   node apps/api/scripts/cargar-equivalencias-hoja.mjs docs/equivalencias-hoja-solicitudes.xlsx
 *   node apps/api/scripts/cargar-equivalencias-hoja.mjs <archivo> --aplicar
 *
 * Sin `--aplicar` solo muestra qué cambiaría. Es repetible: una fila con el valor vacío
 * quita su equivalencia (el ERP vuelve a escribir su propio nombre).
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

const [ruta] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const aplicar = process.argv.includes('--aplicar')
if (!ruta) {
  console.error('Uso: node apps/api/scripts/cargar-equivalencias-hoja.mjs <archivo.xlsx> [--aplicar]')
  process.exit(1)
}

const HOJAS = { Defectos: 'DEFECTO', Departamentos: 'DEPARTAMENTO', Prendas: 'PRENDA' }
const COLUMNA_VALOR = 'Se escribe en la hoja'

const libro = new ExcelJS.Workbook()
await libro.xlsx.readFile(ruta)

const filas = []
const errores = []
for (const [nombre, tipo] of Object.entries(HOJAS)) {
  const hoja = libro.getWorksheet(nombre)
  if (!hoja) {
    errores.push(`Falta la pestaña "${nombre}".`)
    continue
  }
  const encabezado = hoja.getRow(1).values
  const columna = encabezado.findIndex((v) => v === COLUMNA_VALOR)
  if (columna < 1) {
    errores.push(`La pestaña "${nombre}" no tiene la columna "${COLUMNA_VALOR}".`)
    continue
  }
  hoja.eachRow((fila, n) => {
    if (n === 1) return
    const clave = String(fila.getCell(1).text ?? '').trim()
    if (!clave) return
    // El valor NO se recorta: las listas de la hoja traen espacios al final en algunos
    // elementos ("32 EXPLOSION ") y tienen que coincidir letra por letra.
    const valor = String(fila.getCell(columna).text ?? '')
    if (valor.length > 60) errores.push(`${nombre} fila ${n}: el valor pasa de 60 caracteres.`)
    if (clave.length > 120) errores.push(`${nombre} fila ${n}: la clave pasa de 120 caracteres.`)
    filas.push({ tipo, clave, valor: valor.trim() ? valor : '' })
  })
}
if (errores.length > 0) {
  console.error(errores.join('\n'))
  process.exit(1)
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })
const actuales = new Map(
  (await prisma.equivalenciaHoja.findMany()).map((e) => [`${e.tipo}|${e.clave}`, e.valor]),
)
const nuevas = filas.filter((f) => f.valor && !actuales.has(`${f.tipo}|${f.clave}`))
const cambiadas = filas.filter((f) => f.valor && actuales.has(`${f.tipo}|${f.clave}`) && actuales.get(`${f.tipo}|${f.clave}`) !== f.valor)
const quitadas = filas.filter((f) => !f.valor && actuales.has(`${f.tipo}|${f.clave}`))
const vacias = filas.filter((f) => !f.valor)

console.log(`Filas leídas: ${filas.length} (sin valor: ${vacias.length})`)
console.log(`Nuevas: ${nuevas.length} · Cambian: ${cambiadas.length} · Se quitan: ${quitadas.length}`)

if (aplicar) {
  await prisma.$transaction([
    ...[...nuevas, ...cambiadas].map(({ tipo, clave, valor }) =>
      prisma.equivalenciaHoja.upsert({
        where: { tipo_clave: { tipo, clave } },
        create: { tipo, clave, valor },
        update: { valor },
      }),
    ),
    ...quitadas.map(({ tipo, clave }) => prisma.equivalenciaHoja.deleteMany({ where: { tipo, clave } })),
  ])
  console.log('Aplicado.')
} else {
  console.log('No se escribió nada. Agregá --aplicar para guardar.')
}
await prisma.$disconnect()
