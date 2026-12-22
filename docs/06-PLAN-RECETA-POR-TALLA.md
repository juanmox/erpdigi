# Receta por talla como fuente de consumos y costos, con migración gradual por producto y talla

> Versión revisada el 2026-12-16. **Fases 1, 1b y 2 construidas en local el 2026-12-20** (sin commitear ni desplegar);
> Fases 3 y 4 pendientes. Lo que cambió al construir está en la sección siguiente y **manda sobre el texto de abajo**.
> Cómo probarlo: `docs/07-GUIA-PRUEBA-RECETA-POR-TALLA.md`.

## Construido el 2026-12-20

**La regla del papel, tal como quedó**: el rollo descuenta lo de la receta solo si se cumplen las tres cosas: el
interruptor de la empresa está encendido, la talla de ese producto está **liberada** y no es `YARDAS`. En cualquier
otro caso usa Consumo Estándar. Tener un valor cargado en la receta no alcanza. Reposiciones (yardas que captura
impresión), papel en blanco y enguiamiento no cambian.

**Dos mejoras agregadas para llenar las recetas**:
- **Prellenado en lote**: "Recetas por talla" → "Prellenar sugeridos…" muestra primero cuántos valores crearía y solo
  escribe al confirmar. Todo queda "sugerido" (no cambia costos ni rollos) y no pisa lo ya decidido. Las etiquetas
  quedan fuera: se reparten receta por receta porque cambian el costo de hoy.
- **Lista de pendientes por volumen**: primero las recetas con más prendas (fecha de entrega en los últimos 90 días o
  posterior), con lo
  que falta llenar, revisar y liberar, y si tienen papel de rollo.

**Copiar de otro desarrollo** (ampliado tras las pruebas): puede agregar además los insumos que falten, con área,
consumo de la talla base y tallas. No toca líneas existentes, no duplica un insumo que ya está en otra área, no agrega
papel de rollo con tallas liberadas, y cuando no copia nada explica por qué. La mano de obra no se copia.

**Ventanas protegidas**: un clic afuera o Escape ya no cierran ninguna ventana que tenga campos (aplica a todo el
ERP; las de solo lectura siguen igual). La matriz además conserva lo escrito sin guardar aunque se cierre.

**Diferencias con el texto de abajo**:
- `costeo.tipo_papel.id_insumo` **ya existía** (2026-12-17) y no es UNIQUE: varios tipos comparten insumo. No se creó.
- El corrido **no se rellena en la migración**: se calcula al leer (base ∪ Consumo Estándar ∪ tallas pedidas, sin
  YARDAS) hasta que se guarde algo.
- Al liberar se **congelan las yardas de papel** (`desarrollo_talla.yd_papel`).
- El candado de una talla liberada cubre su columna y las **líneas de papel del rollo**; hilo, bolsas y demás líneas
  sin papel se pueden seguir editando. ⚠️ Decisión de construcción, pendiente de confirmar.
- El interruptor y el informe quedaron en Consumo Estándar → "Receta vs Estándar"
  (`GET/PATCH /costeo/estandar/fuente-papel`).
- **No construido**: las vistas SQL de costo por talla (el costo lo calcula el servidor), la columna "estado de
  tallas" en Desarrollos y Productos, el aviso de tipo de rollo distinto al montado, el aviso de ±25 % contra lo
  sugerido, ligar el tipo de papel desde Gestión de Rollos, y la Fase 4.

**Hallazgo que condiciona la puesta en marcha** (copia local de producción): solo **26 de 324** recetas tienen una
línea de papel de rollo (`173014`). Sin ella la talla no se puede liberar. El prellenado en lote daría ~3,264 valores
en 237 recetas; 26 valores sin referencia, 22 recetas sin talla base y 65 sin tallas conocidas.

## Context
La receta (`recetas.desarrollo_insumos`) es una sola por desarrollo, medida en su talla base (320 de 348 recetas en
L). Por eso los costos se alejan de la realidad: 126 recetas suman ~7.8 etiquetas de talla por prenda en vez de 1, y
una 5XL se costea con el papel de una L. Además el papel que descuentan los rollos sale de **Consumo Estándar**
(producto × talla), una fuente aparte que no siempre coincide con la receta (BSN-FB01N: 2.745 yd en receta contra
1.222 en estándar).

**Objetivo del usuario**: que la receta sea la fuente prioritaria de TODOS los consumos (costo y papel de rollos), y
llegar ahí **sin parar la producción**: las tallas se van completando y revisando con tiempo; las que ya estén
terminadas usan la receta y las demás siguen como hoy. Tallas como S-M se deciden después. El sistema tiene que ser
robusto y a prueba de errores. Plan anterior (01/12) en `docs/06-PLAN-RECETA-POR-TALLA.md`; esta versión lo reemplaza.

Datos (producción, 15/12): 348 recetas; 22 sin talla base; 44 productos con talla base fuera de su Consumo Estándar
(casi todos juveniles con base L); 278 productos con receta tienen Consumo Estándar; 470 productos con estándar,
7.7 tallas en promedio. En las recetas, la categoría Papel mezcla papel de impresora (`173014 PAPEL DE IMPRESIÓN K2`)
con papeles que no salen del rollo (tissue, film adhesivo, Transjet).

## La regla (una sola, para todo el sistema)
Para un producto y una talla:
- **Talla LIBERADA** en la receta → todos sus insumos salen de la receta de esa talla, incluido el papel que se
  descuenta del rollo.
- **Talla NO liberada** → como hoy: el papel de rollo sale de Consumo Estándar; el resto de insumos, de la receta
  base (marcado "estimado").
- La talla `YARDAS` (servicios) siempre usa Consumo Estándar.
- Por encima de todo, un **interruptor por empresa** (`core.empresas.consumo_desde_receta`, default `false`). Apagado,
  NADIE usa la receta para los rollos aunque haya tallas liberadas: es exactamente lo de hoy, y es el freno de
  emergencia (un clic devuelve todo a Consumo Estándar sin tocar datos).

**Sugerencia sobre tu propuesta**: el interruptor solo no alcanza, porque obligaría a tener todo terminado antes de
prenderlo, y prenderlo con algo a medio llenar movería los rollos de golpe. Por eso se combina con la **liberación
por producto + talla**: el interruptor habilita el mecanismo y cada talla entra cuando alguien la revisa y la
libera. Una talla no se considera terminada por tener datos; solo si alguien la libera. Esto incluye la L, porque su
papel de receta hoy no coincide con el estándar.

## Candados (lo que lo hace a prueba de errores)
1. **Liberar es explícito y con permiso propio** (`recetas.talla.liberar`; ADMIN y EDITOR de fábrica, ajustable en
   /roles). Lo que se libera es el par desarrollo + talla.
2. **Requisitos para liberar**, validados en el servidor:
   - la talla está en el corrido;
   - ningún valor de esa talla queda en "sugerido": todos validados;
   - tiene al menos una línea de **papel de rollo**, es decir un insumo ligado a un `costeo.tipo_papel` (columna nueva
     `tipo_papel.id_insumo`). El papel tissue o el film no cuentan para el rollo;
   - si el papel de rollo difiere más de **±15 %** del Consumo Estándar de esa talla, la pantalla lo muestra y pide un
     **motivo** obligatorio que queda en la auditoría.
3. **Una talla liberada queda bloqueada.** Para cambiar un valor hay que "Reabrir talla" con motivo. Mientras está
   reabierta vuelve a Consumo Estándar; nunca se descuenta del rollo con una receta a medio editar. Mismo patrón que
   reabrir un desarrollo.
4. **El histórico no se recalcula.** Cada `consumo_papel` guarda `fuente_consumo` (`ESTANDAR`/`RECETA`) y lo que
   usó (`id_consumo_estandar`, o el desarrollo + talla y las yardas por pieza congeladas en `yd_por_pieza`). Anular y
   recapturar aplica la regla vigente ese día.
5. **Un solo resolvedor** (`costeo-consumo-papel/fuente-consumo.ts`, puro y con spec) reemplaza las tres lecturas de
   estándar duplicadas de `costeo-consumo-papel.service.ts` (`obtenerOrden`, `pendientes` y `capturarUna`). Si la
   pantalla, el estimado contra el rollo y la captura discreparan, el operario vería un número y se descontaría otro.
6. **Faltantes**: una talla no liberada sin Consumo Estándar sigue "bloqueada" como hoy. El mensaje dice la fuente
   ("falta estándar talla M" o "la receta de la talla M está reabierta").
7. **Antes de prender el interruptor, comparación en paralelo**: un informe "Receta vs Consumo Estándar" por producto
   y talla recalcula lo ya enviado con la receta (yardas por pieza × piezas reales de los últimos 90 días) y dice
   cuántas yardas cambiaría cada producto. No toca ningún dato. Así se ve el efecto antes de que exista.
8. **Al prender el interruptor**, la confirmación muestra cuántas tallas liberadas hay y cuántas yardas habrían
   cambiado según la comparación. Queda en la bitácora.

## Fase 1 — Receta por talla (sin efecto en nada de lo existente)
Migración `…_receta_por_talla` (+ rollback), solo agrega:
- `recetas.desarrollo_talla (id_desarrollo, id_talla, liberada_en, liberada_por, motivo_liberacion, reabierta_en…)`:
  el corrido, y el estado de cada talla. Backfill del corrido = talla base ∪ tallas del Consumo Estándar ∪ tallas
  pedidas en OP (sin YARDAS). **Ninguna talla nace liberada.**
- `desarrollo_insumos.varia_por_talla BOOLEAN NOT NULL DEFAULT false`. `consumo` **sigue NOT NULL** y es el valor de
  la talla base. Así `v_desarrollo_costo`, `v_producto_costo`, el catálogo, el export de Desarrollos, las cotizaciones,
  la tela del MES y `v_costo_op` dan lo mismo el día del despliegue.
- `recetas.desarrollo_insumo_talla` (línea, talla, `consumo >= 0`, estado `SUGERIDO|VALIDADO`, origen
  `PRODUCTO|GENERAL|MANUAL|COPIA|ETIQUETA|EXCEL`, autoría). El 0 significa "no lleva en esta talla", para las etiquetas.
  FKs compuestas a la línea y al corrido. La talla base no tiene fila: su valor es `consumo`. Al cambiar la talla
  base, el servicio intercambia los valores en una transacción, y no se permite con tallas liberadas.
- `recetas.talla_factor` (mediana general contra L: YS .706 · YM .758 · YL .854 · YXL .861 · XS .875 · S .913 · M
  .959 · XL 1.062 · 2XL 1.141 · 3XL 1.233 · 4XL 1.270), solo para sugerir.
- Vistas nuevas, sin tocar las actuales: `v_desarrollo_insumo_talla` y `v_producto_costo_talla`, con la regla de
  arriba para el costo (marcas `liberada` y `estimado`).
- **Sugerido** (decisión del usuario): la proporción talla/base del Consumo Estándar del propio producto; si no
  tiene, la mediana general. Se guarda como SUGERIDO y nunca pisa un valor existente. Redondeo: 0.01 en yardas,
  entero en unidades.
- Servicio `recetas-desarrollos` (permiso `recetas.recetas.editar`, auditoría y frases en la bitácora): corrido,
  valores por talla, escalar (por líneas, "todas las telas", "todo el papel"), validar sugeridos, **copiar las tallas
  de otro desarrollo** (variantes A/Y/W; casa por insumo + área) y costo por talla.
- **Pantalla** (partir `modal-receta-desarrollo.tsx`):
  - Matriz insumo × talla con la base resaltada. Una línea "igual en todas" ocupa una sola celda y el interruptor
    "Varía" la abre ya llena de sugeridos en ámbar.
  - Se puede pegar una fila desde Excel.
  - Fila de costo por talla calculada en el servidor.
  - Estado por talla en la cabecera de cada columna: "en revisión", "liberada 🔒" o "reabierta".
  - Avisos de base fuera del corrido y de diferencias de ±25 % contra lo sugerido.
- **Excel para llenar muchas recetas**: exportar la matriz de los desarrollos filtrados, prellenada, e importarla con
  un preview que muestra solo lo que cambia. Las columnas de talla se ubican por nombre. El formato viejo sigue
  cargando.

## Fase 1b — Etiquetas por talla (asistida, decisión del usuario)
Detecta líneas con `TALLA "X"` en el insumo y propone "varía" con 1 en X y 0 en las demás tallas. Muestra el costo
antes y después y se aplica por desarrollo o en lote. Nunca corre sola.

## Fase 2 — Liberación, resolvedor e interruptor (apagado: los rollos no cambian)
- Migración:
  - `costeo.tipo_papel.id_insumo` (UNIQUE): liga cada papel de rollo con su insumo, desde la pantalla de tipos de papel
    en Gestión de Rollos. Hoy en recetas solo aparece `173014 K2`; los demás se cargan en Inventario y se ligan.
  - `core.empresas.consumo_desde_receta` (default false).
  - `consumo_papel.fuente_consumo` (default `ESTANDAR`) y `yd_por_pieza`, con un CHECK que exige
    `RECETA ⇒ id_consumo_estandar IS NULL`.
  - Ninguna fila existente se toca con UPDATE.
- Liberar y reabrir tallas con los requisitos de los candados 2 y 3, con su permiso, y una columna "estado de
  tallas" en Desarrollos y Productos.
- El resolvedor del candado 5 conserva los campos que ya lee la pantalla (`sinEstandar`, `bloqueada`) y agrega
  `fuenteConsumo`. Avisa, sin bloquear, si el papel de la receta no es del tipo del rollo montado.
- `GET/PATCH /costeo/consumo-papel/configuracion` con permiso nuevo `costeo.consumo.configurar_fuente` (ADMIN y
  ADMIN_IT), copiando el patrón de `InterruptorModoSinValidacion`
  (`features/costeo-reposiciones/components/modo-sin-validacion.tsx`).
- El informe "Receta vs Consumo Estándar" del candado 7 (pantalla y Excel), dentro de Consumo Estándar.
- Impresión de OPs muestra en cada talla de dónde sale el consumo: "receta" o "estándar".

## Fase 3 — Puesta en marcha (operación, sin código)
1. Llenar y revisar recetas por talla, corregir incongruencias (etiquetas, papel de receta frente al estándar, tallas
   base juveniles).
2. Liberar tallas, empezando por los productos de más volumen, mirando el informe.
3. Prender el interruptor en Digitexsa.
4. Seguir liberando. Cuando un producto tenga todas sus tallas liberadas, su Consumo Estándar queda solo como
   referencia histórica.

## Fase 4 — Que el resto del sistema use la regla
- **Hoja de ruta del MES**: la tela por talla con la regla (liberada → receta de la talla; si no → base "estimado").
  Cambia `common/mes-tela.ts` y su spec.
- **Tableros**: `analitica.v_costo_op` costea cada talla con `v_producto_costo_talla`. Mismas columnas y una sola
  agregación; hay que medir el tiempo y refrescar el dataset de Superset.
- **Cotización por talla**: `cotizacion_detalle.id_talla`, snapshot de esa talla, y `recetas.producto_precio`
  preparado sin pantalla. Las 6 cotizaciones guardadas no cambian.

## Lo que NO cambia
Consumo Estándar y su pantalla; enguiamiento y papel en blanco (se siguen sumando aparte); Reposiciones (sus yardas
las captura el equipo de impresión); inventario y reportes de rollos (suman `consumo_papel` como hoy); espejo a
Sheets y FR-RE-0002 (mismas columnas). Con el interruptor prendido, la columna CONSUMO YDS de "Datos" refleja la
receta en las tallas liberadas; las fórmulas de los Dashboards no cambian, pero el informe de teórico contra real sí.

## Archivos críticos
- **API**: `prisma/schema/recetas.prisma`, `costeo.prisma`, `core.prisma`; migraciones nuevas;
  `modules/recetas-desarrollos/*`; `costeo-consumo-papel/costeo-consumo-papel.service.ts` + `fuente-consumo.ts`
  (nuevo) + controller; `costeo-estandar/*` (informe); `costeo-rollos` (ligar tipo de papel); `common/mes-tela.ts`;
  `produccion-mes/mes-consultas.service.ts`; `recetas-cotizaciones/cotizaciones.service.ts`;
  `auditoria/narrador.ts`; `prisma/seed.ts` (2 permisos, `talla_factor`).
- **Web**: `features/catalogo/components/modal-receta-desarrollo.tsx` (+ componentes nuevos),
  `modal-import-desarrollos.tsx`, `tab-desarrollos.tsx`, `tab-productos.tsx`, `features/costeo-consumo/*`,
  `features/costeo-estandar/*`, `features/costeo-rollos/*`, `features/recetas/cotizacion-page.tsx`.
- **A reusar**: `ContenidoSelectTallas`, `ImportPreviewDialog`, preview→aplicar, `@EmpresaActual()`.
- Al ejecutar, reemplazar `docs/06-PLAN-RECETA-POR-TALLA.md` por esta versión.

## Verificación
- **Migraciones**: en una copia de producción, aplicar, probar cada CHECK y FK compuesta, rollback y reaplicar.
- **Paridad tras Fases 1 y 2 con el interruptor apagado**: `v_desarrollo_costo` y `v_producto_costo` idénticos fila
  por fila; la cola de Impresión de OPs (estimados y bloqueos) igual antes y después del resolvedor; capturar la misma
  OP da el mismo `consumo_yd` que hoy; hoja de ruta y reportes de rollos iguales.
- **Specs**: `fuente-consumo` (interruptor apagado, liberada, no liberada, reabierta, sin estándar, YARDAS,
  talla combinada) y receta por talla; la vista SQL y el resolvedor TS dan lo mismo.
- **API** con usuarios desechables borrados por id: liberar sin cumplir cada requisito (rechazos), con diferencia
  mayor a 15 % sin motivo (rechazo) y con motivo (OK); editar una talla liberada (rechazo); reabrir (vuelve a
  estándar); interruptor prendido descontando del rollo correcto con `fuente_consumo=RECETA`; apagado de nuevo usa
  estándar; el informe comparativo cuadra contra SQL; 403 sin permisos.
- **Fase 2 en instancia aislada** (puerto 4055, ids de Sheets falsos) para el espejo.
- **Navegador** a 1500/820/390 px con consola limpia: matriz, liberación, Impresión de OPs con la fuente visible,
  interruptor e informe.
- **Despliegue** por fase, de noche y sin actividad: respaldo de `recetas`, `costeo`, `core` y `analitica`, seed por
  separado (todos vuelven a entrar por los permisos nuevos) y medir la interrupción. El interruptor llega apagado.

