import QRCode from 'qrcode'
import { encabezadoMarcaHTML, type MarcaEmpresa } from '@/app/marca-empresa'
import { esc, imprimirHTML } from '@/lib/imprimir'
import type { Estacion, Etiqueta, HojaOrden, PrendasPorEstacion, ResumenPrendas } from './types'
import { dia, tallasResumen, tallasTexto } from './utiles'

/** El QR como SVG embebido: se imprime nítido a cualquier tamaño. */
const qr = (texto: string) => QRCode.toString(texto, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })

const BASE = `
  *{box-sizing:border-box;}
  body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:0;}
  .qr svg{display:block;width:100%;height:auto;}
  .urgente{display:inline-block;border:2px solid #b91c1c;color:#b91c1c;font-weight:bold;padding:1px 8px;border-radius:4px;}
`

const yardaje = (n: number, unidad: string) => `${n.toLocaleString('es-GT', { maximumFractionDigits: 2 })} ${esc(unidad === 'YARDAS' ? 'yd' : unidad.toLowerCase())}`

/** El tipo de la orden en la cabecera, como lo conoce la planta: STH, MTS, RUSH. */
const marcaTipo = (codigo: string) => `<span class="tipoorden">${esc(codigo)}</span>`

/** Una hoja carta por orden: su QR, la semana de entrega y los ítems con ruta, tallas y tela. */
export async function imprimirHojasDeRuta(ordenes: HojaOrden[], marca: MarcaEmpresa, colorSemana: boolean) {
  const paginas = await Promise.all(
    ordenes.map(async (o) => {
      const tipos = [...new Set(o.items.map((i) => i.tipoOrden.codigo))].filter((c) => c !== 'NORMAL')
      const mezclados = new Set(o.items.map((i) => i.tipoOrden.codigo)).size > 1
      // Solo si los ítems no comparten fecha se repite en cada uno.
      const variasFechas = new Set(o.items.map((i) => i.fechaCliente?.slice(0, 10))).size > 1
      const rutas = [...new Map(o.items.filter((i) => i.ruta).map((i) => [i.ruta!.numero, { nombre: i.ruta!.nombre, estaciones: i.estaciones }]))].sort(([a], [b]) => a - b)
      const piezas = o.items.reduce((s, i) => s + (i.unidad === 'pz' ? i.cantidad : 0), 0)
      const yardas = o.items.reduce((s, i) => s + (i.unidad === 'yd' ? i.cantidad : 0), 0)
      const filas = o.items
        .map(
          (i) => `<tr>
            <td class="nw"><b>${esc(i.codigoLine)}</b>${mezclados && i.tipoOrden.codigo !== 'NORMAL' ? `<br>${esc(i.tipoOrden.codigo)}` : ''}${variasFechas ? `<br><span class="desc">${dia(i.fechaCliente)}</span>` : ''}</td>
            <td><b>${esc(i.producto)}</b><br><span class="desc">${esc(i.descripcion)}</span></td>
            <td class="nw">${i.ruta ? `<b>Ru-${i.ruta.numero}</b>` : '—'}${i.lineasPlanta.length ? `<br><b>Línea ${i.lineasPlanta.join(', ')}</b>` : ''}</td>
            <td>${esc(tallasTexto(i))}</td>
            <td class="r"><b>${i.cantidad}</b>${i.unidad === 'yd' ? ' yd' : ''}</td>
            <td>${
              i.telas === null
                ? '—'
                : i.telas.length === 0
                  ? 'Sin receta'
                  : i.telas.map((t) => `<div class="tela"><b>${yardaje(t.cantidad, t.unidad)}</b> <span class="desc">${esc(t.descripcion)}</span></div>`).join('')
            }</td>
          </tr>`,
        )
        .join('')
      return `<section class="hoja">
        <header>
          <div class="titulo">
            <div>${encabezadoMarcaHTML(marca, 40, 180)}</div>
            <div class="sub">HOJA DE RUTA DE PRODUCCIÓN</div>
            <div class="op">${esc(o.codigo)}</div>
            <div class="dato"><span>Cliente</span> <b>${esc(o.cliente ?? '—')}</b></div>
            <div class="dato"><span>Orden de compra</span> <b>${esc(o.ordenCompra ?? '—')}</b></div>
            <div class="dato"><span>Fecha del cliente</span> <b>${dia(o.fechaEntrega)}</b></div>
            ${tipos.length ? `<div class="tipos">${tipos.map(marcaTipo).join(' ')}</div>` : ''}
          </div>
          ${o.semana ? `<div class="semana"${colorSemana ? ` style="background:${o.semana.color}"` : ''}>${esc(o.semana.etiqueta)}</div>` : ''}
          <div class="qrbox"><div class="qr">${await qr(o.codigo)}</div><div class="texto">${esc(o.codigo)}</div></div>
        </header>
        <table>
          <thead><tr><th>Ítem</th><th>Producto</th><th>Ruta</th><th>Tallas</th><th class="r">Cant.</th><th>Tela</th></tr></thead>
          <tbody>${filas}</tbody>
          <tfoot><tr><td colspan="4">${o.items.length} ítem(s)</td><td class="r">${[piezas && `${piezas}`, yardas && `${yardas} yd`].filter(Boolean).join(' · ') || '0'}</td><td></td></tr></tfoot>
        </table>
        ${rutas.length ? `<div class="rutas">${rutas.map(([n, r]) => `<div><b>Ruta ${n}${r.nombre ? ` (${esc(r.nombre)})` : ''}:</b> ${esc(r.estaciones.join(' › '))}</div>`).join('')}</div>` : ''}
        ${
          o.telaTotal.length > 0
            ? `<div class="telatotal">
                <h2>TELA TOTAL DE LA OP</h2>
                <table>
                  <thead><tr><th>Código</th><th>Tela</th><th class="r">Total</th></tr></thead>
                  <tbody>${o.telaTotal.map((t) => `<tr><td>${esc(t.codigo)}</td><td>${esc(t.descripcion)}</td><td class="r"><b>${yardaje(t.cantidad, t.unidad)}</b></td></tr>`).join('')}</tbody>
                </table>
                <p class="nota">Estimado según la receta del producto (talla base): no varía por talla.${o.itemsSinTela > 0 ? ` <b>Faltan ${o.itemsSinTela} ítem(s) sin tela en su receta.</b>` : ''}</p>
              </div>`
            : o.itemsSinTela > 0
              ? '<p class="nota">La receta de estos productos no tiene tela cargada.</p>'
              : ''
        }
      </section>`
    }),
  )
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Hojas de ruta</title><style>${BASE}
    @page{size:letter;margin:0.4in;}
    body{font-size:11px;}
    .hoja{page-break-after:always;}
    .hoja:last-child{page-break-after:auto;}
    header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:12px;}
    .titulo{min-width:0;}
    .sub{font-size:10px;font-weight:bold;letter-spacing:.08em;margin-top:4px;}
    .op{font-size:30px;font-weight:bold;margin:2px 0 6px;}
    .dato{margin-bottom:3px;font-size:12px;} .dato span{display:inline-block;min-width:112px;color:#555;}
    .semana{align-self:center;font-size:76px;line-height:1;font-weight:bold;white-space:nowrap;padding:14px 18px;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    .tipos{margin-top:6px;}
    .tipoorden{display:inline-block;background:#ffff00;color:#e60000;font-size:28px;font-weight:bold;padding:2px 30px;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    .qrbox{width:1.4in;flex:none;text-align:center;}
    .qrbox .texto{font-size:12px;font-weight:bold;margin-top:4px;}
    table{width:100%;border-collapse:collapse;}
    thead{display:table-header-group;}
    tr{page-break-inside:avoid;}
    th,td{border:1px solid #888;padding:4px 6px;vertical-align:top;text-align:left;}
    th{background:#eee;}
    .r{text-align:right;white-space:nowrap;}
    .nw{white-space:nowrap;}
    .desc{color:#444;font-size:9.5px;}
    .tela{margin-bottom:2px;}
    .rutas{margin-top:6px;font-size:10px;line-height:1.5;page-break-inside:avoid;}
    .telatotal{margin-top:12px;page-break-inside:avoid;}
    .telatotal h2{font-size:12px;margin:0 0 4px;}
    .nota{font-size:9.5px;color:#444;margin:4px 0 0;}
    tfoot td{font-weight:bold;background:#f4f4f4;}
  </style></head><body>${paginas.join('')}</body></html>`)
}

/** Lo que hay en una estación por estilo, deporte y talla, para repartirlo en las líneas. */
export function imprimirResumenPrendas(r: ResumenPrendas, marca: MarcaEmpresa, alcance: string[]) {
  const corte = new Date(r.generadoEn).toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false })
  const estilos = r.estilos
    .map(
      (e) => `<section>
        <h2>${esc(e.estilo)}</h2>
        <table>
          <tbody>${e.deportes
            .map((d) => `<tr><td class="dep">${esc(d.deporte)}</td><td>${esc(tallasResumen(d))}</td><td class="r">${d.total}</td></tr>`)
            .join('')}</tbody>
          <tfoot><tr><td class="dep">Total de ${esc(e.estilo)}</td><td>${esc(tallasResumen(e))}</td><td class="r">${e.total}</td></tr></tfoot>
        </table>
      </section>`,
    )
    .join('')
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Resumen de prendas</title><style>${BASE}
    @page{size:letter;margin:0.5in;}
    body{font-size:12px;}
    h1{font-size:18px;margin:8px 0 2px;}
    .sub{color:#555;font-size:11px;margin-bottom:12px;}
    section{margin-bottom:14px;page-break-inside:avoid;}
    h2{font-size:14px;margin:0 0 4px;text-transform:uppercase;}
    table{width:100%;border-collapse:collapse;table-layout:fixed;}
    td{border:1px solid #888;padding:4px 6px;vertical-align:top;overflow-wrap:break-word;}
    .dep{width:24%;}
    .r{width:11%;text-align:right;font-weight:bold;}
    tfoot td{font-weight:bold;background:#eee;}
  </style></head><body>
    ${encabezadoMarcaHTML(marca, 40, 180)}
    <h1>${esc(r.estacion.nombre)}: ${r.ordenes} OP · ${r.piezas} prendas${r.yardas > 0 ? ` · ${r.yardas} yd de servicio` : ''}</h1>
    <div class="sub">${esc([`Al ${corte}`, ...alcance].join(' · '))}</div>
    ${estilos || '<p>No hay prendas en esta estación.</p>'}
  </body></html>`)
}

/** Prendas de todas las estaciones: una tabla por estación con el código de producto de cada ítem. */
export function imprimirPrendasPorEstacion(r: PrendasPorEstacion, marca: MarcaEmpresa, alcance: string[]) {
  const corte = new Date(r.generadoEn).toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false })
  const estaciones = r.estaciones
    .map(
      (e) => `<section>
        <h2>${esc(e.nombre)} <span class="n">${e.ordenes} OP · ${e.piezas} prendas${e.yardas > 0 ? ` · ${e.yardas} yd` : ''}</span></h2>
        <table>
          <thead><tr><th class="est">Estilo · deporte</th><th class="cod">Producto</th><th class="op">OP · Item</th><th>Tallas</th><th class="r">Total</th></tr></thead>
          <tbody>${e.items
            .map((i, n) => {
              const nuevo = n === 0 || e.items[n - 1].estilo !== i.estilo || e.items[n - 1].deporte !== i.deporte
              return `<tr${nuevo ? ' class="g"' : ''}>
                <td class="est">${nuevo ? `<b>${esc(i.estilo)}</b><br><span class="d">${esc(i.deporte)}</span>` : ''}</td>
                <td class="cod"><b>${esc(i.producto)}</b><br><span class="d">${esc(i.descripcion)}</span></td>
                <td class="op">${esc(i.codigoOrden)}<br><span class="d">${esc(i.codigoLine)}</span>${i.subestaciones.length ? `<br><span class="d">${esc(i.subestaciones.join(', '))}</span>` : ''}</td>
                <td>${esc(i.tallas.length ? i.tallas.map((t) => `${t.talla} ${t.cantidad}`).join(' · ') : i.unidad === 'yd' ? 'Servicio por yardas' : 'Sin desglose')}</td>
                <td class="r">${i.cantidad}${i.unidad === 'yd' ? ' yd' : ''}</td>
              </tr>`
            })
            .join('')}</tbody>
        </table>
      </section>`,
    )
    .join('')
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Prendas por estación</title><style>${BASE}
    @page{size:letter landscape;margin:0.4in;}
    body{font-size:10.5px;}
    h1{font-size:17px;margin:8px 0 2px;}
    .sub{color:#555;font-size:10.5px;margin-bottom:10px;}
    section{margin-bottom:12px;}
    h2{font-size:13px;margin:0 0 3px;text-transform:uppercase;}
    h2 .n{font-weight:normal;font-size:11px;color:#444;text-transform:none;}
    table{width:100%;border-collapse:collapse;table-layout:fixed;}
    th,td{border:1px solid #888;padding:3px 5px;vertical-align:top;overflow-wrap:break-word;text-align:left;}
    th{background:#eee;}
    tr{page-break-inside:avoid;}
    .est{width:13%;} .op{width:14%;} .cod{width:30%;} .r{width:8%;text-align:right;font-weight:bold;}
    tr.g td{border-top:2px solid #333;}
    .d{color:#555;font-size:9.5px;}
  </style></head><body>
    ${encabezadoMarcaHTML(marca, 40, 180)}
    <h1>Prendas por estación: ${r.estaciones.length} estaciones · ${r.piezas} prendas${r.yardas > 0 ? ` · ${r.yardas} yd de servicio` : ''}</h1>
    <div class="sub">${esc([`Al ${corte}`, 'Una OP puede estar en varias estaciones a la vez', ...alcance].join(' · '))}</div>
    ${estaciones || '<p>No hay nada en planta.</p>'}
  </body></html>`)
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
        ${e.lineaPlanta ? `<div><b>Línea ${e.lineaPlanta}</b></div>` : ''}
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

/** Etiquetas de niveles de rack, totes y unipacks. */
export async function imprimirEtiquetasPlanta(etiquetas: { codigo: string; titulo: string; detalle?: string }[]) {
  const paginas = await Promise.all(
    etiquetas.map(async (e) => `<section>
      <div class="qr">${await qr(e.codigo)}</div>
      <div class="datos">
        <h1>${esc(e.titulo)}</h1>
        ${e.detalle ? `<div>${esc(e.detalle)}</div>` : ''}
        <div class="cod">${esc(e.codigo)}</div>
      </div>
    </section>`),
  )
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas de planta</title><style>${BASE}
    @page{size:100mm 60mm;margin:3mm;}
    section{display:flex;gap:4mm;align-items:center;height:53mm;overflow:hidden;page-break-after:always;}
    section:last-child{page-break-after:auto;}
    .qr{width:46mm;flex:none;}
    .datos{min-width:0;font-size:12px;overflow-wrap:anywhere;}
    h1{font-size:26px;line-height:1.1;margin:0 0 2mm;}
    .cod{font-size:13px;font-weight:bold;margin-top:3mm;color:#444;}
  </style></head><body>${paginas.join('')}</body></html>`)
}

/** Un cartel carta por línea de la planta (QR LN5), para colgar en la línea. */
export async function imprimirCartelesLineas(lineas: { numero: number; nombre: string | null; estilos: string[] }[]) {
  const paginas = await Promise.all(
    lineas.map(async (l) => `<section>
      <div class="sobre">Línea de producción</div>
      <h1>Línea ${l.numero}</h1>
      <div class="estilos">${l.nombre ? `${esc(l.nombre)}${l.estilos.length ? ' · ' : ''}` : ''}${esc(l.estilos.join(', '))}</div>
      <div class="qr">${await qr(`LN${l.numero}`)}</div>
      <div class="cod">LN${l.numero}</div>
    </section>`),
  )
  imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><title>Carteles de línea</title><style>${BASE}
    @page{size:letter;margin:0.5in;}
    section{text-align:center;page-break-after:always;}
    section:last-child{page-break-after:auto;}
    .sobre{font-size:20px;color:#555;margin-top:0.6in;}
    h1{font-size:72px;margin:6px 0 8px;}
    .estilos{font-size:24px;color:#333;min-height:30px;margin-bottom:24px;}
    .qr{width:5in;margin:0 auto;}
    .cod{font-size:28px;font-weight:bold;margin-top:20px;}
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
