# 05 — MES: seguimiento de producción por OP

> Análisis del 2026-12-03, actualizado el 2026-12-04 con las decisiones del usuario (§13).
> **Fases 0 y 1 construidas y probadas en local el 2026-12-04, sin desplegar** (§12); el resto no está
> construido. Las cifras salen de la base de **producción** (consultas de solo lectura).

## 1. Qué se quiere

Saber en todo momento **en qué estación está cada prenda de cada OP**, desde que entra hasta que se
exporta, y medir con eso: tiempo de entrega, órdenes por vencer, carga por estación y cumplimiento
con el cliente. Hoy eso vive en Google Sheets + Looker Studio (capturas: piezas por estación en
amarillo, "Órdenes por vencer", "Rush / Muestras", "Seguimiento de órdenes", "BSN Production" y
"Minutos"). El MES reemplaza la captura en Sheets por **escaneo** en cada estación, con el usuario
del ERP como responsable de cada movimiento.

## 2. Lo que ya existe y lo que dicen los datos

| Dato | Dónde está hoy | Estado real (producción, últimos 60 días) |
|---|---|---|
| OP y sus ítems (LINE) | `costeo.orden_produccion`, `costeo.linea_produccion` (import por plantilla, **una fila = un ítem**) | ~110 OP/día, ~410 ítems/día, ~2,700 piezas/día (noviembre) |
| Fecha de ingreso | `fecha_recibido` (OP y línea) | 57 % de las líneas; las migradas del legacy casi no |
| Fecha del cliente / a entregar | `linea_produccion.fecha_cliente`, `fecha_entregar` (por ítem) | 22 %: las cargadas por plantilla sí, las migradas no |
| Fecha de exportación | **no existe** | la fija la estación Despachado |
| Tipo de orden | `linea_produccion.prioridad`, texto libre | vacía 35,303 · `STH` 9,021 · `MTS` 566 · `"RUSH"` 45 · `!!RUSH!!` 17 |
| Estatus | `linea_produccion.estatus` | `ABIERTO`/`Abierto` mezclados; nadie lo actualiza |
| Deporte | `recetas.productos.deporte` | 99.96 % |
| Subcliente / "cliente equivalente" | `productos.id_subcliente`, `id_estilo`, `id_linea`, `id_genero` | subcliente 10 % |
| Minutos por prenda | `recetas.desarrollos.minutos_mo` | **2.6 %** |
| Impresión | `costeo.consumo_papel` (Impresión de OPs) | ya registra quién y cuándo imprimió cada ítem |
| Reposiciones | `costeo.reposicion` | ya registra cada reposición por OP e ítem |
| OF / factura | `costeo.orden_facturacion` | 42 OF |

- **Piezas por ítem: mediana 1, promedio 6.5**, y 3.5 ítems por OP. Por eso la lectura normal es
  **una lectura por OP** que mueve sus ítems de una vez; leer ítem por ítem queda para cuando se
  separan.
- **El 59 % de las OP traen más de un producto** (jersey y pantalón, por ejemplo), y cada prenda se
  hace en una línea de producción distinta: de ahí la ruta por ítem (D-1).

## 3. Estaciones (con subestaciones)

Catálogo en la base, de dos niveles: **estación** y, opcionalmente, **subestación** (`id_estacion_padre`).
Agregar, renombrar o reubicar una no exige desplegar. Una ruta puede apuntar a una estación o a una
subestación; los tableros pueden agrupar por la estación padre.

| Código | Estación | Subestaciones conocidas |
|---|---|---|
| DIS | Diseño | **MON Montaje** (nesting de piezas para imprimir) |
| IMP | Impresión | |
| COR | Corte | |
| TRA | Transferencia | |
| LAS | Láser | |
| BOR | Bordado | |
| HT | Heat Transfer | |
| AUD | Auditoría | |
| REP | Reposiciones | ligada al módulo de Reposiciones (§8) |
| SUP | Supermercado | |
| PRE | Pre-confección | |
| CON | Confección | |
| DES | Despite | despitado (cortar hilos) |
| EMP | Empaque | |
| EXP | Despachado | fija la fecha de exportación |
| — | *(sin padre todavía)* | **DEV Devoluciones, HOLD Hold, TRN Tránsito**: se crean sueltas y se cuelgan de su estación cuando se defina; moverlas no altera su historia |

- **Hold**: queda como subestación, según lo decidido. Se registra con **motivo obligatorio** y en los
  tableros se muestra aparte ("en espera"), para que no se confunda con trabajo que avanza.
- **Fuera de ruta**: las subestaciones sueltas (Devoluciones, Hold, Tránsito) se pueden usar desde
  cualquier punto sin aviso de secuencia; al salir, la prenda vuelve a la ruta donde quedó.
- La **planta** (DT1/DT2) se registrará en el movimiento (Fase 1) y no en la estación: una misma
  estación puede existir en las dos.

## 4. Rutas — por ítem

| Ruta | Corte | Láser | Bordado | Heat Transfer |
|---|---|---|---|---|
| 1 | sí | — | — | sí |
| 2 | — | sí | — | sí |
| 3 | sí | sí | — | sí |
| 4 | sí | sí | sí | sí |
| 5 | sí | — | sí | sí |
| 6 | — | sí | — | **—** |

Todas: Impresión → [Corte] → Transferencia → [Láser] → [Bordado] → [Heat Transfer] → Auditoría →
Reposiciones → Supermercado → Pre-confección → Confección → Despite → Empaque → Despachado.
(Montaje, si se quiere medir desde diseño, se antepone a Impresión en las 6.)

**La ruta es de cada ítem** (decisión D-1). Como la plantilla de Órdenes ya es **una fila por ítem**,
la columna nueva **"Ruta"** encaja natural. Orden de resolución:

1. La columna "Ruta" de la fila (ubicada por nombre de encabezado: los archivos viejos siguen cargando).
2. Si viene vacía, la **ruta por defecto del producto o desarrollo** (campo nuevo, opcional) —
   *pendiente, no está en la Fase 0*: va con la pantalla de Configuración, que es donde se podrá
   editar.
3. Si tampoco hay, el ítem queda "sin ruta": se escanea igual, pero sin validar secuencia.

## 5. Códigos, etiquetas y lectores

### QR, con contenido solo de letras y números
Los dos lectores leen 2D, el QR se lee en cualquier ángulo, tolera etiquetas dañadas y la cámara del
teléfono lo lee bien. Solo mayúsculas y números con prefijo, para que un lector en modo teclado con
otra distribución no cambie símbolos:

| Qué | Contenido | Dónde va |
|---|---|---|
| OP | el código (`26OP036844`) | hoja de ruta de la OP |
| Bulto (porción de un ítem) | `BU` + número | etiqueta que se imprime **al separar** una cantidad |
| Tote | `TT` + número | etiqueta permanente en la caja/estante/carro |
| Estación | `ES` + código (`ESCON`) | cartel fijo en la estación |
| Persona (opcional, futuro) | `US` + número de gafete | gafete |

Debajo de cada QR, el texto legible para teclearlo si la etiqueta se daña.

**La hoja de ruta la imprime el ERP** (D-4): una por OP, con su QR, la lista de ítems con ruta,
tallas y cantidades, y la fecha del cliente. El QR se genera en el navegador (librería JavaScript).

### Lectores: no hace falta instalar software
| Dispositivo | Conexión | Configuración |
|---|---|---|
| Lector de mano AON HS-250 | como **teclado** (USB o Bluetooth HID): escribe el código y un Enter | en el lector: modo HID, sufijo Enter, distribución de teclado. **A confirmar con el equipo en mano** |
| Zebra TC22 (Android) | **DataWedge** (incluido) envía la lectura como teclado a Chrome | un perfil de DataWedge para Chrome: salida por teclado + Enter |
| Teléfono con cámara | la página abre la cámara y decodifica | nada, **pero solo por HTTPS** (`https://erp.lan.digitexsa.com`), no por `http://192.168.2.13` |

## 6. Cómo se captura

### La unidad que se mueve: el **bulto**
- Cada ítem empieza "por iniciar" con su cantidad total. El bulto **se crea con la primera lectura**,
  no al importar: las OP ya cargadas y las que nunca se escaneen no generan filas.
- **Mover una cantidad menor separa el bulto** (D-6): sale un bulto nuevo con lo movido (y su
  etiqueta `BU…` para identificarlo físicamente) y el original se queda con el resto donde estaba.
  El bulto nuevo guarda de cuál salió, así la historia del ítem queda completa.
- Dos bultos del mismo ítem que llegan a la misma estación **se pueden unir** (una acción explícita,
  por ejemplo en Empaque), para no arrastrar fragmentos.
- La cantidad es **del ítem**, no por talla, en la primera versión (D-10): si en planta se separa por
  talla ("se fueron las L"), habría que llevarla por talla; es más preciso y más lento de capturar.

### Pantalla "Escanear" (mobile-first, TC22 y teléfono; también en PC)
1. **Estación**: se escanea el cartel `ES…` o se elige de la lista. Queda fija hasta cambiarla.
2. **Acción**: Ingreso (por defecto) o Salida.
3. **(Opcional) Tote**: lo siguiente que se lea entra a ese tote.
4. **Lectura**:
   - **QR de la OP** → aparecen sus bultos que **corresponden a esta estación** según la ruta de cada
     ítem, **ya marcados con su cantidad completa**. Lo normal es confirmar con un toque. Para mover
     parcial, se cambia la cantidad de un bulto (y se imprime la etiqueta del bulto separado). Los ítems
     cuya ruta no pasa por esta estación aparecen en gris y no se mueven.
   - **QR de un bulto** → mueve solo ese bulto.
   - **QR de un tote** → mueve todo lo que contiene.
5. Respuesta inmediata con color, sonido y vibración: verde (correcto), ámbar (fuera de la secuencia
   de su ruta: pide confirmar), rojo (no existe, es de otra empresa, ya está aquí).
6. Contador de la sesión y **"Deshacer la última"**.

**Quién lo hizo**: el usuario de la sesión; cada movimiento guarda usuario, hora del equipo y del
servidor, estación, dispositivo y origen (lector, cámara, tecleo, automático). Para equipos
compartidos queda prevista una mejora futura: "modo estación" con gafete.

### Ingreso y salida
Ingreso obligatorio; salida **opcional por estación** (configurable). Ingresar a la siguiente cierra
sola la anterior. Donde se pida salida se separa tiempo en cola de tiempo de proceso.

### Robustez
- **Sin red**: las lecturas se guardan en el equipo y se envían al volver la conexión; cada una lleva
  un identificador único, así que reenviarla no la duplica.
- **Hora**: la del escaneo y la de llegada al servidor; una diferencia grande se marca para revisar.
- **Correcciones**: un movimiento nunca se borra; se anula con motivo (bitácora). Los supervisores
  corrigen movimientos ajenos.
- **Fuera de ruta**: aviso con confirmación, no bloqueo; queda marcado para el reporte de saltos.
- **Cantidades**: el servidor impide mover más de lo que el bulto tiene, y bloquea la fila del bulto
  durante el movimiento (dos lecturas simultáneas no lo cuentan dos veces).

## 7. Modelo de datos

Schema nuevo **`produccion`** (el módulo Producción del roadmap; el MES es su primera parte).

| Tabla | Para qué |
|---|---|
| `estacion` | Catálogo de dos niveles (`id_estacion_padre`): código, nombre, orden, planta, pide salida, usa tote, activa |
| `ruta`, `ruta_estacion` | Las 6 rutas y su secuencia |
| `tipo_orden` | NORMAL (vacío), RUSH = Urgente, STH = Ship to Home, MTS = My Team Shop (+ lo que haga falta) |
| `lectura` | Un acto de escaneo (o de unir o ajustar): id único que genera el equipo, tipo, estación, planta, usuario, horas (equipo y servidor), origen, motivo, anulación |
| `bulto` | Porción de un ítem: ítem, cantidad, código `BU…`, bulto de origen, estación actual, último paso de su ruta, estado (por iniciar, en proceso, terminado, exportado, unido, anulado), desde cuándo, empresa |
| `movimiento` | **Registro inmutable**: lectura, bulto, tipo (ingreso, salida, separación, unión, ajuste), cantidad, fuera de secuencia, nota, y cómo estaba el bulto antes (para poder anular) |
| `linea_planta`, `linea_planta_estilo` | Líneas de producción de la planta y los estilos que hace cada una |
| `rack`, `rack_nivel` | Racks de Supermercado y Pre-confección y sus niveles |
| `contenedor`, `contenedor_bulto` | Totes y unipacks, y sus bultos (con desde/hasta) |
| `pronostico` | Piezas pronosticadas por cliente y mes |

En tablas existentes: `linea_produccion.id_ruta`, `id_tipo_orden` y `fecha_exportacion` (cuando
todo el ítem llega a Despachado); `orden_produccion.fecha_exportacion` (cuando llega el último
ítem); ruta por defecto en el producto o desarrollo.

- **Invariante**: la suma de las cantidades de los bultos vivos de un ítem es igual a la cantidad del
  ítem. Se verifica en la transacción de cada movimiento.
- **Empresa**: bultos y movimientos llevan `id_empresa` (D-7). Cada empresa ve lo suyo; un permiso
  aparte da la **vista consolidada de planta**.
- **Volumen**: ~410 bultos nuevos por día más las separaciones; 2,000 a 4,000 movimientos diarios.

## 8. Integración con lo que ya existe

- **Impresión**: al enviar el consumo en Impresión de OPs se registra el ingreso a Impresión del ítem
  automáticamente (origen "automático"), sin escanear.
- **Reposiciones**: el historial de la OP muestra sus reposiciones junto con los movimientos; aviso
  (no bloqueo) si un ítem sale de Reposiciones con reposiciones aún no despachadas.
- **Despachado**: fija la fecha de exportación del ítem y de la OP; más adelante, liga a la OF.
- **Avisos**: mismo mecanismo de avisos ya construido (RUSH que ingresó, bulto detenido más de X
  horas, vence mañana), respetando la casilla "Recibe avisos" por rol.
- **Espejo a Google Sheets** (D-9), por un tiempo, para que Looker siga funcionando: cada movimiento
  escribe una fila en el libro que hoy alimenta los tableros, sin bloquear el guardado (mismo patrón
  que Reposiciones e Impresión). **Hace falta el libro y el formato de columnas actuales.**

## 9. Páginas

| # | Página | Contenido | Dónde |
|---|---|---|---|
| 1 | **Tarjeta MES** en Inicio | Acceso y un KPI (en proceso, vencidas) | ERP |
| 2 | **Escanear** | §6 | ERP |
| 3 | **Piezas por estación** (la amarilla) | Cliente → cliente equivalente/deporte × estación, en piezas. Filtros: semana, año, cliente, estación, empresa (o consolidado). Clic en una celda: lista de OP | ERP |
| 4 | **Por vencer y críticas** | Días a la fecha del cliente en tramos (vencidas, 1-3, 4-5, 6-7) con los mismos colores; por exportar; dónde está cada ítem | ERP |
| 5 | **Tipo de orden** | Urgente, STH, MTS con su estación y fecha del cliente | ERP |
| 6 | **Seguimiento de OP** | Buscar o escanear una OP: línea de tiempo por ítem y bulto, quién, cuándo, cuánto tiempo, separaciones, holds, reposiciones, impresión, exportación | ERP |
| 7 | **Capacidad (minutos)** | Minutos requeridos contra disponibles por día | ERP, al final |
| + | **Tablero gerencial** | Exportado vs pronóstico, a tiempo vs tarde por mes, lead time y exportado por deporte | Superset |
| + | **Pantalla de planta (TV)** | Por estación: lo que tiene, lo más viejo, lo urgente | ERP |
| + | **Configuración** | Estaciones y subestaciones, rutas, totes, impresión de carteles y etiquetas | ERP |

La productividad por persona (movimientos por usuario y turno) la ven **solo supervisión y
gerencia** (D-5), con un permiso propio.

## 10. Métricas

- **Lead time**: exportación − ingreso, por ítem, OP, cliente, deporte, ruta.
- **A tiempo**: exportación ≤ fecha del cliente (que ya es por ítem); unidades tarde por mes.
- **Tiempo por estación** (cola y proceso) y **cuellos de botella**.
- **Antigüedad del WIP**: bultos detenidos más de X horas.
- **Saltos, retrocesos, holds y reprocesos**.
- **Productividad por persona y turno** (solo supervisión y gerencia).

## 11. Observaciones pendientes

1. **Arranque (D-8, sí)**: carga inicial de dónde está hoy cada ítem en proceso, desde la hoja de
   Sheets del seguimiento actual, el día que se active. **Hace falta ese libro.**
2. **Calidad de datos**: normalizar el tipo de orden (`"RUSH"` con comillas y `!!RUSH!!` → Urgente) y
   el estatus; exigir fecha del cliente en la plantilla (hoy falta en las migradas).
3. **Minutos por prenda**: la página 7 necesita cargarlos (hoy solo el 2.6 %).
4. **Pronóstico**: hay que cargarlo para "Exported vs Forecast".
5. **MUESTRAS**: resuelto, es un tipo de orden (D-11).
6. **OP cancelada** después de empezar: falta un estado "cancelada" que saque sus bultos del WIP sin
   borrar la historia. Hoy un ítem con seguimiento **no se puede eliminar** desde Órdenes. El cambio
   de cantidad ya tiene regla (D-12).
7. **Wi-Fi en planta**: verificar cobertura antes de ubicar los lectores.
8. **Permisos**: escanear por estación según rol, corregir movimientos ajenos (supervisión),
   configurar (administración), vista consolidada, productividad.

## 12. Plan por fases

| Fase | Contenido | Estimado |
|---|---|---|
| 0 | Schema `produccion`: estaciones con subestaciones, rutas, tipo de orden; columna "Ruta" en la plantilla; normalizar tipo de orden; fechas de exportación; permisos | 2 días |
| 1 | Bultos y movimientos (con separación y unión) + página **Escanear** (lectores como teclado y TC22) + **hoja de ruta con QR** + **Seguimiento de OP** | 6-8 días |
| 2 | **Piloto** en 1 o 2 estaciones con el equipo real | 1 semana de uso |
| 3 | Totes, cola sin red, cámara, ingreso automático de Impresión, espejo a Sheets, carga inicial | 4-5 días |
| 4 | Piezas por estación, Por vencer, Tipo de orden, pantalla de planta, avisos | 3-4 días |
| 5 | Vistas de `analitica` + tablero gerencial en Superset + pronóstico | 2-3 días |
| 6 | Capacidad (minutos), tras cargar los minutos por prenda | 2 días |

Total de desarrollo: **unos 19 a 24 días** (las cantidades parciales y la ruta por ítem suman unos 4
días sobre el estimado inicial), más el piloto.

### Fase 0 — hecha en local (2026-12-04), sin desplegar
- Migración `20261204120000_mes_catalogos` (+ rollback): schema `produccion` con 19 estaciones
  (Montaje bajo Diseño; Devoluciones, Hold y Tránsito sin padre y "fuera de ruta"; Hold pide motivo),
  las 6 rutas con sus secuencias y los 5 tipos de orden (**NORMAL id 1**, default de la línea). En
  `costeo.linea_produccion`: `id_ruta`, `id_tipo_orden` (NOT NULL) y `fecha_exportacion`; en
  `orden_produccion`: `fecha_exportacion`. El tipo se rellena desde el texto `prioridad`, que **no se
  toca**.
- Plantilla de Órdenes: "Prioridad" pasa a **"Tipo de orden (opcional)"** (los archivos viejos siguen
  cargando) y **"Ruta (opcional)"** al final (`3`, `R3`, `Ruta 3` o el nombre). Hojas de referencia
  "Rutas" y "Tipos de orden". Un tipo o ruta mal escritos son **error de la fila**, no "Normal" en
  silencio, y el aplicar los vuelve a resolver en el servidor (`common/mes-catalogos.ts`).
- Ficha de la OP con columnas Tipo y Ruta; el editor de ítem cambia el campo de texto "Prioridad" por
  selectores de Tipo de orden y Ruta (se pueden cambiar aunque el ítem ya esté impreso).
- Permisos `produccion.*` (6) y rol aditivo `MES_OPERARIO`. ADMIN todos; SUPERVISOR_PRODUCCION
  ver/capturar/corregir/productividad; GERENCIA_COSTEO ver/consolidado/productividad (en producción
  es personalizado: asignarlos desde /roles). **Ningún endpoint los exige todavía** (llegan en la Fase 1).
- Fuera de la Fase 0: ruta por defecto del producto, planta en la estación, tarjeta MES y toda
  pantalla de captura.
- **Al desplegar**: respaldo de `costeo` y `core`; `deploy.sh` (crea el schema, rellena ~45,000 líneas);
  seed por separado; volver a entrar. Las plantillas que ya están en uso siguen sirviendo.

### Fase 1 — hecha en local (2026-12-04), sin desplegar
- Migración `20261204160000_mes_bultos` (+ rollback): `produccion.lectura`, `bulto` y `movimiento`, y
  `estacion.marca_exportacion` (solo Despachado). Dependencias nuevas en la web: `qrcode` y `jsqr`.
- Módulo `produccion-mes` y dos páginas: **Escanear** (`/produccion/escanear`, permiso
  `produccion.movimiento.capturar`) y **Seguimiento de OP** (`/produccion/seguimiento`,
  `produccion.mes.ver`). El mosaico "Producción" de Inicio queda activo.
- **Escanear**: estación elegida de la lista o leyendo su cartel; Ingreso o Salida; planta; el QR de
  la OP muestra sus bultos ya marcados según la ruta; un bulto sin avisos se mueve solo al leerlo;
  cantidad parcial con etiqueta; "Deshacer la última". A mano basta el correlativo de la OP. En equipos
  táctiles el teclado en pantalla no se abre salvo que se pida.
- **Cámara** (teléfono sin lector): con el campo vacío el botón es "Cámara". Con HTTPS o en localhost
  abre el video en vivo; por `http://` con IP el navegador no lo permite y se toma una **foto** del QR.
  La lectura queda con origen `CAMARA`.
- **Seguimiento de OP**: cabecera con fecha del cliente y días que faltan, ruta de cada ítem con la
  cantidad en cada paso, bultos (etiqueta, unir, ajustar), reposiciones y línea de tiempo con anular.
- **Impresión**: hoja de ruta carta por OP (por día de carga o por lista de códigos, máximo 200),
  etiqueta de bulto de 100×60 mm y carteles de estación (`produccion.configurar`: de fábrica, solo ADMIN).
- **Reglas del servidor**:
  - Avisos con confirmación, no bloqueo: salta pasos, retrocede, fuera de su ruta, ya despachado.
    Bloqueado: ya está ahí, o volver a despachar lo despachado. La primera lectura de un ítem no se
    marca como salto (el arranque real todavía no está cargado).
  - Las estaciones que no están en ninguna ruta (Diseño, Montaje) y las "fuera de ruta" (Devoluciones,
    Hold, Tránsito) no validan secuencia ni mueven la posición en la ruta. Una subestación cuenta como
    el paso de su estación.
  - Al leer una OP, lo que está fuera de la ruta de esa estación sale en gris; se puede mover leyendo
    el bulto mismo.
  - La planta (DT1/DT2, las mismas de Reposiciones) es obligatoria si la empresa tiene plantas.
  - Reenviar la misma lectura no duplica. Las líneas se bloquean durante el movimiento.
  - **Anular va de la última hacia atrás**: no se anula una lectura si sus bultos tuvieron otra
    después. La propia la anula quien la hizo; la ajena pide `produccion.movimiento.corregir`.
  - **Cambio de cantidad del ítem (D-12)**: la diferencia se aplica a lo "por iniciar" con un ajuste
    automático; si lo que sobra ya está en proceso, no se puede mover nada del ítem hasta que
    supervisión **ajuste** el bulto.
  - Despachado fija la fecha de exportación del ítem y de la OP.
  - A la bitácora van solo las anulaciones y los ajustes; el historial normal son las lecturas.
- Las yardas de un servicio se muestran como `yd` y no se suman con las prendas.
- **Verificado**: 91 pruebas unitarias; 64 comprobaciones por API (permisos, parciales, unión,
  anulación, concurrencia, ajuste, aislamiento por empresa, bitácora); navegador a 1500, 820 y 390 px
  sin desborde ni errores de consola. **No probado con los lectores reales** (HS-250 y TC22).
- **Fuera de la Fase 1**: totes, cola sin red, ingreso automático desde Impresión, espejo a
  Sheets, carga inicial, tarjeta MES con KPI y pantalla de configuración.
- **Al desplegar** (junto con la Fase 0): respaldo de `costeo` y `core`; `deploy.sh` (instala `qrcode`, `jsqr` y
  aplica las dos migraciones); seed por separado; asignar `MES_OPERARIO` desde /usuarios; volver a entrar.

## 13. Decisiones

| # | Pregunta | Decisión (2026-12-04) |
|---|---|---|
| D-1 | ¿Ruta por OP o por ítem? | **Por ítem**: una OP puede llevar jersey y pantalón, cada uno en otra línea de producción |
| D-2 | ¿"Despite"? | **Sí**: estación del despitado |
| D-3 | Montaje, Devoluciones, Hold, Tránsito | **Subestaciones**. Montaje es subestación de Diseño (nesting). Devoluciones, Hold y Tránsito, padre por definir. Todas las estaciones pueden tener subestaciones |
| D-4 | ¿Quién imprime la hoja de ruta? | **El ERP** |
| D-5 | ¿Quién ve la productividad por persona? | **Supervisión y gerencia** |
| D-6 | ¿Cantidades parciales? | **Sí, desde el inicio** |
| D-7 | ¿Vista por empresa o consolidada? | **Por empresa + permiso de vista consolidada** |
| D-8 | ¿Carga inicial de lo que ya está en proceso? | **Sí** |
| D-9 | ¿Espejo a Sheets en la transición? | **Sí, por un tiempo**, para no cortar Looker de golpe |
| — | Nomenclatura | RUSH = Urgente · STH = Ship to Home · MTS = My Team Shop · vacío = Normal |
| D-10 | ¿Parciales por talla o por cantidad del ítem? | **Por cantidad del ítem** en la primera versión |
| D-11 | ¿MUESTRA es un tipo de orden? | **Sí**: la muestra que se crea al aprobar un desarrollo o durante él, para presentarla al cliente o a quien la necesite |
| D-12 | ¿Qué pasa si cambia la cantidad de un ítem ya iniciado? | **Se ajusta lo por iniciar** y, si no alcanza, se pide decidir (ajuste de supervisión) |
| D-13 | ¿Se confirma cada escaneo? | **No** (2026-12-10): se registra al leer. Solo preguntan retroceso, fuera de ruta y ya despachado; el salto queda marcado |
| D-14 | ¿Cómo se ve lo que salió de una estación y no entró a otra? | Tarjeta automática **En tránsito**; la estación manual Tránsito se retira |
| D-15 | ¿De dónde sale la tela de la hoja de ruta? | **De la receta del producto** × prendas del ítem (estimado) |
| D-16 | Líneas de producción | Número fijo + estilos editables; las asigna Supermercado (elige si hay varias del mismo estilo); de Confección a Empaque |
| D-17 | Resumen para repartir en líneas | Lo que hay en la estación (Confección por defecto) por estilo, deporte y talla; imprimible |
| D-18 | ¿Qué pasa mientras ninguna línea tiene estilos? | Nada se pregunta ni se asigna: la planta arranca sin líneas hasta que se configuren |
| D-19 | ¿Dónde se usan totes, racks y unipacks? | Totes en Impresión, Corte (D-27), Supermercado y Pre-confección; Unipack en Auditoría |
| D-20 | ¿Cómo se vacían? | Solos: el tote al ingresar a una estación sin totes; el unipack al ingresar a otra estación |
| D-21 | ¿Qué hace leer un tote o un unipack? | Registra el ingreso (o la salida, según la acción elegida) de todo su contenido |
| D-22 | ¿Qué marca grande lleva la hoja de ruta? | **Semana ISO e inicial del día** de la fecha del cliente más próxima (`28-V`; martes `M`, miércoles `MI`) |
| D-23 | ¿Se imprime el color de la semana? | **Sin color** hasta que un administrador lo active (Configuración de planta → Hoja de ruta). Cinco colores que se repiten: azul cielo (semanas 1, 6…), verde, naranja, violeta, rosa |
| D-24 | ¿Cómo se ven el tipo de orden y las rutas en la hoja? | El tipo (`STH`, `MTS`, `RUSH`) una sola vez, en rojo sobre amarillo; en la tabla `Ru-1` y debajo la secuencia de las rutas usadas |
| D-25 | ¿Cómo se identifica una línea de la planta? | Con un QR `LN` + número (`LN5`). Al leerlo en Escanear la línea queda **activa** (como un tote) y lo que se lea después, donde toca línea (salida de Supermercado o ingreso a Confección, Despite o Empaque), se le asigna aunque la automática o la pregunta dijeran otra. Si el estilo no es de esa línea se registra igual y se avisa. Se suelta con "Soltar" o al cambiar de estación. Los carteles se imprimen en Configuración → Líneas |
| D-26 | ¿Se puede limitar una línea por deporte? | Sí: cada estilo de una línea puede quedar para "todos los deportes" o solo para algunos. **Manda lo más específico**: si alguna línea declara el estilo y el deporte del producto, solo esas cuentan; si no, las que hacen el estilo de cualquier deporte. Si quedan dos o ninguna, Supermercado elige |
| D-27 | ¿Hay totes en Impresión y Corte? | Sí (también se les pueden crear racks). Sigue D-20: un tote cargado en Impresión llega con su contenido a Corte, pero **se vacía solo al ingresar a una estación sin totes** (Transferencia, Láser, etc.) |
| D-28 | ¿Se exporta el resumen de prendas? | Sí, a Excel: la matriz estilo × deporte × talla con totales, una tabla por talla y otra por OP, con los mismos filtros que la pantalla |

### Líneas, racks y contenedores (2026-12-10)
- **Líneas**: tablas `linea_planta` y `linea_planta_estilo` (la migración siembra las líneas 1 a 20, sin
  estilos). El código no usa "línea de producción" para esto porque ese nombre ya es el ítem de la OP.
- La línea se asigna al dar **salida de Supermercado** o, si no se registró, al entrar a Confección,
  Despite o Empaque. Una sola línea para el estilo: automática. Varias o ninguna: Escanear pregunta con
  botones agrupados por estilo. "Cambiar línea" (todo el bulto o una parte) está en Seguimiento de OP y
  queda en el historial; se puede anular.
- **Estaciones** se filtra y se desglosa por línea (más "Sin línea"); la línea sale en la etiqueta del
  bulto y en la hoja de ruta.
- **Códigos QR**: `TT`n (tote), `UP`n (unipack), `NV` + rack + nivel (`NVA03`), `LN`n (línea de la planta).
- **Escanear**: leer un tote lo deja activo y lo siguiente entra en él, hasta "Soltar" u otro tote. Leer un
  nivel y luego el tote (en cualquier orden) lo ubica. Leer una OP sin estación elegida lleva a su
  Seguimiento, que dice dónde está.
- **Configuración de planta** (`/produccion/configuracion`, `produccion.configurar`): líneas y sus
  estilos, racks y niveles, totes, unipacks e impresión de etiquetas. Quitar algo con historia lo retira
  (no lo borra); no se quita lo que tiene contenido.
- **Límites**: el rack no tiene campo de planta (DT1/DT2 puede ir en su nombre); un tote que se vacía
  pierde su nivel; ubicar un tote no queda en la bitácora; en qué estaciones aplica cada cosa se cambia
  por base de datos, no por pantalla.
