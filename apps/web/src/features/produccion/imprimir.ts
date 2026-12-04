import QRCode from 'qrcode'
import { encabezadoMarcaHTML, type MarcaEmpresa } from '@/app/marca-empresa'
import { esc, imprimirHTML } from '@/lib/imprimir'
import type { Estacion, Etiqueta, HojaOrden } from './types'
import { dia, tallasTexto } from './utiles'

/** El QR como SVG embebido: se imprime nítido a cualquier tamaño. */
const qr = (texto: string) => QRCode.toString(texto, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })

const BASE = `
  *{box-sizing:border-box;}
  body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:0;}
  .qr svg{display:block;width:100%;height:auto;}
  .urgente{display:inline-block;border:2px solid #b91c1c;color:#b91c1c;font-weight:bold;padding:1px 8px;border-radius:4px;}
`

const tipo = (codigo: string, nombre: string) =>
  codigo === 'NORMAL' ? '' : codigo === 'RUSH' ? `<span class="urgente">${esc(nombre.toUpperCase())}</span>` : `<b>${esc(nombre)}</b>`

/** Una hoja carta por orden: su QR, los ítems con ruta y tallas, y la fecha. */
export async function imprimirHojasViajeras(ordenes: HojaOrden[], marca: MarcaEmpresa) {
  const paginas = await Promise.all(
    ordenes.map(async (o) => {
      const tipos = [...new Map(o.items.map((i) => [i.tipoOrden.codigo, i.tipoOrden.nombre]))]
        .map(([c, n]) => tipo(c, n))
        .filter(Boolean)
        .join(' ')
      const fechas = o.items.map((i) => i.fechaCliente).filter((f): f is string => !!f).sort()
      const piezas = o.items.reduce((s, i) => s + (i.unidad === 'pz' ? i.cantidad : 0), 0)
      const yardas = o.items.reduce((s, i) => s + (i.unidad === 'yd' ? i.cantidad : 0), 0)
      const filas = o.items
        .map(
          (i) => `<tr>
            <td><b>${esc(i.codigoLine)}</b>${i.tipoOrden.codigo === 'NORMAL' ? '' : `<br>${tipo(i.tipoOrden.codigo, i.tipoOrden.nombre)}`}</td>
            <td><b>${esc(i.producto)}</b><br><span class="desc">${esc(i.descripcion)}</span></td>
            <td>${i.ruta ? `<b>${i.ruta.numero}</b><br><span class="desc">${esc(i.estaciones.join(' › '))}</span>` : 'Sin ruta'}</td>
            <td>${esc(tallasTexto(i))}</td>
            <td class="r"><b>${i.cantidad}</b>${i.unidad === 'yd' ? ' yd' : ''}</td>
            <td class="r">${dia(i.fechaCliente)}</td>
          </tr>`,
        )
        .join('')
      return `<section class="hoja">
        <header>
          <div class="titulo">
            <div>${encabezadoMarcaHTML(marca, 40, 180)}</div>
            <div class="sub">HOJA VIAJERA DE PRODUCCIÓN</div>
            <div class="op">${esc(o.codigo)}</div>
            <div class="dato"><span>Cliente</span> <b>${esc(o.cliente ?? '—')}</b></div>
            <div class="dato"><span>Orden de compra</span> <b>${esc(o.ordenCompra ?? '—')}</b></div>
            <div class="dato"><span>Fecha del cliente</span> <b>${dia(fechas[0] ?? o.fechaCompromiso)}</b></div>
            <div class="dato">${tipos}</div>
          </div>
          <div class="qrbox"><div class="qr">${await qr(o.codigo)}</div><div class="texto">${esc(o.codigo)}</div></div>
        </header>
        <table>
          <thead><tr><th>Ítem</th><th>Producto</th><th>Ruta</th><th>Tallas</th><th class="r">Cant.</th><th class="r">F. cliente</th></tr></thead>
          <tbody>${filas}</tbody>
          <tfoot><tr><td colspan="4">${o.items.length} ítem(s)</td><td class="r">${[piezas && `${piezas}`, yardas && `${yardas} yd`].filter(Boolean).join(' · ') || '0'}</td><td></td></tr></tfoot>
        </table>
      </section>`
    }),
  )
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Hojas viajeras</title><style>${BASE}
    @page{size:letter;margin:0.4in;}
    body{font-size:11px;}
    .hoja{page-break-after:always;}
    .hoja:last-child{page-break-after:auto;}
    header{display:flex;justify-content:space-between;gap:16px;margin-bottom:12px;}
    .titulo{min-width:0;}
    .sub{font-size:10px;font-weight:bold;letter-spacing:.08em;margin-top:4px;}
    .op{font-size:30px;font-weight:bold;margin:2px 0 6px;}
    .dato{margin-bottom:3px;font-size:12px;} .dato span{display:inline-block;min-width:112px;color:#555;}
    .qrbox{width:1.9in;flex:none;text-align:center;}
    .qrbox .texto{font-size:13px;font-weight:bold;margin-top:4px;}
    table{width:100%;border-collapse:collapse;}
    thead{display:table-header-group;}
    tr{page-break-inside:avoid;}
    th,td{border:1px solid #888;padding:4px 6px;vertical-align:top;text-align:left;}
    th{background:#eee;}
    .r{text-align:right;white-space:nowrap;}
    .desc{color:#444;font-size:9.5px;}
    tfoot td{font-weight:bold;background:#f4f4f4;}
  </style></head><body>${paginas.join('')}</body></html>`)
}

/** La etiqueta de un bulto separado: se pega en lo que se movió. */
export async function imprimirEtiquetas(etiquetas: Etiqueta[]) {
  const paginas = await Promise.all(
    etiquetas.map(async (e) => `<section>
      <div class="qrbox"><div class="qr">${await qr(e.codigo)}</div><div class="cod">${esc(e.codigo)}</div></div>
      <div class="datos">
        <div class="op">${esc(e.op)}</div>
        <div><b>${esc(e.codigoLine)}</b></div>
        <div>${esc(e.producto)}</div>
        <div class="cant">${e.cantidad}${e.unidad === 'yd' ? ' yd' : ''}</div>
        <div>${esc(e.cliente ?? '')}</div>
        <div>${e.ruta ? `Ruta ${e.ruta}` : 'Sin ruta'} · ${dia(e.fechaCliente)}</div>
        ${e.tipoOrden === 'RUSH' ? '<div class="urgente">URGENTE</div>' : e.tipoOrden === 'NORMAL' ? '' : `<div><b>${esc(e.tipoOrden)}</b></div>`}
        ${e.codigoOrigen ? `<div class="origen">Separado de ${esc(e.codigoOrigen)}</div>` : ''}
      </div>
    </section>`),
  )
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas</title><style>${BASE}
    @page{size:100mm 60mm;margin:3mm;}
    section{display:flex;gap:4mm;height:53mm;overflow:hidden;page-break-after:always;}
    section:last-child{page-break-after:auto;}
    .qrbox{width:36mm;flex:none;text-align:center;}
    .cod{font-size:13px;font-weight:bold;margin-top:1mm;}
    .datos{min-width:0;font-size:10px;line-height:1.3;overflow-wrap:anywhere;}
    .op{font-size:15px;font-weight:bold;}
    .cant{font-size:24px;font-weight:bold;line-height:1.1;}
    .origen{color:#555;font-size:8.5px;}
  </style></head><body>${paginas.join('')}</body></html>`)
}

/** Un cartel carta por estación, para pegar en su lugar. */
export async function imprimirCarteles(estaciones: Estacion[]) {
  const nombre = new Map(estaciones.map((e) => [e.idEstacion, e.nombre]))
  const paginas = await Promise.all(
    estaciones.map(async (e) => `<section>
      <div class="sobre">${e.idEstacionPadre ? esc(nombre.get(e.idEstacionPadre) ?? '') : 'Estación'}</div>
      <h1>${esc(e.nombre)}</h1>
      <div class="qr">${await qr(`ES${e.codigo}`)}</div>
      <div class="cod">ES${esc(e.codigo)}</div>
    </section>`),
  )
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Carteles de estación</title><style>${BASE}
    @page{size:letter;margin:0.5in;}
    section{text-align:center;page-break-after:always;}
    section:last-child{page-break-after:auto;}
    .sobre{font-size:20px;color:#555;margin-top:0.6in;}
    h1{font-size:60px;margin:6px 0 30px;}
    .qr{width:5in;margin:0 auto;}
    .cod{font-size:28px;font-weight:bold;margin-top:20px;}
  </style></head><body>${paginas.join('')}</body></html>`)
}
