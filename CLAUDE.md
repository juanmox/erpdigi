# CLAUDE.md — Digitexsa ERP (monorepo nuevo)

## Qué es este proyecto
ERP completo nuevo para Digital Textil, S.A. (Digitexsa), Guatemala — fabricante de uniformes
deportivos. Reemplazó al sistema anterior (`01_erp`, en
`C:\Users\PETER\Documents\Jmox\01_erp`), **apagado el 2026-08-31** — ver "Baja de `01_erp`" y
"Despliegue a producción" más abajo. Resultó ser estrictamente un subconjunto del ERP nuevo, sin
autenticación y sin usuarios reales, así que el corte se adelantó en vez de esperar a la Fase 5.

Repo independiente en `C:\dev\digitexsa-erp` (fuera de `Jmox`, que está sincronizado por Google
Drive for Desktop — un monorepo pnpm+Turborepo genera demasiados archivos para sincronizar ahí
sin riesgo). Cada módulo de negocio nuevo (Inventario, Compras, Ventas, Contabilidad, RRHH,
Producción, Reportes) se construye aquí desde cero, con `recetas` ya migrado como el primer
módulo de referencia — ver "Convenciones heredadas de `recetas`" más abajo.

## Pendiente ahora mismo (arrancar por acá)
Esto quedó decidido en una sesión de Claude Code que corrió por error dentro de `01_erp` en vez
de acá (de ahí este archivo) — dos tareas de UI aprobadas conceptualmente:

1. ✅ **Pantalla de inicio post-login** — completada. `/` ahora muestra `InicioPage`
   (`apps/web/src/features/inicio/inicio-page.tsx`) con sidebar de navegación
   (`apps/web/src/app/sidebar.tsx`, reemplaza el nav superior que tenía `shell.tsx`), franja de 3
   KPIs reales (productos activos + cliente principal vía `recetas/productos` y `recetas/filtros`,
   cotizaciones del mes vía `recetas/cotizaciones`, tipo de cambio vía `recetas/tipo-cambio`) y el
   mosaico de los 8 módulos del roadmap (metadata única en `apps/web/src/app/modulos.ts`, usada
   también por el sidebar). La Cotización se movió de `/` a `/recetas`; `/catalogo` (Gestión de
   datos) no cambió de ruta. Paleta de marca (`--accent-brand` = `#203080` y variantes) agregada
   en `apps/web/src/index.css` como tokens **separados** de `--primary`/`--secondary` — no toca el
   resto de la UI (Cotización, Catálogo) hasta que se confirme la dirección de marca definitiva
   para el login (ítem 2). Verificado visualmente con Playwright (login real, admin seed) contra
   los tres KPIs con datos reales — no hay pantalla en blanco ni 401 nuevos.
2. ✅ **Rediseño de la pantalla de login** — completada
   (`apps/web/src/features/auth/login-page.tsx`). Panel dividido: foto a pantalla completa a la
   izquierda (`object-cover`, degradado oscuro + filo diagonal dorado de acento) con placa blanca
   del logo real (`apps/web/src/assets/logo-digitexsa.png`) sobrepuesta abajo; formulario a la
   derecha. **Sobre `apps/web/src/assets/Football.png`** (revisado a fondo el 2026-09-22): es una
   imagen generada por IA que el usuario ya editó — el original está en
   `Documents\Jmox\Claude\ERP DIGI\Imagenes\`, con tres versiones sucesivas
   (`Football Sin logo` → `Football Sin valla` → `Football digitexsa`). **La que está en el repo es
   la última, la más editada**, verificado por sha256. Lo que se editó fue **el fondo**: la pantalla
   gigante del estadio se tapó y la valla inferior ahora dice TEXSA. Comparando las tres píxel a
   píxel, la única zona que cambia es esa (bbox 35,290–314,621); el jugador no se tocó.
   ⚠️ **Queda un emblema en el pecho de la camiseta** —un escudo azul/blanco/rojo, en la posición
   donde va el de la NFL— **idéntico en las tres versiones**. Ampliado 4x no se lee ninguna marca:
   es una mancha con forma de escudo, típica de IA. El usuario está al tanto y decidió dejarla. Si
   alguna vez se quiere quitar, hay que editar la imagen (no hay versión sin ese escudo) o
   sustituirla por una foto real de Digitexsa: basta cambiar el import en `login-page.tsx`, el
   degradado oscuro y el filo dorado ya están pensados para ir encima de cualquier imagen. Paleta resuelta sin abandonar el azul
   corporativo: se le
   mostraron 3 opciones de acento cálido (Dorado Varsity / Naranja Cancha / Coral Deportivo, mismo
   patrón "azul intacto + acento secundario más vivo") en un artifact comparador
   (https://claude.ai/code/artifact/917fde98-d3e5-4eaa-bf25-bb4c4233b29d) y el usuario eligió
   **Dorado Varsity** (`#c08a25`, token `--accent-warm` en `index.css`) — el azul (`--accent-brand`)
   sigue siendo el color del botón primario; el dorado marca el logo, el foco de campos y detalles
   secundarios. Se omitieron a propósito "Recordarme" y "¿Olvidaste tu contraseña?" (el backend no
   tiene flujo de recuperación de contraseña ni remember-me persistente — si se quiere esa
   funcionalidad, es un alcance nuevo, no parte de este rediseño). El pie muestra "Empresa: Digital
   Textil, S.A." como etiqueta fija, no selector — la selección real de empresa multi-tenant sigue
   pasando después del login vía `SeleccionarEmpresa`, sin cambios. Verificado con Playwright: login
   real contra el backend (usuario admin del seed) llega al panel de inicio sin errores nuevos en
   consola, y el layout responsive (imagen oculta, solo formulario) se probó en viewport móvil.

## Por retomar (decididos, sin fecha — no son prioridad todavía)
Cosas que el usuario pidió o aprobó y dejó para después a propósito. Al retomar una, releer su detalle antes de estimar: lo de abajo es el resumen.

- **Canal de anuncios por el ERP** (decidido el 2026-12-03, "es mucho tiempo para esto, no es una prioridad; pero lo haremos en algún momento").
  Motivo: tras el despliegue de reposiciones nadie avisó a los usuarios de que recargaran y volvieran a entrar, y hoy eso se resuelve por llamada o
  WhatsApp. **Idea**: avisar por el propio ERP a quien lo tenga abierto, reusando los avisos de reposiciones (consulta cada minuto aunque la pestaña
  esté en segundo plano, `features/costeo-reposiciones/use-avisos.ts` + `avisos.tsx`, toast sin vencimiento, contador del menú y notificación de
  Windows). **Estimado: 3 a 4 h la versión básica**, 4 a 5 h con el detector de versión (hecho a partir de las notas, sin releer el código).
  - *Básica*: tabla `core.anuncio` (título, mensaje, tipo informativo/acción/urgente, empresa, vigencia, creado por) y una de lecturas por usuario
    para que un anuncio cerrado no vuelva; endpoints para consultar los vigentes no leídos y para publicar/retirar con un permiso nuevo
    (`plataforma.anuncios.administrar`, solo ADMIN, que exige correr el seed y volver a entrar); pantalla de administración en el menú del avatar
    junto a Usuarios/Roles/Bitácora; toast con "Entendido" y, en los de acción, botón "Recargar ahora"; todo en la bitácora.
  - *Detector de versión nueva* (la parte más útil, ~1 h): el navegador compara la versión cargada con la del servidor y muestra solo "Hay una
    versión nueva, recargar", sin que nadie escriba nada. Habría evitado el problema del 2026-12-03.
  - *Opcional, +1 a 2 h*: destinatarios por rol o por persona en vez de toda la empresa (hay que decidir quién ve qué).
  - ⚠️ **Límites conocidos**: no llega a quien tenga el ERP cerrado (no hay push al teléfono ni al escritorio, igual que los avisos actuales), y
    **el primer despliegue que lo traiga no alcanza a las pestañas abiertas con la versión anterior** hasta que recarguen: ese primero sigue
    necesitando el aviso manual.
  - Recomendación de entonces: básica + detector, y dejar los destinatarios por rol hasta que haya un caso real.
- **Avisos fuera del navegador: Web Push, WhatsApp y correo desde el ERP** (pedido el 2026-12-03, como complemento del canal de anuncios; sin diseñar
  ni estimar). Cubriría lo que el canal de anuncios no puede: avisar a quien **no tiene el ERP abierto** (hoy los avisos de reposiciones solo llegan con
  la pestaña abierta). Cosas ya sabidas que condicionan el diseño, anotadas para no redescubrirlas:
  - **Web Push** necesita contexto seguro, service worker y claves VAPID. Hoy el ERP por `http://192.168.2.13` **no** es contexto seguro (por eso la
    notificación de Windows ya se ofrece solo en `localhost` y `https://erp.lan.digitexsa.com`), y el acceso por IP se quedó como respaldo permanente
    (no hay corte a HTTPS, ver "Reposiciones: seguimiento y flujo de validaciones"). Quien entre por IP no podría suscribirse; el push serviría solo por
    el nombre HTTPS. Además cada navegador/equipo se suscribe por separado y la suscripción puede vencer.
  - **WhatsApp**: exige un proveedor (API oficial de Meta u otro) con número de empresa verificado y **plantillas de mensaje aprobadas** para escribir
    primero a alguien; tiene costo por conversación y los teléfonos de los usuarios hoy **no existen** en `core.usuarios`.
  - **Correo**: `core.usuarios.email` es **opcional** (login por `username`) y muchos usuarios no lo tendrán; hace falta un servidor SMTP o proveedor y
    cuidar el SPF/DKIM de `digitexsa.com` para que no caiga en spam.
  - ⚠️ **Privacidad**: los tres envían contenido a un servicio externo (Meta, el proveedor de correo, los servidores de push del navegador). Decidir
    qué texto se permite viajar (mensajes genéricos tipo "tenés 3 reposiciones por validar", nunca datos de clientes, costos ni OP) antes de construir.
  - Conviene que sea un **canal más del mismo mecanismo de avisos** (cada aviso se publica una vez y cada canal decide cómo entregarlo, respetando la
    casilla "Recibe avisos" por rol), no tres integraciones sueltas.
- **Superset tras el despliegue de reposiciones** (la hace el usuario "cuando me dedique solo a ver dashboards"): refrescar los datasets
  (`PUT /api/v1/dataset/<id>/refresh`, para ver la columna `area` y la vista nueva `v_reposicion_defectos`) y pasar a mano los gráficos "por defecto"
  a `v_reposicion_defectos` (`construir-tableros` no toca tableros ya existentes). Mientras tanto los tableros existentes siguen funcionando.
- **Receta por talla, escalado sugerido, precio preparado y papel desde la receta**: plan completo en
  `docs/06-PLAN-RECETA-POR-TALLA.md` (4 fases desplegables por separado, con interruptor por empresa para la fuente del consumo
  de papel). Pensado para un fin de semana; no ejecutar sin pedirlo.
- **Escanear del MES tolerante a lectores mal configurados** (dejada pendiente el 2026-12-18). En las Zebra TC22 el botón de cámara
  aparecía como "Leer" y había que tocarlo: DataWedge no enviaba Enter. **Se resolvió configurando el equipo** (perfil de DataWedge
  asociado al navegador, Keystroke output → Basic data formatting → Send ENTER key). La mejora, si otros lectores dan lo mismo:
  registrar la lectura aunque llegue sin Enter (ráfaga de lector) y devolver el foco al campo tras tocar "Leer"
  (`escanear-page.tsx`, `enviar()`).

## MES — seguimiento de producción por OP (2026-12-04; Fases 0 y 1 y WIP desplegados el 2026-12-09)
Diseño completo, decisiones D-1 a D-12, plan por fases y estado en
`docs/05-MES-SEGUIMIENTO-PRODUCCION.md`. Lo esencial: ruta de producción **por ítem**, estaciones con
**subestaciones**, **cantidades parciales** desde la Fase 1 (la unidad que se mueve es el "bulto"),
tipo de orden (vacío=Normal, RUSH=Urgente, STH=Ship to Home, MTS=My Team Shop, Muestra), QR
solo con letras y números, y espejo a Sheets durante la transición.
- Fase 0 construida: schema nuevo `produccion` (catálogos globales), columnas `id_ruta`/
  `id_tipo_orden`/`fecha_exportacion`, plantilla de Órdenes con "Tipo de orden" y "Ruta", y permisos
  `produccion.*`. Commit `c2ebf7a`. Detalle en el §12 del documento.
- Fase 1 construida: `produccion.lectura/bulto/movimiento` (migración `20261204160000_mes_bultos`),
  módulo `produccion-mes`, páginas **Escanear** y **Seguimiento de OP**, hoja viajera, etiquetas y
  carteles con QR (dependencia web `qrcode`). Siguiente: Fase 2, piloto con los lectores reales
  (no se han probado el HS-250 ni el TC22).
- ⚠️ Los bultos **se crean con la primera lectura**, no al importar la OP. Un ítem con bultos no se
  puede eliminar desde Órdenes, y anular lecturas va de la última hacia atrás.
- ⚠️ Las reglas de secuencia viven en `common/mes-secuencia.ts` (con spec) y las decide el servidor.
- ✅ **Desplegado el 2026-12-09** (`e296a2e`, `3dc2e4a`, `e693d7a`, `bf881f4`, ~21:40; el WIP, `2d51005`, a las 22:47). Las
  migraciones se ensayaron antes sobre una copia de producción (47,123 líneas): **aplican en ~1 s aunque su fecha es anterior a la
  última ya aplicada** (`migrate deploy` no se queja del orden) y el rollback funciona. Respaldos en `~/backups/mes-antes-*.sql` y
  `wip-antes-*.sql`. La API no respondió 1.2 s en cada despliegue y la web 0. El seed dejó los permisos `produccion.*` solo en ADMIN
  y SUPERVISOR_PRODUCCION (0 usuarios con ese rol) más el rol aditivo `MES_OPERARIO`: **nadie más ve el menú Producción hasta que se
  asigne** (GERENCIA_COSTEO está personalizado y no recibe nada solo). Nadie tuvo que volver a entrar.
- **Pendiente del piloto (personas)**: asignar `MES_OPERARIO` desde /usuarios (esas personas vuelven a entrar una vez), imprimir
  carteles de estación, hojas de ruta y etiquetas, y probar los lectores HS-250 y TC22.
- **Las "hojas viajeras" se llaman "hojas de ruta"** en pantallas, hoja impresa y documento (así las conoce la planta). La ruta de la
  API sigue siendo `GET /produccion/mes/hojas-viajeras`. ⚠️ "Hoja de ruta" no es la "Ruta" del ítem (secuencia de estaciones): la hoja
  imprime la ruta de cada ítem.
- **"Imprimir las del día" de las hojas de ruta usa la fecha en que se CREÓ la OP** (`orden_produccion.creado_en`, anclada a
  UTC-6), no la de escaneos ni la de ítems agregados después a una OP vieja. El aviso de "no hay órdenes" dice día y empresa.
- **Estaciones y WIP (2026-12-09)**: página `/produccion/estaciones` (ítem `ET`, `produccion.mes.ver`; solo lectura) con lo que hay
  en cada estación ahora: bultos, piezas y yardas (sin sumarlas entre sí), urgentes, fecha del cliente vencida y el bulto más viejo.
  `produccion.consolidado.ver` suma las dos empresas.
  - **Atraso por estación**: `produccion.estacion.horas_atraso` (SMALLINT, 1 a 720; migración `20261210120000_mes_horas_atraso`
    + rollback). NULL = el de la estación madre y, si no, el general de **24 h** (`HORAS_ATRASO_GENERAL`, `common/mes-wip.ts` con
    spec). Atrasado = lleva MÁS horas que el límite (`bulto.desde`, tiempo corrido, sin descontar turnos ni fines de semana);
    "por vencer" desde el 75 %. **El servidor calcula todo** (`atrasados`, `semaforo`, `limiteHoras` por estación y por bulto) y la
    pantalla solo pinta; el filtro `soloAtrasados` va en la consulta (un OR por estación con su propio límite), no en el navegador.
  - `PATCH /produccion/mes/estaciones/:id/horas-atraso` (`produccion.configurar`, hoy solo ADMIN; `null` borra el valor): aplica al
    instante porque nada se guarda calculado, y queda en la bitácora narrada ("cambió las horas de atraso de la estación X, de 10 h
    a 26 h"). Botón "Horas de atraso" en la página. **Hoy todas las estaciones usan 24 h**: faltan los valores por estación que
    decida la planta (los ven supervisión y gerencia, la misma pantalla).
  - "Pantalla completa": vista para TV (sin filtros, refresco cada 30 s, Esc para salir).
  - **No incluido a propósito**: vista `analitica` para Superset, límite distinto por tipo de orden (urgentes), descontar turnos y
    fines de semana, capacidad en minutos (solo 2.6 % de las prendas tiene minutos), productividad por persona, pronóstico, y la carga
    inicial de dónde está hoy cada ítem (necesita el libro de Sheets del seguimiento actual).
  - Verificado con 22 comprobaciones por API (límite general y heredado, atrasado y por vencer, filtros, 403/400/404) y navegador a
    1500 y 390 px. Datos de prueba restaurados.
- **Tandas W1 a W3 de las pruebas locales (2026-12-10).** No hubo piloto: el equipo probó en local y pidió 10 cambios; los diez
  quedaron construidos. Decisiones D-13 a D-21 en el documento.
  - **Escanear registra al leer**, con "Deshacer" en el aviso. Solo preguntan retroceso, fuera de ruta y ya despachado
    (`pideConfirmacion()`); saltarse estaciones se registra y queda `fuera_secuencia`. Casilla "Revisar antes de registrar"
    para mover una parte.
  - **En tránsito** (automático): lo `TERMINADO` ya no se cuenta en la estación que dejó; tarjeta propia con "de → a". Solo
    aparece donde se registra salida. La estación manual `TRN` se desactiva (migración `20261211120000`).
  - **Hoja de ruta con tela** por ítem y total de la OP: consumo de la receta × prendas (`common/mes-tela.ts`). Es una
    estimación (talla base); incluye las entretelas de la categoría Telas, con la unidad del insumo.
  - **Resumen de prendas** (pestaña dentro de cada estación y botón en el encabezado de Estaciones; imprimible): estilo × deporte × talla de lo que hay
    ahora. Una parte de un ítem va como "sin desglose" (las parciales no son por talla), así el total siempre cuadra.
  - **Líneas de producción** (`produccion.linea_planta` y sus estilos; la migración siembra las líneas 1 a 20 **sin
    estilos, y mientras ninguna tenga no se pregunta ni se asigna nada**). Se asignan al dar salida de Supermercado (o al
    entrar a Confección, Despite o Empaque): una sola línea del estilo, automática; varias o ninguna, Escanear pregunta.
    ⚠️ En el código "línea de producción" ya es el ítem de la OP (`costeo.linea_produccion`): la de planta es `lineaPlanta`.
  - **Racks, totes y unipacks** (`rack`, `rack_nivel`, `contenedor`, `contenedor_bulto`; QR `NV`, `TT`, `UP`). Leer un tote lo
    deja activo y lo siguiente entra en él; leer uno con contenido mueve todo; se vacían solos al entrar a otra estación.
  - **En qué estación aplica cada cosa** son banderas de `produccion.estacion` (`asigna_linea`, `usa_linea`, `usa_tote`,
    `usa_unipack`; una subestación hereda las de su madre), **sin pantalla para cambiarlas**. Reglas puras en
    `common/mes-planta.ts`.
  - **Configuración de planta** (`/produccion/configuracion`, `produccion.configurar`): líneas, racks, totes, unipacks y sus
    etiquetas.
  - **Hoja de ruta (2026-12-10, segunda ronda)**: marca grande de semana ISO + día de la fecha del cliente (`28-V`,
    `common/mes-semana.ts`, la calcula el servidor); su color de fondo solo si un administrador lo activa en Configuración →
    Hoja de ruta (`produccion.configuracion`, una sola fila; migración `20261213120000_mes_hoja_color`). El tipo de orden va
    una vez (`STH` en rojo sobre amarillo, siempre a color), rutas como `Ru-1` con su secuencia debajo, sin columna de fecha
    (solo si los ítems no la comparten) y QR de 1.4 in. ⚠️ **Al 2026-12-10 ningún ítem de producción tiene ruta asignada**: la
    columna sale con "—" hasta que la plantilla traiga "Ruta".
  - Al desplegar: solo las dos migraciones (`20261211120000` y `20261212120000`; sin seed, sin permisos nuevos, sin volver
    a entrar). El rollback de la segunda borra líneas, racks, contenedores y su historia: correrlo con `psql -1`.
  - Verificado: 125 pruebas unitarias, 69 comprobaciones por API, navegador a 1500, 820 y 390 px, y rollback y reaplicación
    sobre una copia local. **No probado con los lectores reales.**
  - **Pendiente de personas**: elegir los estilos de cada línea, crear racks, niveles, totes y unipacks e imprimir sus
    etiquetas.
  - ✅ **Desplegado el 2026-12-10 a las 20:57** (`d9005e9`, `fb495e9`), sin actividad y sin seed. Respaldo de `core`, `costeo`,
    `produccion` y `recetas` en `~/backups/mes-planta-antes-20261210-205657.sql`. **La API no respondió 1.2 s** y la web 0.
    Producción quedó con 20 líneas sin estilos y 0 lecturas.
  - ✅ **La segunda ronda (`a5aa9b2`, `d5798bc`), el mismo día a las 22:31**: respaldo `~/backups/mes-hoja-antes-20261210-223034.sql`,
    API 1.2 s sin responder y web 0. La semana sale sin color hasta que un administrador la active.
  - ✅ **QR de línea (`306efca`), desplegado el 2026-12-14 a las 07:34**: sin migraciones ni seed; API 1.3 s sin responder y web 0.
    ⚠️ **El build de la API se quedó sin memoria en el servidor** (exit 134): el chequeo de tipos usa ~1.85 GB y el límite por
    defecto de Node es ~2 GB. Se compiló con `NODE_OPTIONS=--max-old-space-size=4096`, que desde entonces pone
    `scripts/deploy.sh` en el build de la API. ⚠️ Si un build de la API falla igual, `nest build` ya borró `dist`: la API
    sigue respondiendo solo mientras el proceso no se reinicie, así que hay que volver a compilar de inmediato.
- **Cinco cambios pedidos el 2026-12-14** (migraciones `20261214120000_mes_lineas_deporte` y
  `20261214130000_mes_totes_corte_impresion`; MES: D-26 a D-28 del documento):
  - Líneas por estilo **y deporte** (`linea_planta_estilo.id_deporte`, NULL = todos; manda lo más específico).
  - Excel del resumen de prendas. Totes también en Impresión y Corte (se vacían al entrar a una estación sin totes).
  - Reposiciones: comentario opcional al entregar; vive en el `motivo` del evento `DESPACHAR` (sin columna nueva).
  - Gestión de Rollos → **Estado de rollos**: En bodega / Agotado / Descartado con motivo, permiso nuevo
    `costeo.rollo.corregir_estado` (ADMIN y ADMIN_IT_COSTEO; correr el seed y volver a entrar). Montado y consumido
    fuera siguen por su propio camino.
- ⚠️ El id 1 de `produccion.tipo_orden` es NORMAL y es el DEFAULT de la línea: no renumerarlo.
- `linea_produccion.prioridad` queda como registro del texto original; manda `id_tipo_orden`.

## Dashboard Prod. — métricas del MES (2026-12-17, desplegado el 2026-12-18)
Página `/produccion/dashboard` (menú "Dashboard Prod.", código `DP`), de tres pestañas pensadas como una historia: **Planta** (¿qué pasó en las
estaciones?), **Entregas** (¿qué se vence?) y **Tipos y exportación** (¿qué clase de trabajo es y qué sale?). Cada una abre con una frase armada por el
servidor. Filtros fijos arriba: cliente, deporte, estilo y período (semana ISO actual por defecto, anterior, próxima o rango de fechas); `Las dos empresas`
con `produccion.consolidado.ver`. Los filtros viven en la URL, así que el enlace se comparte tal cual.
- **Permiso nuevo `produccion.dashboard.ver`** (ADMIN y SUPERVISOR_PRODUCCION de fábrica) y rol aditivo **`MES_DASHBOARD`** (`mes.ver` + `dashboard.ver`) para
  quien deba verlo sin ser supervisor; asignable desde /roles o /usuarios. Correr el seed; quien lo reciba vuelve a entrar.
- **Universo = todo lo cargado** (decisión del usuario): todo ítem con cantidad, sin fecha de arranque del MES. Consecuencia: en producción hay ~5,700 ítems
  vencidos que nunca se exportarán; el rango se filtra por fecha del cliente y el rezago anterior sale como **un solo número** ("N vencidas antes del rango").
- **Planta**: matriz estación × día con selector "Pasaron" (órdenes distintas con INGRESO ese día; `lectura.creado_en` en hora de Guatemala) y "Al cierre"
  (foto del final de cada día, reconstruida de los movimientos: cada movimiento deja al bulto en un estado hasta el siguiente; lo anulado no existió; en
  tránsito y exportado no cuentan). Montaje se suma a Diseño; clic en un número lista las órdenes. Tope de 62 días.
- **Entregas**: tramos de lo no exportado (vencidas · hoy · 1-3 · 4-7 · más de 7), columnas por día de entrega, dónde están las vencidas (estación del bulto más
  viejo del ítem; "Sin iniciar" si nunca se escaneó) y tabla de las más urgentes (se dibujan 20 y "Mostrar más"; el servidor trae 300).
- **Tipos y exportación**: por tipo de orden, por exportar y exportadas, **% a tiempo** y **tiempo promedio en planta** (creación de la OP → exportación; métricas
  sugeridas), y los Rush pendientes. Fuera a propósito: productividad por persona, minutos y pronóstico.
- Código: `produccion-mes/mes-dashboard.service.ts` (SQL agregado, una consulta por bloque), reglas puras en `common/mes-dashboard.ts` (con spec), front en
  `features/produccion/dashboard/` (barras y matriz en HTML/CSS, sin librería de gráficos; colores de estado y rampa azul validados con el validador de paletas).
  Migración `20261217160000_indices_dashboard_produccion` (solo dos índices en `linea_produccion`; rollback).
- ⚠️ Hoy producción tiene **0 lecturas** del MES: Planta mostrará "Sin lecturas del MES en este rango" hasta que la planta escanee; Entregas y Tipos sí funcionan
  (todo "Sin iniciar").
- **Verificado en local** (copia de producción, 162 lecturas): cada número cuadrado con SQL independiente (KPIs, flujo por día y estación, foto al cierre, tramos
  1,258/71/26, 145 antes del rango, exportadas, % a tiempo, tiempo promedio, filtros por cliente y deporte); 164 pruebas unitarias; permisos (403 sin el permiso y en
  consolidado sin su permiso); navegador a 1500 y 390 px sin desborde ni errores de consola; 37-164 ms por endpoint. Usuarios de prueba borrados por id.
- ✅ **Desplegado el 2026-12-18 07:59 (`83e7e48`)**, junto con el área «Bordados» de recetas, el rol `MES_CONFIGURACION` + permiso `produccion.hoja_color.configurar` y el retiro de los roles del encabezado y del
  Panel de inicio. Respaldo `~/backups/dashboard-antes-20261218-075853.sql` (core, costeo, recetas); sin actividad en los 30 min previos; migraciones de índices y de Bordados aplicadas; seed aparte
  (`MES_DASHBOARD` y `MES_CONFIGURACION` creados); **API ≈1.2 s sin responder, web 0**; 233 rutas verificadas. **Pendiente de personas**: asignar `MES_DASHBOARD` / `MES_CONFIGURACION` desde /usuarios
  (quien los reciba vuelve a entrar; los administradores también, para el permiso del color de la hoja de ruta).

### Fechas de Excel leídas como año 46393: Estaciones daba 500 (2026-12-17, corregido y desplegado `f3f9aaf`)
Una celda de fecha sin formato llega como número de serie (`46393` = 2027-01-06) y `fechaCelda()` hacía `new Date("46393")`, que JavaScript lee como el
AÑO 46393. Esas fechas se guardaron en las cargas de Órdenes del 18/11 al 17/12 y, al escanear una orden afectada, `MesEstacionesService.resumen`
reventaba con `RangeError: Invalid time value` y toda la pantalla de Estaciones daba 500.
- `common/excel-celda.ts`: números y textos de 5 dígitos se leen como serial de Excel (`fechaDeSerialExcel`), y una fecha fuera de 1990-2100 es `null`.
  Lo usan los imports de Órdenes, OP → OF, Consumo Estándar y Rollos. El import de Órdenes marca la fila con error si una fecha trae algo ilegible.
  Estaciones ya no depende de que las fechas sean válidas (`diaDeFecha`).
- **Datos corregidos en producción** (4,418 líneas y 1,195 órdenes; todas eran "año-01-01", así que el serial se recuperó exacto con
  `1899-12-30 + año`). Respaldo `~/backups/costeo-antes-fechas-serial-20261217-145826.sql`. API 1.4 s sin responder, sin tocar la web.
- *Lección*: un dato con año absurdo es la huella de un serial de Excel; los índices y pantallas no deben asumir fechas válidas.

- **Área "Bordados" en las recetas (2026-12-17, desplegada; ya estaba insertada a mano en producción desde el 17/12).** El selector "Área" del modal de receta sale de `recetas.areas_uso` (Corte, Confeccion, Diseño,
  Empaque, Transferencia), catálogo **distinto** de `costeo.departamento` y sin seed ni pantalla de alta: migración `20261217170000_area_uso_bordados` (+ rollback, que no
  borra si una receta ya la usa). ⚠️ Ambos catálogos de "área/departamento" están pendientes de unificar a propósito, "más concienzudamente" (decisión del usuario).

- **Rol `MES_CONFIGURACION` (2026-12-18, desplegado):** aditivo (`produccion.mes.ver` + `produccion.configurar`) para quien administra Configuración de planta, racks,
  totes, horas de atraso y la hoja de ruta. Hoy ese permiso es solo de ADMIN; `MES_OPERARIO` no se toca (así no queda `personalizado`). Al desplegar: correr el seed y asignarlo desde /usuarios.
  ⚠️ **El color de fondo de la semana (Configuración → Hoja de ruta) sigue siendo solo de administradores**: permiso aparte `produccion.hoja_color.configurar` (solo ADMIN, en `PERMISOS_PRODUCCION`);
  los dos endpoints `GET/PATCH produccion/mes/configuracion/hoja-ruta` lo exigen a nivel de método (sustituye al `produccion.configurar` de la clase) y la pestaña se oculta sin él. Verificado: con `MES_CONFIGURACION` líneas/racks/totes/unipacks 200 y hoja-ruta 403.
- ✅ **Pendientes "de personas" de Reposiciones: todos HECHOS** (confirmado por el usuario el 2026-12-18): encabezado AREA de "Registro", rol `REPOSICION_ASIGNA_IMPRESORA`,
  encabezados U1/V1/W1 de FR-RE-0002, equivalencias, desactivar `marjoriesv`/`edsonsv`, `REPOSICION_SIN_VALIDACION`, Superset y cambio de contraseñas provisorias.

## Órdenes actualizadas por planificación (2026-12-23, desplegado)
Reporte en Excel de lo que planificación mandó actualizado, con una sección del reporte por producto (`recetas`/`costeo`, migración
`20261223120000_seccion_reparto_y_descripcion_item`): plantilla «Secciones por producto» en Gestión de datos → Productos y columna «Descripción
(opcional)» al final de la plantilla de Órdenes. Código: `costeo-materiales/ordenes-actualizadas-excel.ts`, `common/ordenes-actualizadas.ts` (con spec).
El reporte no muestra ceros. «Pendiente» = todavía sin salida de bodega. Propuesta de secciones por revisar: `docs/secciones-reparto-propuesta.xlsx`.
Pendiente del usuario: revisarla y cargarla en producción; decidir si «sección de reparto» se llama «Sección del reporte» en pantalla.

## MES: rollos, alias de ruta, prendas por estación, acceso por estación y Corte + Diseño en paralelo (2026-12-24, desplegado el 2026-12-28)
Cinco pedidos de planta (migraciones `20261224120000`, `20261224130000` y `20261224140000`, cada una con su `rollback.sql`).
- **Rollos** (`produccion.contenedor.tipo = 'ROLLO'`, QR `RL<n>`, nombre «Rollo 12»): un rollo lleva varias OP, igual que un tote pero **sin rack**. Banderas
  `estacion.usa_rollo` (Diseño con su subestación Montaje, Impresión y Transferencia); se vacía solo al entrar a una estación sin rollos (`bajaDelContenedor`).
  ⚠️ No es el rollo de papel de Costeo (otra tabla, otros códigos). Alta por rango y etiquetas en Configuración de planta → pestaña «Rollos».
- **Alias de ruta** (`ruta.alias`, permiso `produccion.ruta.alias`: ADMIN y `MES_CONFIGURACION`): el nombre oficial y el número no cambian; en pantalla,
  hoja de ruta, seguimiento y plantilla de Órdenes se ve `alias ?? nombre` (`nombreDeRuta`). `resolverRuta` acepta también el alias. Pestaña «Rutas».
- **Prendas por estación** (`GET produccion/mes/prendas-por-estacion` + Excel, opción «Todas las estaciones» del Resumen de prendas): por estación, OP · Item ·
  **código de producto** · estilo · deporte · tallas. La suma entre estaciones repite lo que está en dos lugares (la pantalla lo dice). Regla pura en
  `common/mes-prendas-estaciones.ts`.
- **Escaneo por estación**: interruptor `configuracion.escaneo_por_estacion` (**apagado de fábrica**: todos escanean como siempre) y tabla
  `produccion.usuario_estacion`. Prendido, solo se escanea en las estaciones asignadas (asignar una madre incluye sus subestaciones); el permiso
  `produccion.estacion.todas` (ADMIN, SUPERVISOR_PRODUCCION) deja escanear en todas. Se lee de la base en cada lectura, así que aplica sin volver a entrar.
  Regla en `common/mes-acceso.ts`, aplicada por `MesAccesoService.exigir` en registrar, leer (QR de estación), cambiar línea, unir y ajustar. Pestaña «Acceso».
- **Corte y Diseño en paralelo al importar**: cada ítem nuevo con cantidad nace con un bulto `EN_PROCESO` en **Diseño** (pista `PRINCIPAL`) y otro en **Corte**
  (pista `CORTE`, `estacion.paralela`) si su ruta pasa por Corte o todavía no tiene ruta; las rutas Láser (2 y 6) entran solo a Diseño. Una lectura
  `AUTOMATICO` por estación, en la misma transacción del import (`produccion-mes/mes-ingreso-automatico.ts`). **No es retroactivo**: las OP ya cargadas no se tocan.
  - Cada pista suma por separado la cantidad del ítem (`verificarCantidades`, `reconciliar`, `vistaBultos` son por pista). La pista principal recorre la ruta
    **sin** las estaciones paralelas (ya no avisa «se salta Corte»); la de Corte solo conoce su estación. Reglas puras con spec en `common/mes-pistas.ts`.
  - **Decisión de diseño (simplifica el plan inicial)**: la tela **no se une** a la principal. Al dar salida en Corte su pista termina ahí (`TERMINADO`), no va
    «en tránsito» y no entra en Estaciones ni en Dashboard. Si la principal entra a una estación posterior a Corte con la tela sin terminar, hay **aviso** (no bloqueo).
  - Cambiar la cantidad o la ruta de un ítem con bultos **intactos** (solo el ingreso automático los tocó) los ajusta solo; con lecturas reales vale lo de siempre
    (`reconciliar` al escanear, «Ajustar» de supervisión). Cambiar a una ruta Láser retira la pista de Corte intacta. Un ítem u OP con solo ingreso automático **sí se
    puede eliminar** (se borra su seguimiento automático); con una lectura real (aunque anulada), no.
  - Escanear manda `idBulto`: el bulto de Corte y el de Diseño ya existen, así que «Ingreso» en una estación donde ya están da «Ya está en…» y lo que toca es la
    salida. Dashboard: «dónde está» y exportación miran solo la pista principal; «Planta» cuenta las lecturas automáticas como ingreso a Diseño y Corte.
  - Seguimiento y Escanear marcan los bultos de la tela con «Tela».
- **Verificado en local** (usuarios y datos de prueba borrados por id): 225 pruebas unitarias; por API rollos, alias, prendas por estación (cuadrado contra SQL), acceso
  por estación y las dos pistas (import con ruta 1, Láser y sin ruta; salida parcial de Corte; aviso; anular; subir y bajar cantidad; cambio de ruta; borrar; tote con
  bulto de Corte); navegador a 1500 y 390 px sin desborde y con consola limpia.
- **Orden del reporte «todas las estaciones» (2026-12-29, desplegado el mismo día en `8b7e2ee`)**: dentro de cada estación va estilo → deporte → producto → OP · Item (lo sin estilo o sin
  deporte al final de su grupo), en la regla común `mes-prendas-estaciones.ts` (con spec), así que pantalla, impresión y Excel coinciden. En pantalla e impresión el estilo y el
  deporte se escriben una vez por grupo, con una línea más marcada donde cambian, y las columnas pasan a Estilo · deporte | Producto | OP · Item. En el Excel, Estilo y Deporte van
  antes del código de producto.
- **Reporte «todas las estaciones» colapsable (2026-12-29, SOLO LOCAL, sin commitear)**: en pantalla cada estación, cada estilo y cada deporte se abre y se cierra con un clic, con sus
  totales (ítems · prendas · yd) en el encabezado, más tres atajos: «Todo abierto», «Por estilo» y «Solo estaciones». Una estación con más de 25 ítems abre hasta los deportes y deja los
  ítems cerrados; una chica se ve completa. Solo es de pantalla: el impreso y el Excel siguen mostrando todo. Código en `components/resumen-prendas.tsx` (`PrendasTodas`).
- ✅ **Desplegado el 2026-12-28 22:38 (`b02a496`)**, de noche y sin actividad (0 acciones en los 30 min previos). ⚠️ **Producción ya NO tenía 0 lecturas del MES**: tenía
  1,762 lecturas y 2,759 bultos (la planta ya escanea), así que las migraciones se **ensayaron antes sobre una copia fresca de producción** (aplican sin tocar datos, todos los
  bultos quedan en la pista PRINCIPAL) y la API se probó contra esa copia (endpoints de Estaciones, Dashboard, Seguimiento y una salida parcial real con su anulación).
  Respaldo `~/backups/mes-paralelo-antes-20261228-223419.sql` (core, costeo, produccion, recetas). **La API no respondió ~1.3 s** y la web 0 (web compilada en `dist.nuevo` y
  cambiada con `mv`; la anterior quedó en `apps/web/dist.anterior-mes-paralelo`). Seed aparte: `produccion.ruta.alias` (ADMIN, MES_CONFIGURACION) y `produccion.estacion.todas`
  (ADMIN, SUPERVISOR_PRODUCCION); quien los reciba vuelve a entrar. El interruptor de acceso por estación sigue **apagado**; prenderlo y asignar estaciones a cada operario es
  decisión de personas, desde Configuración de planta. Las OP ya cargadas no tienen el ingreso automático a Corte/Diseño (no es retroactivo): solo las que se importen desde ahora.

## Receta por talla: papel textprint en lote y «Sección del reporte» (2026-12-28; el renombre se desplegó el 2026-12-29 en `8b7e2ee`, el script no se ha aplicado en ninguna base)
- **«Sección de reparto» se llama «Sección del reporte» en pantalla**, plantillas, Excel y bitácora (decisión del usuario). Los nombres internos (`secciones_reparto`,
  `seccionReparto`, `idSeccionReparto`) no cambian; la plantilla de secciones se lee por posición, así que los archivos armados siguen cargando.
- **Papel textprint en las recetas** (`apps/api/scripts/agregar-papel-textprint.mjs`, solo revisión sin `--aplicar`; `--informe archivo.xlsx` guarda el detalle). Idea del usuario:
  poner textprint (173014) en todas las recetas que no tienen papel de rollo y corregir a mano las que no lo usan, antes de prender el interruptor de receta por talla.
  Medido en la copia local: 329 recetas con líneas; 30 ya tienen textprint; **162 se les agregaría** (consumo = Consumo Estándar vigente de la talla base, área Diseño, un solo
  valor); **137 quedan a mano** (81 sin estándar en la talla base, 28 que en producción usaron también Digital Protect, 22 sin talla base, 6 sin producto). Sube el costo de esas
  recetas entre Q0.51 y Q11.68 por prenda (mediana Q5.28). Las 140 sin producción entran como textprint por defecto. **No se ha aplicado en ninguna base**; en producción pide
  respaldo y aprobación. Liberar las tallas sigue siendo producto por producto.

## Costeo Real — módulo nuevo en construcción (Fase 3 adelantada)
Especificación completa en `PROMPT_CLAUDE_CODE.md` (830+ líneas, no se repite aquí), con hallazgos
forenses del sistema legacy en `ANEXO_A_Hallazgos.md` y catálogos semilla en `ANEXO_B_Catalogos.md`
(ruta externa: `C:\Users\PETER\Documents\Jmox\Claude\Formas de recolección de info Costos\`). El
prompt exige trabajar por fases y **detenerse a esperar validación del usuario al terminar cada
una** — no avanzar por iniciativa propia.

- **F0 (validación de supuestos)** — ✅ completada. `docs/00-VALIDACION-SUPUESTOS.md` (respuestas
  S1-S7 contra datos reales, más hallazgos propios no cubiertos por ANEXO_A),
  `docs/01-COBERTURA-PRODUCTOS.md` (solo 4/475 productos legacy existen hoy en `recetas` — bloqueante
  de secuencia, no de diseño) y `docs/02-MODELO-ER-PROPUESTO.md` (decisiones D1-D4). Decisiones ya
  confirmadas por el usuario: reusar `recetas.insumos` y `recetas.tallas` (no crear catálogos
  paralelos en `costeo`), no dar de alta productos masivamente (conforme se vaya necesitando), MOD/GF/FIJOS
  se capturan externamente por ahora (sin fórmula), no existe maestro de empleados todavía
  (`costeo.Empleado` es provisional, para reemplazar cuando exista RRHH en Fase 4).
- **F1 (schema + migraciones + seeds + RBAC)** — ✅ completada en local, pendiente de validación del
  usuario antes de F2. Detalle:
  - `apps/api/prisma/schema/costeo.prisma` — 22 modelos nuevos. Deliberadamente NO modela columnas
    `GENERATED ALWAYS AS ... STORED`, tipos `daterange`/`tstzrange`, ni `EXCLUDE USING gist` (Prisma
    no los expresa) — cada omisión lleva un comentario `// + SQL:`.
  - `apps/api/prisma/migrations/20260810224449_init_costeo/migration.sql` — base generada con
    `prisma migrate diff --from-config-datasource --to-schema ./prisma/schema --script` (nunca
    `migrate dev`, mismo criterio que con `recetas`) + bloque manual grande al final con: FKs de
    auditoría hacia `core.usuarios` (las columnas `creado_por`/`anulado_por` son `Int` planos sin
    `@relation` en Prisma a propósito, para no ensuciar `core.Usuario` con ~12 arrays inversos),
    columnas generadas (`orden_produccion.codigo`, `orden_facturacion.codigo`,
    `reposicion.codigo_repo`, `consumo_estandar.yardas`, `of_insumo.costo_total`), versionado SCD2
    con `EXCLUDE USING gist` sobre columnas `vigencia` generadas (`consumo_estandar`, `insumo_costo`,
    `montaje_rollo` — requiere `CREATE EXTENSION btree_gist`), CHECK constraints de enums sobre
    VARCHAR y reglas de negocio (`consumo_papel.origen` + regla PRODUCCION/REPOSICION), índice único
    parcial de idempotencia en `consumo_papel`, función `costeo.fn_rollo_en()` y vista
    `costeo.v_rollo_codigo`. Aplicada a local con `prisma migrate deploy` y verificada con pruebas
    SQL deliberadas (intentos de violar cada EXCLUDE/CHECK/índice — todos rechazados correctamente;
    ver transcripción de la sesión si hace falta repetir las pruebas).
  - `apps/api/prisma/seed.ts` extendido (mismo script existente, no uno nuevo): 9 departamentos, 40
    defectos (con categoría/imputable_a — ANEXO_B los marca como sugerencia; el usuario confirmó
    sembrarla igual y dejarla editable después, no es un hecho confirmado del sistema legacy), 6
    tipos de papel (3 activos + 3 históricos no ambiguos, inactivos), 12 impresoras (10 activas +
    MK3/MK4 retiradas, inactivas), 6 calandras, 5 tipos de servicio, y backfill de `grupo`
    (YOUTH/ADULT) sobre las 13 tallas ya existentes en `recetas.tallas`. 22 permisos `costeo.*`
    (`PROMPT_CLAUDE_CODE.md §7`) creados y otorgados por completo a ADMIN, más los 6 roles
    granulares que sugiere el prompt — `OPERADOR_IMPRESION` (7 permisos: rollo ver/montar/desmontar +
    consumo ver/capturar + estándar ver + dashboard), `OPERADOR_TRANSFERENCIA` (7: rollo ver + consumo
    ver/capturar + reposición ver/crear + estándar ver + dashboard), `ANALISTA_COSTOS` (11: OF
    ver/crear/editar + insumo ver/editar_costo + estándar ver/administrar + consumo ver + reposición
    ver + dashboard ver/financiero), `SUPERVISOR_PRODUCCION` (15: control operativo completo del piso
    incluida anulación, sin costos de insumos ni cierre de OF), `GERENCIA_COSTEO` (15: visibilidad
    total + cierre/reapertura de OF + anulación, sin captura de piso) y `ADMIN_IT_COSTEO` (22, todos —
    acceso técnico completo a costeo sin los permisos `plataforma.*`). El mapeo permiso↔rol es diseño
    propio basado en el flujo real del proceso (impresión → transferencia → costeo → supervisión →
    gerencia), confirmado por el usuario para crear los roles ya con esa distribución — ajustable
    después vía `/usuarios` sin tocar el schema. Seed verificado idempotente (varias corridas, mismo
    conteo de filas y de `rol_permisos`).
  - **Deliberadamente fuera de alcance de F1** (documentado para decisión futura, no un olvido):
    impresoras `MS 7`/`MS 8`/`MK'S` (ANEXO_B no confirma si son equipos reales), tipos de papel
    `PAPEL DIGITAL PROTECT 100 GSM 64"` y `TEXTPRINT 1000` (posibles duplicados de los ya activos),
    las ~145 tallas de ANEXO_B que no están en uso hoy, y cualquier alta en `recetas.insumos` (D1
    dejó pendiente confirmar antes de tocar ese schema con altas masivas).
  - **No se ha escrito código de aplicación (controllers/services/frontend) ni se ha tocado el
    servidor de producción** — el prompt lo prohíbe explícitamente hasta validar cada fase con el
    usuario. F2 (Gestión de Rollos) es la siguiente fase, no iniciada.
- **F2 (Gestión de Rollos)** — ✅ completada en local, pendiente de validación del usuario antes de F3.
  Antes de empezar, se encontraron y corrigieron dos bugs reales de F1 en `costeo.fn_rollo_en()`
  (migraciones `20260810235300_fix_fn_rollo_en` y `20260810235800_fix_fn_rollo_en_precision`, nunca
  se edita una migración ya aplicada): (1) devolvía `id_rollo_papel` en vez de `id_montaje_rollo`
  como pide `PROMPT_CLAUDE_CODE.md §5.4` — importa porque `consumo_papel.id_montaje_rollo` y
  `reposicion.id_montaje_rollo` son FKs hacia `montaje_rollo`, no hacia `rollo_papel`; (2) comparaba
  el `p_momento` recibido (precisión de microsegundos) contra `vigencia` (generada desde columnas
  `timestamptz(3)`, redondeadas a milisegundos al guardar) sin igualar la precisión — una consulta
  por "ahora mismo" podía fallar en no encontrar un montaje que arrancó en el mismo milisegundo.
  Verificado con pruebas SQL deliberadas (instante exacto encuentra el montaje, instante pasado no).
  - Backend: `apps/api/src/modules/costeo-rollos/` (`costeo-rollos.module.ts`, `.controller.ts`,
    `.service.ts`, `dto/`), registrado en `app.module.ts`. Rutas bajo `/erp/api/costeo/rollos/...`
    con permisos por método (`costeo.rollo.ver/ingresar/montar/desmontar`). Cubre los 4 flujos de
    `§6.0`: **ingreso** (`POST /ingreso`, factura + N rollos en una transacción), **montaje**
    (`POST /:id/montar`, cierra automáticamente el montaje anterior de esa impresora si lo había —
    sin eso el `EXCLUDE USING gist` rechazaría el insert — dejando `yardas_finales` en NULL y el
    rollo anterior en `EN_BODEGA`, no `AGOTADO`: no hay evidencia de que se haya terminado, solo de
    que se cambió sin pasar por el flujo formal), **desmontaje** (`PATCH /montajes/:id/desmontar`,
    calcula en vivo `yardasUsadasFisicas` y `merma` = usadas físicas − consumo registrado; el estado
    final del rollo — `EN_BODEGA`/`AGOTADO`/`DESCARTADO` — lo elige explícitamente quien desmonta,
    no se infiere de un umbral de yardas porque no hay una regla de negocio confirmada para eso) y
    **panel de estado** (`GET /panel`, una fila por impresora activa con el montaje vigente si lo
    hay; expone `porcentajeRestante` pero NO decide el umbral de "alerta de poco papel" — eso es
    estilo visual del frontend, no una regla de negocio en el backend, mismo criterio que la
    clasificación de defectos de F1). Probado end-to-end con curl contra un usuario de prueba
    desechable con rol ADMIN (creado y borrado en la misma sesión, sin tocar la cuenta admin real
    ni sus credenciales) — ingreso, montaje, auto-cierre del montaje previo, rechazo de doble
    montaje (409), desmontaje con cálculo de merma, rechazo de doble desmontaje (409) y validación
    de DTO (400) verificados uno por uno.
  - Frontend: `apps/web/src/features/costeo-rollos/` (`rollos-page.tsx` con 3 tabs — Panel, Montaje,
    Ingreso — más `components/tab-panel.tsx`, `tab-montaje.tsx`, `tab-ingreso.tsx`,
    `modal-desmontaje.tsx`). Ruta `/costeo/rollos`, ítem nuevo en el sidebar condicionado a
    `costeo.rollo.ver` (mismo patrón que `/usuarios`, no se tocó `app/modulos.ts` — Costeo Real es
    un adelanto de Fase 3, no uno de los 8 módulos del roadmap). El tab Montaje es la "pantalla
    táctil grande" que pide `§6.0`: impresora → rollo → confirmar, con tarjetas grandes en vez de
    formularios, pensada para uso en planta.
  - **Verificación de UI**: typecheck y lint limpios en ambos paquetes (`api` y `web`), servidor
    dev de la API confirma las 9 rutas nuevas mapeadas correctamente sin colisión con `:id`. **No
    se pudo hacer verificación visual/interactiva en navegador** (Playwright u otra herramienta de
    automatización de navegador no estaba disponible en esta sesión) — code review posterior o una
    pasada manual del usuario en `/costeo/rollos` sigue pendiente antes de dar F2 por completamente
    cerrada.
  - **Aún no tocado**: F3 (Reposiciones) — es la siguiente fase, no iniciada. Servidor de producción
    sin cambios.
- **F3 (Reposiciones)** — ✅ completada en local, pendiente de validación del usuario antes de F4.
  Alcance ampliado a mitad de fase: encontré (código real del GAS de Forma 1 + `DataDisev3.xlsx`,
  ambos en la carpeta de análisis del usuario, no solo el resumen de ANEXO_A) que `costeo.
  orden_produccion` no tenía ningún flujo de alta — ninguna fase F2-F8 lo cubre, las OP se dan por
  existentes en todas las fuentes legacy. El usuario confirmó: un módulo de Producción completo
  vendrá después (Montaje → Diseño → Transferencia → Corte → Calidad → Confección → Bordados →
  Empaque → Exportación); por ahora, las OP se cargan por import de plantilla (mismo patrón
  preview→aplicar de `recetas`), reusando `ImportPreviewDialog`.
  - **Correcciones de catálogo** (`Mantenimiento` real de `DataDisev3.xlsx`, no solo ANEXO_B): `MK'S`
    no era una impresora retirada — son 4 equipos activos (Mimaki 3-6, `MK3`-`MK6`) que usan papel
    Chino Alemán; `CHINO_ALEMAN_120` pasa de inactivo a activo. Corregido en el seed, sin migración
    (son solo datos).
  - **Dos bugs reales corregidos antes de seguir** (ninguno bloqueaba la app, pero habrían dado
    datos incorrectos silenciosamente):
    1. `costeo-rollos.service.ts`: la agregación de consumo por rollo no filtraba `anulado_en` —
       una reposición anulada seguía restando papel del rollo en el panel. Encontrado al construir
       la anulación de reposiciones; un solo `where` adicional, sin migración.
    2. `OrdenProduccion.codigo`, `OrdenFacturacion.codigo` y `Reposicion.codigoRepo` (columnas
       `GENERATED ALWAYS ... STORED`) nunca se agregaron al schema Prisma en F1 — la nota `// + SQL:`
       decía correctamente que Prisma no puede *expresar* columnas generadas, pero interpretar eso
       como "no declarar el campo" fue el error: sin declararlo, Prisma tampoco lo *lee*, así que
       `orden.codigo` y `reposicion.codigoRepo` volvían `undefined` en cualquier respuesta de la API
       — un bug real que habría roto el frontend de Reposiciones en producción. Corregido
       declarando los 3 campos con `@default(dbgenerated())` (el patrón estándar de Prisma para
       columnas con default/generado del lado de la base: se incluyen en el `SELECT`, nunca se
       escriben en `create`/`update`). Sin migración — son columnas que ya existían en la base
       desde F1, solo le faltaban a Prisma saber que existen.
  - Backend: `apps/api/src/modules/costeo-ordenes/` (import de OP+ítems con plantilla normalizada
    de 29 columnas — 16 de metadata + las 13 tallas actuales de `recetas.tallas`, deliberadamente
    *no* las ~216 columnas crudas de `DataDisev3`; ver corrección #1 de `PROMPT_CLAUDE_CODE.md
    §6.2` sobre no perder los 8 campos de negocio que el `copiarDatos()` legacy descartaba —
    agregué `imagen` y `prioridad` a `LineaProduccion`, que no estaban ni en el diseño original de
    F1, vía migración `20260812001601_linea_produccion_campos_reposicion_unique`) y
    `apps/api/src/modules/costeo-reposiciones/` (crear/listar/anular). Un producto que no exista en
    `recetas.productos` queda pendiente en el preview del import, nunca se crea automáticamente
    (confirmado con el usuario). La carga histórica real de las ~420 OP / 1,129 ítems de
    `DataDisev3` queda para F8 (script de migración histórica) — este módulo es la herramienta que
    Diseño usará hacia adelante, no el backfill en sí.
  - **Reposiciones** resuelve el rollo exactamente como describe §6.1: el operario solo elige la
    impresora (si la reposición implica repapelado) y la fecha/hora; el servidor resuelve
    `id_montaje_rollo` vía `fn_rollo_en()` y de ahí deriva el tipo de papel — nunca se acepta del
    cliente. Si la impresora no tiene rollo montado en ese instante, se rechaza (409) en vez de
    guardar un dato indeterminado. El número de reposición se calcula siempre en el servidor
    (`MAX(numero_repo)+1` dentro de la misma transacción, protegido por el `UNIQUE
    (id_orden_produccion, numero_repo)` agregado en la misma migración de arriba) — nunca se acepta
    del cliente, elimina cualquier posibilidad de colisión o de que un operario lo edite. Al anular
    una reposición, el `consumo_papel` asociado también se anula (mismo patrón `anulado_en`) — así
    el panel de Gestión de Rollos vuelve a reflejar el papel disponible correctamente.
  - Permisos nuevos **fuera de los 22 originales de `PROMPT_CLAUDE_CODE.md §7`**: `costeo.orden.ver`
    y `costeo.orden.importar` — el prompt nunca anticipó un alta de OP como sub-módulo propio.
    Otorgados a `ANALISTA_COSTOS`/`SUPERVISOR_PRODUCCION` (importar) y también a
    `OPERADOR_IMPRESION`/`OPERADOR_TRANSFERENCIA`/`GERENCIA_COSTEO` (solo ver, para tener contexto
    de OP al capturar reposiciones).
  - Frontend: `apps/web/src/features/costeo-ordenes/` (`ordenes-page.tsx`: búsqueda de OP por
    código + diálogo de import) y `apps/web/src/features/costeo-reposiciones/`
    (`reposiciones-page.tsx`: pantalla única mobile-first — buscar OP → autocompleta cliente/línea
    de producto → formulario en el orden de captura de §6.1 → confirmación con opción "Registrar y
    capturar otra" que conserva el contexto de la OP, tal como pide la UX del prompt).
  - **Verificado end-to-end con curl** (no con Playwright — seguía sin estar disponible en esta
    sesión): import completo (fila válida, producto faltante marcado pendiente, re-import detecta
    duplicados), reposición sin impresora (solo tela), reposición con impresora sin rollo montado
    (rechazo 409), reposición con impresora resuelta correctamente (`id_montaje_rollo`/tipo de
    papel derivados, panel de rollos refleja el consumo), anulación (reversa el consumo del panel,
    doble anulación rechazada 409), numeración secuencial correcta con múltiples reposiciones por
    OP. Datos de prueba limpiados de la base local en cada paso.
  - **Aún no tocado**: F4 (Consumo de Papel) — es la siguiente fase, no iniciada. Servidor de
    producción sin cambios.
  - **4 observaciones del usuario tras revisar F3, todas resueltas antes de pasar a F4**:
    1. **Atajo de código**: en Reposiciones y Órdenes, el buscador de OP ahora acepta solo el
       correlativo (`159`) y autocompleta año activo + prefijo + ceros a la izquierda
       (`26OP000159`) — sigue aceptando el código completo si se prefiere, incluso de otro año.
       Función compartida `apps/web/src/lib/codigos-costeo.ts`, ya preparada para `OF` cuando
       llegue F5 (`normalizarCodigoCosteo(texto, 'OP' | 'OF')`).
    2. **Confirmado**: la resolución del NRollo ya es 100% automática desde F3 (vía
       `fn_rollo_en()`, corregida antes de F2) — no hay ni debe haber ningún campo para teclearlo
       a mano, coincide con la corrección #1 de `§6.1`.
    3. **Panel de impresoras en Reposiciones**: agregado como columna lateral
       (`components/panel-impresoras.tsx`, reusa el mismo `costeoRollosApi.panel()` de F2) — cada
       impresora muestra si tiene rollo montado (mismo rojo/verde ya usado en Gestión de Rollos) y
       clickearla llena el campo Impresora del formulario, sin reemplazar el `<Select>` existente.
    4. **Corrección de ingresos mal capturados en Gestión de Rollos**: nueva pestaña "Corregir
       ingreso" — permite editar número de factura, fecha, y tipo de papel/yardas/costo por rollo,
       pero **solo mientras ningún rollo de esa factura se haya montado nunca** (ni ahora ni en el
       pasado — se verifica contra el historial completo de `montaje_rollo`, no solo el estado
       actual). En cuanto cualquier rollo de la factura se montó una vez, la factura queda
       congelada — el endpoint rechaza con 409 y el mensaje explica por qué. El caso raro de
       necesitar corregir un dato ya congelado se resuelve por edición directa en la base de datos
       (decisión explícita del usuario, no una laguna — no hay pantalla para eso a propósito).
    Todo verificado end-to-end con curl (atajo de código con año/prefijo/ceros, factura editable
    antes de montar, `editable:false` + rechazo 409 después de montar un rollo, validación de
    tipo de papel inexistente). Se dejó una OP de ejemplo en la base local (`26OP000001`, cliente
    BSN SPORTS) para que el usuario pueda seguir probando Reposiciones sin tener que cargar datos
    primero.
  - **3 pedidos más tras seguir revisando F3**:
    1. **Campo `comentario`** (texto libre, sin límite) agregado a `costeo.Reposicion` — migración
       `20260812191044_reposicion_comentario`. Corresponde al campo "OBSERVACIONES" de la
       Requisición de Bodega física que ya usan (el usuario mandó una foto de referencia real).
       Se agregó también `apps/web/src/components/ui/textarea.tsx` (no existía ningún componente
       de texto multilínea en el kit shadcn de este proyecto todavía).
    2. **Reposiciones imprimibles** — `apps/web/src/features/costeo-reposiciones/imprimir.ts`,
       mismo patrón de iframe oculto que `features/recetas/imprimir.ts` (nunca `window.open`).
       Réplica del layout real de la Requisición de Bodega: número (`codigoRepo`) arriba a la
       derecha, tabla con una fila **por cada material presente** (papel y tela pueden coexistir
       en una misma reposición — el diseño inicial solo imprimía uno de los dos, corregido antes
       de darlo por terminado), observaciones (defecto + responsable + el comentario nuevo),
       "Solicitado por" (usuario actual vía `useAuth()`) / "Autorizado por" (línea en blanco para
       firma física). Tamaño **media carta** (`@page { size: 5.5in 8.5in }`). De paso se corrigió
       un bug preexistente no relacionado: `features/recetas/imprimir.ts` ya apuntaba a
       `/logo.png`, que nunca existió en `apps/web/public/` (el logo no se mostraba en ningún
       PDF de cotización/resumen impreso hasta ahora) — se copió el logo real ahí, beneficia
       también a esos dos documentos existentes.
    3. **Aclaración pedida sobre selección de impresora**: no hay dos mecanismos con prioridad
       entre sí (uno "detectado" y otro "manual que lo reemplaza") — el campo Impresora del
       formulario es uno solo; el `<Select>` y las tarjetas del panel lateral son dos controles
       distintos que escriben ese mismo campo. Además, ningún NRollo se calcula ni se guarda al
       elegir la impresora — esa resolución ocurre enteramente en el servidor, recién al hacer
       clic en "Registrar", usando la fecha/hora que esté en el formulario en ese momento (por
       eso una fecha pasada puede resolver un rollo distinto al que el panel muestra "ahora").
    4. **Orden fijo de impresoras + grupos colapsables**: el catálogo se mostraba alfabético
       (`orderBy: codigo`); el usuario pidió el orden real de planta (MS 1-6, MP 7-8, RG NEXT/ONE,
       Mimaki 3-6) partido en dos secciones colapsables — "Impresoras MS DT" (MS 1-6 + MP 7-8) e
       "Impresoras DP" (RG NEXT, RG ONE, MK3-6). Agregadas columnas `orden`/`grupo` a
       `costeo.Impresora` (migración `20260812210311_impresora_orden_grupo`), sembradas desde el
       índice/agrupación ya correctos del arreglo `IMPRESORAS_COSTEO` en `seed.ts`. `orderBy` de
       `listarImpresoras()`/`panel()` en `costeo-rollos.service.ts` cambiado de `codigo` a `orden`.
       Componente nuevo `apps/web/src/components/shared/grupo-colapsable.tsx` (`useState` local,
       sin Radix — no había necesidad de animación ni control externo) aplicado al grid de
       `tab-panel.tsx` (Gestión de Rollos) y a la barra lateral `panel-impresoras.tsx`
       (Reposiciones); **no** se tocó el selector de impresora de `tab-montaje.tsx` (pantalla
       táctil de F2, patrón de interacción distinto) — solo hereda el nuevo orden del backend, sin
       agrupar. Verificado con curl que ambos endpoints devuelven el orden/grupo correctos.
    5. **Bug real: el import de OP nunca escribía `idLineaProducto`** — el usuario notó que
       Reposiciones/Órdenes siempre mostraban "Línea de producto: —" y preguntó por qué, mostrando
       una captura del sistema legacy donde el campo `CLIENTE` en realidad mezcla cliente + línea
       (`BSN Basketball`, `BSN Jersey`...) — hallazgo ya documentado en
       `ANEXO_A_Hallazgos.md §2.3` y la razón por la que F1 modeló `costeo.LineaProducto` como
       catálogo separado (`{idCliente, nombre}`) desde el principio. El modelo estaba bien, pero
       `costeo-ordenes.service.ts` nunca resolvía ni escribía ese campo al importar — un vacío real
       de F3, no una decisión de diseño ni un malentendido del usuario. Corregido: nueva columna
       "Línea de producto (nombre, opcional)" en la plantilla de import (posición 3, junto a
       Cliente), resuelta contra `costeo.LineaProducto` por `(idCliente, nombre)`. Si el nombre no
       existe para ese cliente, la fila queda **pendiente** en el preview — mismo patrón que
       Producto faltante, confirmado con el usuario — y no se crea la OP hasta darla de alta.
       Verificado con curl: línea inexistente → error de pendiente; línea creada directo en BD →
       preview la resuelve y el import la escribe correctamente en `orden_produccion`.
       El usuario confirmó construir ya una pantalla mínima de alta (en vez de dejarlo por edición
       directa en base de datos, dado que F8 va a generar líneas nuevas seguido): `GET/POST
       /costeo/ordenes/lineas-producto` y `GET /costeo/ordenes/clientes` en
       `costeo-ordenes.service.ts`/`.controller.ts` (gateados con `costeo.orden.importar`, el mismo
       permiso que ya requiere el import — sin permiso nuevo), con validación de cliente existente
       (404) y línea duplicada por `(idCliente, nombre)` (409). Frontend: botón "Líneas de
       producto" en `ordenes-page.tsx` abre `components/modal-lineas-producto.tsx` — formulario
       simple (Select cliente + input nombre) más una tabla de las ya creadas, sin flujo de
       aprobación (a diferencia de Producto, que si tiene alta real en `/catalogo` con receta y
       costos asociados). Verificado con curl (alta nueva, cliente inexistente → 404, línea
       duplicada → 409) — **no verificado visualmente en navegador**, Playwright/automatización de
       navegador no estaba disponible en esta sesión; falta una pasada manual del usuario o una
       sesión donde sí esté disponible antes de dar esto por completamente cerrado. De paso, se
       aprovechó la línea "Basketball" creada durante la prueba con curl para dejarla real en el
       catálogo y asignársela a la OP de ejemplo `26OP000001` — ahora Reposiciones/Órdenes muestran
       Cliente: BSN SPORTS / Línea: Basketball en vez de "—".
  - **Espejo hacia Google Sheets legacy (posterior al commit de F3, sin commitear todavía)**: el
    usuario recordó que el formulario legacy (`Forma 1`, `Código.gs`) escribe cada reposición en
    dos Google Sheets que siguen alimentando los Dashboards de Google Data Studio, y preguntó si
    el ERP nuevo hace lo mismo — no lo hacía. Confirmado con el código real del GAS legacy
    (`guardarRepo()`/`doPost()`) más los dos libros descargados como Excel para análisis
    (`DataREPOSMig.xlsx`, `ConsumosFinal DIGITEXSAMig.xlsx`, en la carpeta de análisis del
    usuario) — esto además ya estaba anticipado en las notas originales del usuario
    ("Forma 1 Formulario Web.txt"): *"La solución deberá ingresar los datos, tanto a la base de
    datos de PostgreSQL actual del ERP, como a las hojas de cálculo actuales."*
    - **Los dos libros**: `Registro` (ID `1Be8_xaVbMtQzQa518m8R5M7tWiwDjMJ8sWYX3Jkg62Q`) — detalle
      de reposiciones, 15 columnas fijas (FECHA·ORDEN·No. REPO·DEPARTAMENTO·RESPONSABLE·DEFECTO·
      BODEGA SAC·YARDAS PAPEL·TIPO PAPEL·TELA·YARDAS TELA·CLIENTE·EQUIPO·CALANDRA·NRollo) — y
      `Datos` (ID `1P5Q9iVr4hA-50SH18pPrtKMKPO0Y5THJ-KJ4QtuCBYY`, hoja compartida con Forma 2/
      consumo de producción) — mismas 15 columnas del legacy pero sin tela nunca (una reposición
      solo llena las columnas de papel ahí, igual que el legacy).
    - **NRollo**: a pedido explícito del usuario, se manda el valor que el ERP ya resolvió
      (`fn_rollo_en()` → `numeroFactura-totalRollos-secuencia`, mismo formato que
      `costeo.v_rollo_codigo`), **no** la búsqueda heurística del legacy (`buscarNRollo()`, que en
      los datos reales se queda en `"Buscando..."` sin resolver con frecuencia).
    - **Nunca bloquea el guardado** (confirmado con el usuario): `GoogleSheetsService`
      (`apps/api/src/common/google-sheets/`) nunca lanza — cualquier error de red/cuota/permiso
      queda solo en el log. Se dispara en segundo plano (`void this.espejarEnGoogleSheets(...)`,
      sin `await`) al final de `crear()` en `costeo-reposiciones.service.ts`, después de que la
      reposición ya quedó confirmada en Postgres.
    - **Anulaciones**: a pedido explícito del usuario, **no** se reflejan en los Sheets — el
      legacy tampoco borra ni marca filas (`appendRow` únicamente), y una reposición anulada en
      el ERP simplemente deja su fila ya escrita tal cual, para limpiarse a mano si hiciera falta
      ("no creo que pase eso").
    - **Credenciales**: service account de Google Cloud (`temperp@erpgas-505420.iam.gserviceaccount.com`,
      compartida con Editor en ambos Sheets por el usuario) — el archivo JSON vive en
      `apps/api/credentials/` (nunca se commitea, agregado a `.gitignore` junto con `*.pem`), y
      `apps/api/.env`/`​.env.example` tienen `GOOGLE_SHEETS_CREDENTIALS_PATH`,
      `GOOGLE_SHEETS_ID_REGISTRO`, `GOOGLE_SHEETS_ID_CONSUMOS`.
    - **Bug real encontrado y corregido durante la verificación** (el espejo no escribía nada, sin
      ningún error visible): `apps/api/src/config/env.validation.ts` valida `.env` con un schema
      Zod — `ConfigModule` de NestJS usa `dotenv.parse()` (no `dotenv.config()`, nunca muta
      `process.env` directo) y solo re-inyecta a `process.env` lo que sobrevive a ese schema. Las
      tres variables nuevas de Sheets no estaban declaradas ahí, así que Zod las descartaba en
      silencio — `GoogleSheetsService` las leía como `undefined` y el primer `if` de
      `agregarFila()` retornaba sin loggear nada. Corregido agregando las tres al `envSchema` como
      opcionales, más un `logger.warn()` nuevo en ese `if` para que un descuido similar con
      cualquier variable futura quede visible en vez de fallar en silencio. Dejado un comentario
      explícito en `env.validation.ts` advirtiendo esto para la próxima variable de entorno nueva.
    - **Verificado de punta a punta contra los Sheets reales** (no un mock): tras el fix, una
      reposición de prueba (`26OP000001`/`R07`) apareció correctamente en ambos libros con el
      formato de fecha exacto del legacy (`dd/MM/yyyy HH:mm`, zona `America/Guatemala`) y las
      columnas correctas; la reposición de prueba se anuló después en Postgres (no en Sheets,
      conforme al punto de arriba — la fila de prueba sigue ahí, visible por su comentario/defecto
      obviamente de prueba, sin necesidad de limpieza urgente dado el volumen del libro real).
    - **Gotcha de infraestructura de esta sesión, no del código**: el servidor dev de la API quedó
      con dos procesos `nest start --watch` corriendo en paralelo (uno huérfano de un restart
      anterior) peleando por el puerto 4000, causando reinicios en cascada que interrumpían el
      envío en segundo plano a mitad de camino y hacían parecer que el código fallaba — ya
      resueltos mata en dos veces todos los procesos `nest`/`dist/src/main` y arrancando uno solo.
    - **Columna P "Comentario" agregada solo en `Registro`** (pedido posterior del usuario): el
      campo `comentario` de la reposición (ya existente en el ERP desde antes) ahora se manda
      también como 16ª columna en la fila que va a `Registro`/`DataREPOSMig` — el usuario ya había
      puesto el encabezado "Comentario" en la columna P de esa hoja (confirmado vacío en las
      59,000+ filas antes de usarla). **Deliberadamente no se manda a "Datos"/ConsumosFinal** — ese
      libro no tiene columna equivalente y el usuario pidió explícitamente que fuera solo en el
      primero. Verificado contra el libro real: la fila de `Registro` trae el comentario en la
      columna P, la fila correspondiente de `Datos` queda igual que antes (sin comentario).
  - **Toggle "En blanco" en Órdenes (adelanto puntual de F4, diseño en
    [[f4-consumo-papel-diseno]] sigue pausado)**: al analizar la recolección de datos de Forma 2
    (consumo de papel), el usuario confirmó dos decisiones sobre los dos factores que capturaba
    el GAS legacy en `copiarDatos()`: **enguiamiento** se queda exactamente como está
    (`cantidad × 0.084375`, constante, ya modelado desde F1 en
    `costeo.LineaProduccion.enguiamientoYd` vía el import) — no había nada que cambiar ahí, mi
    lectura inicial de que convenía "un solo valor real por línea" era incorrecta y el usuario la
    corrigió con un ejemplo real de la hoja "Datos" en vivo. **"En blanco"**
    (`costeo.LineaProduccion.consumoEnBlanco`/`factorEnBlanco`, ya existían desde F1 con default
    `false`/`0.6` pero el import nunca los tocaba) es distinto: el legacy solo lo captura en
    ciertas OP, a mano, según si el operador de Diseño considera que se gastó papel en blanco —
    no es un dato que se sepa de antemano al cargar la OP. Plan acordado con el usuario
    ("Procede por favor"): las líneas se siguen importando siempre con `consumoEnBlanco=false`
    (el import de `costeo-ordenes.service.ts` no cambia), y se agrega un endpoint nuevo
    `PATCH /costeo/ordenes/lineas/:id` (`EditarLineaProduccionDto`, gateado por el mismo
    `costeo.orden.importar` que ya exige el import — sin permiso nuevo) que solo permite
    prender/apagar `consumoEnBlanco` después de importada, editable libremente. Frontend: nueva
    columna "En blanco" en la tabla de líneas de `ordenes-page.tsx`, un `Checkbox` por línea con
    actualización optimista (revierte sola si el servidor rechaza el cambio, ej. por permiso).
    Verificado con curl usando un usuario de prueba desechable con rol ADMIN (creado y borrado en
    la misma sesión, igual que en F2/F3) sobre una OP/línea también desechables: toggle a
    `true`/`false` reflejado correctamente en `GET /costeo/ordenes/:codigo`, 404 sobre id
    inexistente, 400 con body inválido, 401 sin token, y 403 con un rol sin
    `costeo.orden.importar` (probado con BODEGUERO). Toda la data de prueba (usuario, OP, línea)
    borrada al terminar. **Sigue pendiente, sin resolver todavía**: de dónde sale la LINE en sí
    (¿Excel externo, como hoy, o ya viene de lo importado en F3?) — es la única de las 3 preguntas
    originales de F4 que sigue abierta; el diseño completo de F4 (captura real de consumo,
    `ConsumoEstandar`, espejo a Google Sheets estilo Forma 2) no ha arrancado.
  - **Bug real de F3 encontrado y corregido al retomar el diseño de F4**: `desarrollo` estaba
    modelado como campo único de `costeo.OrdenProduccion`, asumiendo un solo valor por OP. El
    usuario compartió una captura real de la hoja "DatosOrigen" (fuente de Forma 2) más dos
    impresiones reales de OP del sistema actual (`26OP010439`, `26OP022119`) que prueban lo
    contrario: una misma OP siempre trae varios `Desarrollo` distintos, uno por línea/registro —
    el import ya leía `desarrollo` por fila (`FilaPreviewLinea.desarrollo`, columna 9 de la
    plantilla) pero al aplicar solo lo escribía una vez, tomando el valor de la primera fila que
    creaba la OP; cualquier línea posterior con un Desarrollo distinto se perdía en silencio. De
    paso se confirmó con el usuario (tras una primera hipótesis mía equivocada en sentido
    contrario) que **1 Orden de Compra = exactamente 1 Orden de Producción** ("por cada OC se
    realiza una OP"), así que `OrdenProduccion.ordenCompra` como campo único **no** tenía el mismo
    problema — no hizo falta ninguna tabla `costeo.OrdenCompra` nueva, solo mover `desarrollo`.
    Corregido: migración `20260818180000_desarrollo_a_linea_produccion` (quita `desarrollo` de
    `OrdenProduccion`, lo agrega a `LineaProduccion`), `aplicarImportarLineas()` ahora escribe
    `desarrollo` por línea en vez de por OP, `ordenes-page.tsx` movió la columna "Desarrollo" de
    la ficha de la OP (donde mostraba un solo valor engañoso) a una columna de la tabla de líneas.
    Verificado con curl: import de una OP de prueba con 2 líneas y `Desarrollo` distinto en cada
    una (`DES-AAA`/`DES-BBB`), confirmando que `GET /costeo/ordenes/:codigo` devuelve cada línea
    con su propio valor en vez de colapsarlos. Datos de prueba borrados al terminar. No afecta
    Reposiciones ni Rollos (ninguno de los dos usa `desarrollo`/`ordenCompra`).
  - **Módulo `costeo-estandar` — primer tramo real de F4 (Consumo de Papel)**: gestión completa de
    `costeo.ConsumoEstandar` (producto+talla → pulgadas/yardas de papel, versionado SCD2 desde F1).
    El usuario pidió explícitamente import masivo **y** alta uno-por-uno con validación anti-
    duplicado, preguntando si el `CONCAT(código,talla)` del legacy tenía una forma mejor de
    hacerse — respuesta: sí, ya estaba resuelto desde F1 sin saberlo: el schema usa FK reales
    (`idProducto`+`idTalla`) más un `EXCLUDE USING gist (id_producto, id_talla, vigencia)` a nivel
    de Postgres que hace imposible insertar dos consumos que se solapen en fechas para el mismo
    producto+talla — no fue necesario diseñar nada nuevo, solo construir encima. Backend:
    `apps/api/src/modules/costeo-estandar/` (`listar`, `crear` con pre-chequeo de solape para dar
    un 409 legible en vez de la excepción cruda de Postgres — mismo criterio que
    `costeo-rollos.service.ts:montar()` con el EXCLUDE de `montaje_rollo` —, `previewImportar`/
    `aplicarImportar` con patrón preview→aplicar estándar, `plantillaImportar`). Decisión del
    usuario sobre fechas: como la hoja "Consumos" legacy no trae fecha de vigencia, "Vigente desde"
    es opcional y en blanco toma la fecha de hoy (nunca se inventa una fecha pasada); "Vigente
    hasta" opcional, en blanco = sin fecha de corte. Producto/Talla inexistentes quedan pendientes
    en el preview, mismo patrón que Órdenes — nunca se crean automáticamente. Rutas gateadas
    `costeo.estandar.ver` (listar, plantilla) / `costeo.estandar.administrar` (crear, import) — los
    22 permisos ya existían desde F1, sin permiso nuevo. `ANALISTA_COSTOS`/`GERENCIA_COSTEO`
    ganaron `recetas.catalogo.ver` (necesario solo para el selector de Producto/Talla del
    formulario de alta, que llama `/recetas/productos`/`/recetas/tallas` — mismo criterio ya usado
    con Operador Reposiciones y su selector de tela, no otorga acceso al módulo Recetas en sí).
    Frontend: `apps/web/src/features/costeo-estandar/` (`estandar-page.tsx` con tabla + búsqueda
    por código de producto, botones "+ Nuevo consumo"/"Importar plantilla" ocultos sin
    `costeo.estandar.administrar`; `components/modal-consumo-estandar.tsx` con
    `AutocompleteBuscador` para Producto — mismo componente ya usado en Cotización, no uno nuevo).
    Ruta `/costeo/estandar` en `App.tsx` (`RutaConPermiso`) e ítem nuevo en `sidebar.tsx`.
    **Bug real encontrado de paso** (mismo patrón que `OrdenProduccion.codigo`/`Reposicion.codigoRepo`
    en F3): la columna generada `yardas` (`pulgadas_papel / 36.0 STORED`) nunca se había declarado
    en el schema Prisma de `ConsumoEstandar` — sin declararla, Prisma tampoco la lee, así que
    `yardas` habría vuelto `undefined` en toda respuesta de esta API. Corregido agregando el campo
    con `@default(dbgenerated())`, sin migración (la columna ya existía en la base desde F1).
    Verificado con curl de punta a punta usando un usuario de prueba desechable con rol ADMIN
    (creado y borrado en la misma sesión, igual que en F2/F3): alta uno-por-uno (`yardas` calculada
    correctamente, ej. 18 pulgadas → 0.5 yardas), rechazo 409 de un rango que se solapa con uno ya
    vigente, 404 de producto inexistente, 400 de pulgadas negativas, alta de una talla distinta sin
    solape real (OK); import con 4 filas (2 válidas, 1 duplicada dentro del mismo archivo, 1 con
    producto inexistente) — preview marcó las 2 inválidas correctamente y `aplicar` solo creó las 2
    válidas; descarga de plantilla (200 OK); 403 en listar y crear con un rol sin
    `costeo.estandar.ver`/`administrar` (probado con BODEGUERO). Toda la data de prueba borrada al
    terminar. **Esto es solo el catálogo/versionado de consumo estándar** — la pantalla real de F4
    que descuenta papel del rollo montado por OP (buscar OP → ver líneas pendientes → resolver
    consumo+rollo automático → confirmar) y el espejo a Google Sheets siguen sin construirse.
  - **Reemplazo automático de versiones en Consumo Estándar** (pedido posterior del usuario, tras
    revisar cómo se vería un producto con varias actualizaciones): con 5 actualizaciones × 13
    tallas por producto, cerrar la versión anterior a mano antes de cargar la nueva sería
    inmanejable. Implementado en `costeo-estandar.service.ts` (`resolverReemplazo()`, usado por
    `crear()`, y su equivalente en `previewImportar()`/`aplicarImportar()`): al cargar un
    producto+talla que ya tiene una fila vigente sin fecha de corte, se resuelve solo en vez de
    rechazar — **fecha posterior**: cierra la fila anterior (`vigente_hasta` = la nueva fecha) y
    crea la nueva, mismo patrón que `costeo-rollos.service.ts:montar()` con el montaje anterior;
    **misma fecha (mismo día)**: no se puede representar como un rango separado porque
    `vigente_desde`/`vigente_hasta` son columnas `date` sin hora y el CHECK de la base exige
    `vigente_hasta > vigente_desde` estrictamente — en ese caso se **corrige** el valor de la fila
    existente en el lugar, sin crear ninguna fila nueva. Casos ambiguos (más de una fila solapada,
    o fecha nueva anterior a la vigente) se siguen rechazando con 409 — no se adivina cuál
    reemplaza a cuál. **Bug real encontrado con curl al probar esto** (antes de agregar la
    distinción por día): reemplazar el mismo día tiraba 500 (`PrismaClientKnownRequestError`,
    Postgres `23514`, viola `ck_consumo_estandar_vigencia`) porque el primer diseño cerraba la fila
    vieja con `vigente_hasta` = fecha de la nueva sin importar si caían el mismo día — corregido
    comparando por día calendario (`inicioDelDia()`) antes de decidir cerrar-y-crear vs. corregir
    en el lugar. El listado (`GET /costeo/estandar`) cambió su default: solo muestra la versión
    vigente **hoy** de cada producto+talla (antes mostraba todas, lo que sería ilegible con
    historial acumulado) — `?historial=true` expone todas las versiones; frontend con un checkbox
    "Ver histórico" en `estandar-page.tsx`. `aplicarImportar()` devuelve `{creados, reemplazados,
    corregidos}` y el mensaje de éxito del import los desglosa. Verificado con curl: alta v1 →
    alta v2 con fecha futura (reemplaza, v1 queda cerrada en la fecha de v2, listado default
    muestra solo v1 hasta que llegue esa fecha) → intento de fecha anterior a la vigente (409,
    ambiguo) → import repetido el mismo día para el mismo producto+talla (corrige en el lugar, se
    confirmó que sigue existiendo una sola fila en la base, no dos) → listado con/sin
    `historial=true` (3 vigentes hoy vs. 4 filas totales, incluyendo la futura). Datos de prueba
    borrados al terminar.
  - **Validación de fechas mal escritas en el import** (pedido del usuario antes de cargar el
    archivo real de 3,687 filas): `previewImportar()` usaba `fechaCelda()` directo sobre las
    columnas "Vigente desde"/"Vigente hasta", que devuelve `null` tanto si la celda está vacía como
    si tiene texto que no se pudo interpretar como fecha — un typo pasaba desapercibido como si la
    celda estuviera en blanco (tomaba el default de "hoy" en vez de marcarse como error). Corregido
    capturando también el texto crudo de la celda (`textoCelda()`) para distinguir ambos casos: si
    hay texto pero `fechaCelda()` devolvió `null`, ahora es un error explícito ("Vigente desde" no
    se pudo interpretar como fecha: "..."). Verificado con curl: fecha con texto suelto en "Vigente
    desde" → error; en "Vigente hasta" → error; celda vacía → sigue usando hoy sin error; fecha real
    válida → se respeta tal cual. Usuario de prueba borrado al terminar.
  - **Bug real de punta a punta encontrado al cargar el archivo real de 3,687 filas** (el usuario
    mandó captura del modal con filas de error gigantes ilegibles, más el archivo real para
    analizar): `previewImportar()` solo saltaba la fila 1 del Excel, pero la plantilla que genera
    `plantillaImportar()` trae 4 filas de preámbulo antes de los datos — título (fila 1),
    instrucciones (fila 2, celda combinada), fila en blanco (3), encabezado (4) — confirmado
    inspeccionando el archivo real con un script (no visualmente, es un archivo de datos). Las
    filas 2 y 4 se leían como si fueran datos reales (la celda combinada de instrucciones devuelve
    el mismo texto larguísimo en cada columna vía ExcelJS, por eso una fila se veía como un bloque
    gigante en el modal — "Producto" terminaba siendo el párrafo completo), inflando el conteo real
    de 3,687 a 3,689 filas y sumando 2 errores espurios. Corregido saltando hasta la fila 5
    (`FILA_INICIO_DATOS = 5`, constante nueva) en vez de solo la fila 1. **Se encontró y corrigió el
    mismo bug en el import de Órdenes** (`costeo-ordenes.service.ts`, ya committeado desde antes) —
    usa exactamente la misma estructura de plantilla (título+instrucciones+blanco+encabezado), así
    que tenía el mismo problema latente sin haber sido detectado porque las pruebas con curl de esa
    fase usaban archivos de prueba armados a mano sin el preámbulo real. Verificado con curl contra
    el archivo real del usuario (3,687 filas — no un archivo sintético): el preview ahora devuelve
    exactamente 3,687 filas (antes 3,689), la primera es la fila 5 del Excel (`TIR145L`), la última
    es la fila 3691, y los 3,650 errores restantes son todos "Producto no existe" (esperado, solo
    hay 4 productos reales cargados hoy) — confirmado que no se escribió nada en la base (solo se
    corrió el preview, nunca el aplicar). Usuario de prueba borrado al terminar. **El mismo bug
    exacto se encontró y corrigió 3 veces más** (mismo patrón de plantilla de 4 filas en todo el
    proyecto, código ya committeado desde antes): `recetas-productos/productos.service.ts`
    (`previewImportarAltas`, el import de altas masivas de productos) y `recetas-insumos/
    insumos.service.ts` (los 2 imports de ese módulo — precios e altas de insumos). Los 3 usan la
    misma constante `FILA_INICIO_DATOS = 5`. El import de "Productos+Receta" (`importar-recetas`,
    hojas "Productos"/"Receta") **no** tiene el bug — su plantilla usa encabezado en la fila 1 sin
    preámbulo, confirmado revisando `agregarHojaProductosReceta()`/`agregarHojaLineasReceta()`
    antes de tocar nada ahí.
  - **Desarrollo↔Producto es biunívoco — hallazgo del usuario, verificado contra datos reales antes
    de tocar código** (2026-08-20): el usuario aclaró que un Desarrollo es un prototipo que, al
    aprobarse, se convierte en exactamente un Producto (relación uno a uno en ambos sentidos).
    Verificado con un script contra las **1,128 filas reales** de `DataDisev3.xlsx` (`DatosOrigen`,
    columnas Desarrollo/Item): **88 desarrollos únicos, 88 items únicos, cero excepciones** — no
    fue necesario tomarlo solo de palabra. Esto expuso 2 problemas reales:
    1. `recetas.productos.desarrollo` no tenía `@unique` — nada imponía la regla a nivel de base.
    2. `costeo.LineaProduccion.desarrollo` (agregado esta misma sesión al corregir el bug de F3 de
       "desarrollo colapsado por OP") quedaba redundante y riesgoso — dos fuentes de verdad para el
       mismo dato que se podían desincronizar.
    Corregido con migración `20260820120000_desarrollo_biunivoco_producto`: agrega `@unique` a
    `recetas.productos.desarrollo` (sin datos existentes que la violaran, verificado antes de
    aplicar) y quita la columna `desarrollo` de `costeo.linea_produccion` — el valor ahora se lee
    siempre vía `linea.producto.desarrollo` (`ordenes-page.tsx` actualizado). El import de Órdenes
    (`costeo-ordenes.service.ts`) ahora valida cruzado: si la fila trae un Desarrollo distinto al
    ya registrado para el producto resuelto, la fila queda pendiente con error explícito — si el
    producto todavía no tiene desarrollo cargado, no hay nada que validar todavía (no se inventa
    ni se asume). **Bug real encontrado en el camino, en código ya committeado desde antes**: con
    `desarrollo` ahora único, cualquier operación de alta/edición de producto (`crear()`,
    `editar()`, el import masivo de altas) podía chocar contra esa restricción — el manejo de error
    ya existente asumía que un P2002 (violación de unicidad) siempre era por `código`, dando
    mensajes engañosos ("ya existe el código X" cuando en realidad chocaba el desarrollo). Al
    corregirlo se encontró además que Prisma 7 con driver adapters (`@prisma/adapter-pg`) **no**
    expone el campo violado en `meta.target` (la forma "clásica" documentada) sino anidado en
    `meta.driverAdapterError.cause.constraint.fields` — confirmado disparando un P2002 real y
    volcando el error completo, no adivinado. Corregido con un helper (`violacionUnicaIncluyeCampo`)
    que busca el nombre del campo como substring en todo el `meta` serializado, robusto a la forma
    exacta. Se agregó también validación anti-duplicado de `desarrollo` en el preview del import de
    altas de productos (mismo criterio que ya tenía `código`: rechaza duplicado dentro del archivo
    y duplicado contra la base). Verificado con curl de punta a punta: alta con desarrollo → alta
    de otro código con el mismo desarrollo (rechazada, mensaje correcto) → mismo código otra vez
    (rechazada, mensaje correcto, confirma que ambos casos se distinguen) → preview de altas con
    desarrollo duplicado en archivo y desarrollo ya existente (ambos marcados) → import de OP con
    Desarrollo que no coincide con el del producto (rechazado) → import de OP con Desarrollo
    coincidente (aplicado, y `GET /costeo/ordenes/:codigo` devuelve el desarrollo desde
    `producto.desarrollo`, confirmando que la columna vieja de `linea_produccion` ya no existe).
    Datos de prueba borrados al terminar.
  - **4 hallazgos de UI en "Gestión de datos" (Recetas), reportados por el usuario probando la
    pantalla real, no relacionados con Costeo**:
    1. Cotización (`cotizacion-page.tsx`): los 5 filtros de búsqueda (Cliente/Deporte/Talla/
       Patrón/Desarrollo) solo tenían `placeholder` en el `SelectValue`, que nunca se llega a ver
       porque el valor por defecto es "Todos" (una opción real, no vacía) — el usuario no tenía
       forma de saber qué filtraba cada selector una vez cargada la página. Corregido agregando un
       `<Label>` visible arriba de cada uno.
    2. Precios de insumos (`tab-precios.tsx`): el import de precios no tenía plantilla descargable
       — a diferencia de todos los demás imports del proyecto (altas de insumos/productos, órdenes,
       consumo estándar), que sí la tienen. Agregado `plantillaPrecios()` en
       `insumos.service.ts`/`.controller.ts` (`GET /recetas/insumos/plantilla-precios`, gateado
       `recetas.insumos.editar` — mismo permiso que ya exige el import), mismo patrón visual que
       `plantillaAlta()` (2 columnas: Código, Costo nuevo).
    3. Insumos (`tab-insumos.tsx`): no tenía ningún filtro de búsqueda, Categoría ni Unidad — la
       pestaña de Precios (`tab-precios.tsx`) ya tenía exactamente esto implementado; se reusó el
       mismo patrón (filtrado client-side con `useMemo`, mismos componentes) en vez de inventar uno
       nuevo.
    4. Productos (`tab-productos.tsx`): no tenía filtro de búsqueda por código/descripción — a
       diferencia de Cotización, que sí busca por texto contra `/recetas/productos` en el servidor.
       Se agregó como filtro client-side (mismo criterio que Insumos/Precios, ya trae hasta 2000
       productos de una vez vía `listarProductos(estado)`) en vez de agregar un nuevo parámetro de
       búsqueda al servidor, para no duplicar dos formas distintas de buscar productos en el mismo
       módulo.
    Verificado: typecheck y lint limpios en ambos paquetes (un warning real de
    `react-hooks/exhaustive-deps` en Productos, corregido envolviendo `todosLosProductos` en su
    propio `useMemo`); `plantilla-precios` verificado con curl (200 OK, estructura de 4 filas de
    preámbulo + encabezado correcto en fila 4, coincide con lo que ya espera
    `previewImportarPrecios()`) y 403 con un rol sin `recetas.insumos.editar` (probado con
    BODEGUERO). Usuario de prueba borrado al terminar. **No se pudo verificar visualmente en
    navegador** (Playwright/automatización de navegador seguía sin estar disponible en esta
    sesión) — falta una pasada manual del usuario confirmando que los filtros se ven y funcionan
    bien en pantalla.
  - **Bug real: límite de tamaño de body JSON, encontrado con un import real de 1,281 altas de
    productos** — al hacer clic en "Aplicar", el usuario recibía `request entity too large` (413).
    Causa: `main.ts` solo ampliaba el límite de body (`express.raw`, 5mb) en las 6 rutas de subida
    de Excel (`RUTAS_IMPORT_EXCEL`) — el resto de la API, incluidos **todos** los endpoints
    "aplicar"/"altas" de todos los imports del proyecto (no solo productos), seguía con el límite
    **por defecto de Express de 100kb** para JSON normal, nunca se había topado porque ningún import
    anterior había tenido tantas filas a la vez. Corregido pasando `{ bodyParser: false }` a
    `NestFactory.create()` y registrando `express.json()`/`express.urlencoded()` propios con límite
    de 20mb. **Este primer arreglo rompió la subida real de Excel** (segundo bug encontrado
    probando en el navegador, no con curl): el registro inicial ponía los parsers JSON globales
    *antes* que las rutas raw de Excel, asumiendo — incorrectamente, ver más abajo — que el orden
    no importaba porque "los parsers JSON solo actúan sobre `Content-Type: application/json`,
    las subidas de Excel usan otro content-type". Eso resultó falso: `apiFetch` (`apps/web/src/
    lib/api.ts`) forzaba `Content-Type: application/json` en *cualquier* body que no fuera
    `FormData` — incluido el `File` crudo de una subida de Excel — así que el parser JSON global
    consumía el binario del .xlsx y tiraba `Unexpected token 'P' ... is not valid JSON` ("PK" son
    los bytes mágicos de un .xlsx, que es un ZIP). Corregido en dos frentes: (1) `apiFetch` ahora
    tampoco fuerza el content-type cuando el body es un `Blob`/`File` (antes solo excluía
    `FormData`); (2) en `main.ts`, las rutas raw de Excel se registran *antes* que los parsers JSON
    globales, para que la coincidencia sea por ruta y no dependa de qué content-type mande el
    cliente — defensa en profundidad, no solo el fix del cliente. Verificado con curl: un POST de
    ~285KB sin token dio 401 (no 413, confirma que el tamaño ya no rechaza antes de llegar al guard
    de autenticación); reproduciendo el bug exacto (el .xlsx real de la plantilla, con
    `Content-Type: application/json` a propósito, igual que mandaba el navegador) el preview
    respondió 201 con las filas leídas correctamente, no el error de JSON; y un login normal con
    JSON chico siguió funcionando. Usuario de prueba borrado al terminar.
  - **Descripciones largas empujaban la tabla de Productos fuera de la pantalla**, reportado por el
    usuario tras importar los ~1,281 productos reales: la columna Descripción ya tenía
    `whitespace-normal` (el wrap sí estaba activo, visible en pantalla), pero sin un ancho máximo —
    con `table-layout: auto` (el default), una descripción larga seguía empujando el ancho total de
    la tabla hasta sacar la columna "Acciones" de la vista, sin que el scroll horizontal disponible
    fuera evidente. Corregido agregando `max-w-xs` junto a `whitespace-normal` en
    `tab-productos.tsx` (tabla real + diálogo de import). El usuario pidió aplicar la misma
    corrección al resto de columnas de descripción con el mismo patrón dentro de Gestión de datos:
    `tab-insumos.tsx` (tabla real + diálogo de import), `tab-precios.tsx` (tabla real + diálogo de
    import), `modal-import-recetas.tsx` (descripción de producto — no se tocó `insumoCodigo` de esa
    misma tabla, es un código corto, no una descripción larga), `modal-receta.tsx`. Encontrado el
    mismo patrón también en Costeo (`costeo-estandar`, `costeo-ordenes`, `costeo-reposiciones`) y en
    Cotización de Recetas (`card-receta.tsx`, `carrito-acumulados.tsx`, `modal-resumen.tsx`) — no se
    tocaron, quedan fuera de lo reportado (Gestión de datos), pendiente si el usuario lo pide ahí
    también.
  - **`max-w-xs` solo en Descripción dejó la tabla de Productos desbalanceada** (reportado de
    inmediato tras el punto anterior): Descripción quedó muy angosta, mientras que Cliente —sin
    ningún límite— seguía muy ancha, y las columnas de la derecha (Estado/Acciones) seguían sin
    verse completas. El usuario preguntó por ajuste manual de ancho por columna (tipo hoja de
    cálculo) — es una funcionalidad real de construir (manijas de arrastre + estado por columna, no
    existe en el componente `Table` de shadcn que usa el proyecto), no un cambio chico; se dejó
    pendiente para pedirla aparte si hiciera falta. En su lugar, en `tab-productos.tsx` se pasó la
    tabla a `table-layout: fixed` (`className="table-fixed"` en `<Table>`) con un ancho fijo
    explícito por columna en cada `<TableHead>` (`w-28` Código, `w-96` Descripción, `w-48` Cliente,
    `w-16` Talla, `w-24` Deporte/Costo/Estado, `w-28` Precio venta, `w-56` Acciones) — con
    `table-layout: fixed` el ancho de cada columna ya no depende de "lo que el navegador decida
    según el contenido", se respeta el asignado y el contenido envuelve (`whitespace-normal`,
    agregado también a Cliente) o se trunca con elipsis (`truncate`, en Código y Deporte, que no
    necesitan varias líneas) dentro de ese ancho. Solo se aplicó en `tab-productos.tsx` — es la
    única tabla de Gestión de datos con Cliente/Talla/Deporte, las demás (Insumos, Precios) tienen
    menos columnas y no fueron reportadas con este problema; mismo criterio si se pide ahí después.

## Tableros gerenciales — Apache Superset incrustado (2026-10-25, SOLO LOCAL)
Detalle operativo en `infra/bi/README.md`. **Producción no tiene nada de esto**: el servidor no
respondió por SSH ese día. Punto de restauración previo: etiqueta git `pre-bi-2026-10-25` (commit
`fc02238`) y respaldo local en `C:\Users\PETER\backups-erp\`; el respaldo de producción está pendiente.
- Superset (Apache 2.0) corre aparte, lee solo el schema `analitica` con el rol `bi_lector` y se ve
  **dentro del ERP** en `/dashboards` (menú "Dashboards"). La API (`apps/api/src/modules/bi/`) emite un *guest token* por
  tablero: verifica el permiso (`tableros.ts`: `costeo.dashboard.ver` / `ver_financiero`) y fija la regla
  por fila `id_empresa = <empresa del JWT>`. Sin variables `SUPERSET_*` el módulo queda inerte.
- Migración `20261025120000_analitica_vistas` (+ rollback): 8 vistas con las reglas del ERP aplicadas
  una vez. **Validadas contra el reporte de consumo del ERP: exactas** (143,830.5467 yd). `v_consumo`
  excluye `origen=REPOSICION` (las reposiciones salen de `v_reposiciones`); dinero solo en vistas `*_costo`.
- ⚠️ **La descarga a Excel es un control de pantalla, no un gate real**: Superset aplica un solo rol
  (`ERPGuest`) a todos los incrustados. Permiso nuevo `costeo.dashboard.exportar` (solo oculta el menú);
  el tablero de costos nunca ofrece descarga.
- Hallazgos de datos al construirlo: **6,602 de 6,675 OP no tienen `fecha_recibido`** y 7 traen el año
  2001, por eso las series de tiempo usan `fecha_impresion` (primer consumo). `v_costo_op` es costo
  **estándar** y solo 4 productos tienen receta: casi todo el dinero sale en 0. La primera versión de
  esa vista tardaba 15 s por subconsultas correlacionadas; con una sola agregación, 29 ms.
- ⚠️ La imagen oficial de Superset **no trae traducciones**: todo salía en inglés. Se agregan en el `Dockerfile`
  y exigen además `LANGUAGES` solo con `es` y el rol `Public` con `can_language_pack` (el navegador pide el
  idioma sin token); sin cualquiera de las dos vuelve a inglés **sin error visible**. Caché de consultas de
  5 min (verificado que no cruza empresas).
- La imagen oficial de Superset no trae `psycopg2` (hay `infra/bi/Dockerfile`). Un `touch` no reinicia la
  API en modo watch: las variables nuevas del `.env` solo se leen al arrancar.
- Pendiente: instalar en el servidor (guía en el README), acceso externo con HTTPS, apagar el espejo a
  Sheets tras comparar cifras, y costo real en dinero (F5).

- **Estado en producción (2026-10-28)**: el 2026-10-27 se desplegó `3a63c05` con las migraciones `analitica`
  (vistas), prendas y piezas, y el módulo `bi` del ERP (inerte). **El 2026-10-28 Superset 6.0.0 se instaló y
  quedó funcionando en el servidor**: `~/superset` (venv con `uv` + Python 3.11, secretos en
  `~/superset/superset.env` modo 600), corre bajo PM2 como `superset` en `0.0.0.0:8088`, con la regla de
  `ufw` solo para `192.168.2.0/24`. Roles de Postgres `bi_lector` (solo `analitica`, verificado: no ve `core`,
  `recetas` ni `costeo` y no escribe) y `superset` (su propia base). Los 6 tableros y 9 datasets están creados;
  `BI_TABLEROS` y las `SUPERSET_*` están en el `.env` de la API y el menú ya funciona para ADMIN. El resto de
  roles lo recibe asignando `plataforma.tableros.acceder` desde `/roles`.
  - ⚠️ **Instalar con `-c infra/bi/constraints-superset-6.0.0.txt`.** La primera instalación, sin restricciones,
    dejó a Superset "sano" (`health` OK, login OK, tokens OK) pero **respondiendo 403 a cualquier tablero
    incrustado, sin una línea en sus logs**: `pip` resolvió Flask-AppBuilder 5.3.0 (la imagen usa 5.0.0) y
    otras ~90 librerías más nuevas. Se corrigió fijando las versiones de la imagen oficial. La prueba en
    contenedor de la guía solo había comprobado que arrancaba, no que un tablero cargara: **validar siempre
    abriendo un tablero desde el ERP**. Entorno anterior guardado en `~/superset/freeze-antes-del-ajuste.txt`.
  - Los `<NULL>` de "Por línea" y "Por género" son **datos reales, no un fallo**: en producción
    `recetas.lineas` tiene 0 filas y solo 1 producto tiene género (de 54 repuestos, 0 con línea y 0 con género;
    estilo y deporte sí están casi completos). Se llenan en el catálogo, no en el tablero.
- **El menú "Dashboards" exige el permiso `plataforma.tableros.acceder`** (interruptor del módulo), pedido
  ADEMÁS del de cada tablero. Solo ADMIN lo recibe de fábrica (`PERMISOS_ADMIN_ADICIONALES`): es `plataforma.*`
  y no `costeo.*` a propósito, para que tampoco le llegue a ADMIN_IT_COSTEO por herencia. Motivo: cinco roles ya
  tenían `costeo.dashboard.ver`, así que instalar Superset habría mostrado el menú a cuatro roles más sin que
  nadie lo decidiera. Sin el interruptor: `GET /bi/tableros` devuelve vacío, `POST /bi/token/:clave` da 403, la
  consulta del frontend ni se dispara y `/dashboards` redirige a Inicio (verificado en navegador con dos
  usuarios). Pide correr el seed y que cada usuario vuelva a entrar.
- **Instalación en el servidor: la guía está probada, y se corrigió en el camino** (`infra/bi/README.md`).
  - ⚠️ El servidor tiene **Python 3.14** (Superset 6.0 solo soporta 3.10–3.12), sin `python3-venv` ni `gcc`.
    Se usa `uv` para bajar un Python 3.11 propio sin sudo. `apache-superset==6.0.0` solo se publica como
    código fuente en PyPI, pero es Python puro: se probó instalarlo en un Linux limpio sin compilador.
  - ⚠️ **Hay que instalar `rich` aparte**: el paquete no lo declara y sin él el CLI `superset` se cae. La
    imagen de Docker sí lo trae, por eso en local nunca se vio.
  - ⚠️ **`crear-rol-bi-lector.sql` hacía `REVOKE ALL ON DATABASE ... FROM PUBLIC` y se quitó.** Se quitó
    suponiendo que `erpadmin` (con el que se migraba `recetas`) entraba solo por el `CONNECT` que PUBLIC tiene
    por defecto. **Esa suposición ya no es cierta** (ver "Estado real de la base de producción", más abajo):
    `erpadmin` no es dueño de nada. Se dejó quitado igual: no aporta, y el aislamiento de `bi_lector` está en
    los privilegios de schema.
  - Corre bajo **PM2** (ya arranca solo al reiniciar: `pm2-erpadmin` habilitado) en vez de `systemd`, así que
    solo dos pasos piden sudo (roles de Postgres y, si está activo, `ufw`).
  - Probado el flujo completo en contenedores: instalación sin compilador, migración de metadatos, admin,
    `init`, `crear_rol_guest.py` (81 permisos), `crear_servicio.py`, gunicorn con `health` OK, login 200 de
    admin y de la cuenta de servicio, y paquete de idioma 200 para anónimo. **No** se probó contra la base
    Postgres real del servidor ni el puerto 8088 desde otra PC (eso es parte de la instalación).

## Reposiciones con prendas: producto + talla + piezas (2026-10-26, SOLO LOCAL)
Una reposición ya no es solo "de la orden": indica **qué prendas** repuso, para que la estadística de
calidad pueda cortar por estilo, línea, género, deporte y talla.
- **Tabla `costeo.reposicion_prenda`** (migración `20261026160000_reposicion_prendas` + rollback): una fila
  por producto+talla de la reposición, con `cantidad > 0` y `UNIQUE (reposición, producto, talla)`. FK
  `RESTRICT` hacia producto y talla (un producto ya repuesto no se borra), `CASCADE` desde la reposición.
- Se elige por **PRODUCTO y no por ítem**: el mismo producto aparece en varios ítems de una OP (3,141
  casos) y es el producto el que trae los atributos. **Las yardas de papel y tela siguen siendo de la
  reposición ENTERA y no se reparten entre prendas**, por eso la tabla no lleva yardas.
- **Obligatorio solo si la OP tiene ítems.** Las OP migradas del legacy no los tienen (439 de las OP con
  reposiciones) y se registran sin prendas, con aviso en pantalla. El servidor valida que producto y talla
  existan **en los ítems de la orden** (no en el catálogo), rechaza repetidas y exige prendas si hay ítems.
  Aplica a REIMPRESIÓN y a MATERIALES. `GET /siguiente-numero` devuelve `tieneItems` y `prendasDisponibles`,
  así que la pantalla no depende de `costeo.orden.ver`.
- **El comentario legacy** ("M= 1 BK  XL= 1 FT") NO se interpretó ni se migró: las reposiciones existentes
  quedan sin prendas. La **pieza** ahora tiene su propio catálogo, ver el bloque "Piezas" más abajo.
- Reporte de consumo: columna "Prendas" en el detalle y el PDF, y hoja Excel nueva **"Prendas repuestas"**
  (una fila por prenda, sin yardas). En "Consolidado" la reposición sigue en **una** fila: repetirla por
  prenda duplicaría las yardas en cualquier suma (verificado: 4.5 yd contra 4.5 yd).
- Dashboards: vista `analitica.v_reposicion_prendas` (migración `20261026170000`, depende de
  `20261025120000_analitica_vistas`) y dashboard nuevo **"Reposiciones por prenda"**. Sin yardas, igual
  razón. Sus datos empiezan desde que se use el formulario nuevo.
- **Google Sheets**: lo que se manda no cambia, salvo el texto CLIENTE ya documentado y la columna
  COMENTARIO de "Registro" (ver "Piezas"). **Pendiente de decisión**: cuando existan prendas, ¿se agrega el estilo al texto `cliente - deporte`? El usuario había
  dicho que el estilo entraría "cuando llegue el detalle por prenda"; una reposición con varias prendas
  podría mezclar estilos (`Jersey/Short`).
- ⚠️ **Orden de migraciones al desplegar**: `20261025120000` (analitica) → `20261026160000` (tabla) →
  `20261026170000` (vista) → `20261027120000` (piezas). Conviene desplegar los dashboards y las prendas **juntos**: la vista no existe
  sin el schema `analitica`.
- **Verificado**: 13 pruebas por API (sin prendas, producto ajeno, talla ajena, repetida, cantidad 0, más de
  50, MATERIALES y REIMPRESIÓN con prendas, OP sin ítems con y sin prendas) más la REIMPRESIÓN en una
  instancia aislada con Sheets falsos; formulario completo en navegador a 1500 y 390 px; requisición impresa
  con "Prendas:"; Excel leído de vuelta; dashboard con los 15 pzs de prueba. Rollback de ambas migraciones
  probado en una base desechable. Datos de prueba borrados.
- **Piezas: catálogo + una pieza por línea de prenda (2026-10-27, SOLO LOCAL).** Cada línea pasa a ser
  producto + talla + **pieza** + cantidad ("de la talla L del producto X, 3 mangas"). **Sin consumo por pieza
  todavía**: las yardas siguen siendo de la reposición entera; un catálogo de consumo por pieza y talla
  vendrá después y no se modeló.
  - Migración `20261027120000_reposicion_pieza` (+ rollback): tabla `costeo.pieza` (nombre único sin
    distinguir mayúsculas, `activo`), **sembrada en la propia migración** con las 30 piezas (el seed no corre
    solo al desplegar y la FK es obligatoria), `reposicion_prenda.id_pieza` NOT NULL con FK `RESTRICT`, y el
    UNIQUE pasa a (reposición, producto, talla, **pieza**): se puede reponer la misma talla con dos piezas
    distintas. Lo que hubiera de antes se rellena con "PRENDA COMPLETA". La vista
    `analitica.v_reposicion_prendas` gana la columna `pieza` (`piezas` sigue siendo la **cantidad**: nombre
    confuso, se dejó por no romper el dashboard). El rollback fusiona sumando las cantidades si hay varias
    piezas por producto+talla (se pierde cuál era); probado en una base desechable, y reaplicar la migración
    encima también.
  - **Lista de piezas**: del Excel del usuario; "DELANTERA" era lo mismo que "FRONTAL" y se quitó (queda
    FRONTAL y TRASERA). No es lista final. "INSERTO(S) DE COSTADO" aparece dos veces con distinta forma
    (singular DER/IZQ y plural), tal cual vino.
  - **Mantenimiento**: modal "Administrar piezas" dentro del formulario de Reposiciones (alta, renombrar,
    retirar/reactivar; una pieza usada **no se borra**). Permiso nuevo `costeo.pieza.administrar`: lo reciben
    ADMIN, ADMIN_IT_COSTEO, ANALISTA_COSTOS y SUPERVISOR_PRODUCCION; asignable desde /roles. Los nombres se
    guardan en MAYÚSCULAS. `GET /costeo/reposiciones/piezas` (activas, con `costeo.reposicion.ver`) alimenta
    el selector; `/costeo/piezas` (todas + usos) es solo del permiso nuevo. ⚠️ Hay que correr el seed y los
    usuarios deben volver a entrar para que el permiso llegue al token.
  - **Google Sheets, columna P "Comentario" de "Registro"**: ahora lleva el comentario del ERP **y las
    piezas**: `<comentario> | Piezas: BSN-FB01N L×3 MANGA DER, XL×1 CUELLO V` (solo `Piezas: …` si no hay
    comentario; solo el comentario en las OP sin ítems). **"Datos" sigue sin comentario**, igual que antes.
    Helper compartido `common/prendas-texto.ts` (también lo usa el reporte); el formato del frontend está en
    `lib/prendas.ts` y deben cambiar juntos. Probado con un spec que simula el servicio de Sheets y mira la
    fila exacta (no se escribió en los libros reales).
  - **Reporte**: hoja Excel "Prendas repuestas" gana columna Pieza; el resumen de prendas lleva la pieza en
    pantalla, PDF y requisición impresa. Dashboard: filtro Pieza y gráfico "Cantidad por pieza" en
    `construir-tableros.mjs`; **`construir-tableros` no toca tableros ya existentes**, así que en un Superset
    donde "Reposiciones por prenda" ya exista hay que agregarlo a mano (el dataset sí se refresca con
    `PUT /api/v1/dataset/<id>/refresh`, hecho en local). En producción no hay nada creado todavía.
- *Tropiezo de proceso*: para probar la REIMPRESIÓN por la pantalla hubo que apagar `espeja_sheets` en la
  base **local**, porque el `.env` local apunta a los libros reales. Se restauró al terminar; es la misma
  trampa ya documentada con las pruebas de Impresión de OPs.

## Servicios de sublimación por yardas en el import de Órdenes (2026-10-28, SOLO LOCAL)
El import de Órdenes rechazaba las OP de `SERV SUBLIMADO` ("la columna YARDAS no es una talla que el
import reconozca"): en un servicio de sublimación continua no hay prendas, la cantidad son **yardas**.
- **El legacy ya lo hacía así**: `YARDAS` (y `YDS` desde 2025) era una "talla" más de la hoja "Datos".
  Medido sobre sus **2,490 filas** (julio 2024 a septiembre 2026, 158,797 yd): consumo = yardas 1 a 1.
- **Talla nueva `YARDAS`** (grupo `SERVICIO`, orden 1200) en `recetas.tallas`: migración
  `20261028150000_talla_yardas_servicio` (+ rollback) y seed. Entra como columna de la plantilla de Órdenes.
- **Enguiamiento = 3 % de las yardas hacia arriba, mínimo 1 yd** (`common/enguiamiento.ts`, con spec).
  Coincide con 2,486 de 2,490 filas del legacy (99.8 %). ⚠️ **No es la fórmula del `Código.gs`**
  (`cantidad * 0.084375` para toda columna, YARDAS incluida): esos valores no salieron de ahí, y 197 yd
  habrían cobrado 16.6 yd contra los ~6 reales. Tampoco es un 3.2 % plano: eso es solo la mediana, el
  redondeo y el mínimo producen la diferencia. Las 4 filas que no calzan son 3 del 12/06/2025 que sí
  usaron la fórmula genérica y una suelta. El cálculo vive en UN helper usado por la captura, el
  estimado de la cola y la fila del espejo a Sheets: tienen que dar lo mismo.
- **Consumo estándar por producto, un dato de negocio**: `SERV SUBLIMADO` y `SERV-SUBLIMADO` × `YARDAS` =
  36 pulgadas (1 yd por yd), cargados en **local** por SQL. Un producto de servicio nuevo necesita su
  fila en Consumo Estándar o su línea queda "falta estándar", igual que cualquier prenda.
- **Las yardas ya NO cuentan como "piezas" (2026-10-29)**: el servidor las separa (`common/cantidad-linea.ts`,
  `totalPiezas` + `totalYardas`) en el listado de Órdenes, el preview del import y la cola de Impresión;
  las pantallas muestran `120`, `197 yd` o `5 · 50 yd` (`web/src/lib/cantidad-orden.ts`). Una fila solo de
  YARDAS es válida aunque tenga 0 piezas. Migración `20261029120000_analitica_yardas_servicio` (+ rollback):
  `v_consumo.piezas` y `v_ordenes.piezas` excluyen la talla YARDAS (`v_facturacion` y `v_costo_op` lo
  heredan) y se agregan al final `yardas_servicio` (ambas) y `es_servicio` (`v_consumo`).
  - ⚠️ **El papel que gasta un servicio SIGUE en `total_yd`**: salió del rollo. Por eso el KPI "Yardas por
    pieza" se inflaría (el papel cuenta, las piezas no): `construir-tableros.mjs` ya lo calcula con
    `FILTER (WHERE NOT es_servicio)`, pero **`construir-tableros` no toca tableros existentes**, así que en un
    Superset donde ya exista hay que editar esa métrica a mano. Los datasets `v_consumo` y `v_ordenes`
    necesitan además `PUT /api/v1/dataset/<id>/refresh` para ver las columnas nuevas.
  - ⚠️ **También es servicio el consumo de PRODUCCION sin talla** (`id_talla` vacío): así quedaron los
    servicios migrados del legacy (16 órdenes de `SERV-SUBLIMADO`, 86 filas, 3,582 yd en local y en
    producción): la línea no tiene tallas y cada consumo trae las yardas sueltas. La primera versión de la
    migración solo miraba la talla `YARDAS` y seguía contándolas como piezas (se vio en `26OP029937`: 319
    piezas). No se les puede poner la talla `YARDAS`: el índice único por línea+talla lo rechaza. En esas
    órdenes la pantalla de Impresión de OPs muestra 0 piezas y 0 yd de consumo (la línea no tiene tallas),
    pero el tablero sí las cuenta como servicio.
  - `v_costo_op` no se tocó: su costo estándar es receta × cantidad, o sea por yarda en un servicio.
  - El rollback no puede quitar las columnas nuevas (`CREATE OR REPLACE VIEW` solo agrega): restaura el
    significado de `piezas` y las deja sin uso.
- Verificado con la plantilla real (YARDAS 197/1000/3/100/2/50): preview sin errores, aplicar creó las 6
  OP, y el servidor calculó 6/30/1/3/1/2 yd de enguiamiento; el estimado de la cola da 203/1030/4/103/3/52.

- **Envío PARCIAL de un servicio por yardas, una tanda por rollo (2026-11-05, SOLO LOCAL, sin commitear).**
  Un servicio puede pedir más yardas de las que le quedan al rollo montado (1,500 yd contra un rollo con
  1,193). Antes la línea se enviaba una sola vez y caía entera en el rollo montado, dejándolo en negativo
  sin que el siguiente recibiera nada. Ahora una línea con talla **YARDAS** se envía en varias **tandas**,
  cada una contra el rollo montado en ese momento. Solo aplica a YARDAS: las prendas siguen siendo un solo
  envío por línea+talla.
  - Migración `20261105120000_consumo_tandas_servicio` (+ rollback): columna `consumo_papel.tanda` (default 1)
    y el índice único parcial pasa de (línea, talla) a **(línea, talla, tanda)**. Las prendas son siempre
    tanda 1, así que la base les sigue rechazando un segundo envío; las YARDAS usan 2, 3… (máx. vigente + 1).
    Que la suma de tandas no pase de lo pedido lo valida el servidor, **bajo `FOR UPDATE` de la línea**: el
    índice solo impide repetir el número de tanda, no que la suma exceda.
  - `CapturarConsumoDto.tandas?: {idLineaProduccion, yardas}[]`: cuántas yardas se mandan con este rollo. Sin
    entrada para una línea de servicio se envía **todo lo que falta**. Una entrada para una línea sin talla
    YARDAS es 400; pasarse de lo que falta, también.
  - **Enguiamiento por tanda**: 3 % de las yardas de ESA tanda, hacia arriba, mínimo 1 (cada rollo que se
    arranca gasta el suyo). Decisión del usuario. El consumo de cada tanda es estándar × sus yardas.
  - `yardasQueCaben(restante)` (`common/enguiamiento.ts`): cuántas yardas de trabajo caben en un rollo contando
    el enguiamiento de la propia tanda (con 1,193 yd caben 1,158: 1,158 + 35 = 1,193). `obtenerOrden` devuelve
    por línea de servicio `servicio {pedidoYd, enviadoYd, pendienteYd, rolloCodigo, restanteRolloYd,
    quedanEnRolloYd, sugeridaYd}` y la tarjeta propone esa cantidad. Pasarse del saldo es **aviso, no bloqueo**
    (igual que el rollo en negativo en la cola).
  - ⚠️ **"Pendiente" ya no es "no tiene ningún consumo" para estas líneas**: un servicio enviado a medias
    sigue pendiente. `common/servicio-parcial.ts` (`parcialesDeServicio`) lo resuelve y lo usan la cola de
    Impresión de OPs (que además estima y cuenta solo lo que falta), el listado y la ficha de Órdenes
    (`impresa`/`enviada` falsos, más `yardasEnviadas`) y la vista `analitica.v_ordenes` (un servicio a medias
    no cuenta como ítem impreso; la migración la recrea). Si aparece un cuarto lugar que pregunte "¿qué falta
    imprimir?", tiene que usar el mismo criterio.
  - Cada tanda se anula por separado (la pantalla de corrección lista las tandas de una talla YARDAS con su
    rollo). Al espejo a Sheets llega una fila por tanda, con sus yardas, su enguiamiento y su NRollo.
  - Fuera de alcance, a propósito: el envío masivo por la casilla manda siempre **todo lo que falta** (el
    parcial se hace desde la tarjeta del ítem); las líneas migradas del legacy (consumos sin talla) no se tocan.
  - Verificado en local con un rollo de 300 yd y otro de 300 yd contra un servicio de 500 yd: tanda 1 de 291 yd
    (+9 eng.) en el rollo 1, tanda 2 de 209 yd (+7 eng.) en el rollo 2, restante del rollo 2 = 84 = 300 − 209 − 7;
    501 yd rechazado; reenviar una línea completa da `yaEstaban`; anular una tanda vuelve a dejar 291 pendientes;
    `v_ordenes` pasa PENDIENTE → IMPRESA; la base rechaza una tanda repetida. En navegador a 1500 y 390 px sin
    desborde ni errores de consola.

## Explosión de materiales por OP (2026-11-06, SOLO LOCAL, sin commitear)
Lo que el planificador **pide a bodega** para cada OP. Hoy se carga por plantilla Excel (la misma hoja del SAC:
`FECHA · CODIGO · DESCRIPCION · OP · CANTIDAD · SALIDA · COMENTARIO · PLANIFICADOR`); **es transitoria**: cuando
exista el módulo de Inventario, las salidas las generará él. Página `/costeo/materiales` ("Explosión de materiales",
ítem de sidebar `EM`), módulo `apps/api/src/modules/costeo-materiales/`, front en `features/costeo-materiales/`.
- **Tres fechas, no una**: `fecha_planificador` (columna FECHA, la del SAC: nunca es el día de la subida),
  `creado_en` (fecha de carga, automática) y `fecha_entrega` (**vacía mientras esté pendiente**; bodega la llena al
  registrar la salida). Un ítem que ya trae SALIDA nace ENTREGADO con `fecha_entrega = fecha_planificador`.
- **La salida ES la entrega**: sin SALIDA el ítem es PENDIENTE. Un CHECK (`ck_material_op_entrega`) exige que
  `salida_sac`, `fecha_entrega`, `entregado_en` y `entregado_por` vayan juntos o ninguno. Un mismo número de salida
  cubre varios ítems y varias OP.
- **Contrato con Inventario**: `material_op.origen` (`PLANTILLA` | `INVENTARIO`). Inventario escribirá filas con
  `origen='INVENTARIO'` y sin `id_carga_material`; la página y el reporte no cambian. Al diseñarlo conviene que el
  costo salga del kardex al despachar y se agregue una FK al movimiento (`salida_sac` se conserva para el histórico).
- **Costo congelado al cargar** (`costo_unitario` = `costo_promedio` de ese momento). Si el insumo no tiene precio
  queda NULL = **"sin costo"** (no se inventa un 0) y `PATCH /congelar-costos` lo congela después. `costo_total` es
  columna generada (`@default(dbgenerated())` en Prisma, nunca en `data:`).
- **OP inexistente: se carga igual** con `codigo_op` como texto; `ligarMaterialesPendientes()` los liga cuando el
  import de Órdenes crea la OP (dentro de su misma transacción). El reporte de costeo busca por **código**, así que
  también cubre los todavía no ligados.
- **Duplicados**: firma `(planificador, OP, insumo, cantidad)` por **multiplicidad** contra lo vigente, en el preview
  y dentro de la transacción del aplicar. ⚠️ **La salida NO entra en la firma** a propósito: re-subir el mismo archivo
  del SAC cuando ya le pusieron SALIDA no debe duplicar lo que se cargó sin ella.
- **Regla de dueño**: solo quien cargó modifica/anula, salvo `costeo.material.editar_ajenos`; un ítem ya entregado
  solo lo toca quien tenga ese permiso. La fecha de entrega la corrige quien tenga `entregar`. Todo se valida en el
  servidor (`puedeTocarMaterial`), el botón solo se oculta.
- **Permisos** (`PERMISOS_COSTEO`): `costeo.material.ver|importar|entregar|editar_ajenos|valorizar`. De fábrica: ADMIN y
  ADMIN_IT todos; BODEGUERO ver+entregar; ANALISTA ver+importar+valorizar; SUPERVISOR ver+entregar; GERENCIA ver.
  ⚠️ **No se siembra un rol PLANIFICADOR**: ya existe uno **personalizado** (el seed no le toca los permisos), así que
  hay que darle `costeo.material.ver` + `importar` desde `/roles`. Corre el seed y los usuarios deben volver a entrar.
- **Reporte de costeo** (`costeo-reportes`): sección y hoja Excel "Materiales", columnas "Materiales (ítems)" /
  "sin costo" y, **solo con `costeo.dashboard.ver_financiero`**, el dinero (`verDinero(usuario)` en el controlador;
  sin el permiso el servidor manda `null`). Las cantidades **no se suman** entre insumos (unidades distintas).
  Además, **columna "Rollo"** (factura-total-secuencia, mismo formato que `v_rollo_codigo`) en el detalle de
  impresión, el de reposiciones y el Consolidado, resuelta en una sola consulta. Las filas migradas del legacy
  no tienen montaje, así que su Rollo va vacío. Vista `analitica.v_materiales_op` en la migración.
- Migración `20261106120000_explosion_materiales` (+ rollback): `costeo.carga_material` y `costeo.material_op`.
- **Verificado**: API (preview/aplicar, duplicados, dueño, entrega por lote, ligado de OP), Excel leído de vuelta, rollo
  cotejado contra SQL (`714570005-48-3`), dinero ausente con un rol sin `ver_financiero`, y navegador a 1500 y 390 px
  sin desborde ni errores de consola. Datos y usuarios de prueba borrados.
- **Pendiente**: desplegar (respaldo, correr el seed, usuarios vuelven a entrar). Si en Superset ya existe un dataset
  de analitica, el nuevo `v_materiales_op` hay que registrarlo a mano.

- **Historial de cambios por ítem y Excel de la explosión (2026-11-09, SOLO LOCAL, sin commitear).** Pedido tras
  las pruebas del usuario: ver qué se modificó, quién, cuándo y por qué, y exportar a Excel con resúmenes.
  - **Tabla propia `costeo.material_op_historial`** (migración `20261109120000_material_op_historial` + rollback),
    una fila por ítem y por acto, escrita **en la misma transacción** que el cambio. No se usó `core.auditoria`:
    ahí `id_entidad` no es uniforme (entrega y anulación cubren una LISTA de ids separada por comas), no hay motivo
    y el "antes" no siempre existe. Acciones: `EDITAR · ANULAR · ENTREGAR · CORREGIR_FECHA · REVERTIR ·
    COSTO_CONGELADO · LIGAR_OP`. `cambios` es JSONB `[{campo, antes, despues}]` con los valores ya como texto.
    `usuario_nombre` va como TEXTO y la FK a `core.usuarios` es SET NULL: si la persona se retira, lo que hizo
    sobrevive (mismo criterio que la bitácora, al revés de `montaje_rollo.desmontado_por`). **Sin backfill**: la
    explosión no está en producción.
  - **Motivo obligatorio** donde alguien corrige (CHECK en la base, además del DTO): editar, anular, revertir
    entrega y corregir fecha de entrega. Entregar (flujo normal de bodega) y lo automático (congelar costo, ligar
    OP) no lo piden. `PATCH /:id` ahora **exige `motivo`** y, si no cambia nada de verdad, responde
    `modificado:false` sin escribir ni mover `modificado_en`.
  - **Dinero**: los cambios de `costoUnitario` se quitan del historial sin `costeo.dashboard.ver_financiero`
    (`sinDinero()`), igual que en el listado y el Excel.
  - **Rutas** (`costeo.material.ver`): `GET /costeo/materiales/:id/historial` (la carga + cada cambio, del más
    antiguo al más reciente; la carga la arma el servidor desde el propio ítem), `GET .../historial` (global, con
    filtros de fecha **del cambio**, acción, usuario, OP, planificación e insumo; tope 500 con `truncado`) y
    `GET .../exportar`. El listado devuelve `modificaciones` y `ultimaModificacion` por ítem (un `groupBy`) y el
    filtro de estado gana **`modificados`**.
  - **Pantalla**: pestañas "Ítems" / "Historial de cambios", botón "Historial" por ítem (modal con la línea de
    tiempo), marca "Modificado ×N", botón "Exportar a Excel", y el modal de edición pide el motivo. "Revertir
    entrega" y "Corregir fecha" ahora abren el diálogo con motivo.
  - **Excel** (`materiales-excel.ts`, función pura sobre datos ya resueltos): exporta **lo que se ve con los
    filtros aplicados**, pero con el estado "todos" **incluye los anulados, marcados** (un reporte de control
    tiene que mostrarlos; la página no). Hojas: Resumen (estado, alcance, tiempos, antigüedad de pendientes en
    tramos, y dinero solo con `ver_financiero`) · Por planificador · Por fecha (planificado/cargado/entregado
    cada día, para ver el desfase) · Por estado · Por insumo (único lugar donde se suman cantidades: misma
    unidad) · Por OP · Por salida SAC · Por carga (qué archivo trajo qué) · Por usuario (quién cargó, entregó,
    modificó, anuló) · Detalle · Historial de cambios. Sin fila TOTAL dentro de las tablas (se colaría en
    filtros y tablas dinámicas); los totales viven en Resumen. Tope 20,000 ítems con aviso si corta.
  - **Ligar la OP también deja historial** (`ligarMaterialesPendientes` ahora recibe `idUsuario` y lo anota con
    una sola sentencia CTE: ligado + rastro no se separan), a nombre de quien importó las OP.
  - **Verificado**: API con usuarios desechables ADMIN/BODEGUERO/ANALISTA_COSTOS (motivo faltante → 400, sin
    cambios → `modificado:false`, regla de dueño, entrega/corregir/revertir/anular/congelar con su rastro, el
    bodeguero no ve dinero en el historial ni en el Excel, filtros del historial global); Excel leído de vuelta
    celda por celda (12 × 44.6762 = 536.1144); navegador a 1500, 820 y 390 px sin desborde ni errores de consola.
    Datos y usuarios de prueba borrados; los 52 ítems reales de local quedaron intactos.
  - ⚠️ **Dos tropiezos de proceso, no de código**: (1) enviar acentos con `curl -d` desde Git Bash en Windows
    guarda `�` (bytes ANSI, no UTF-8): la app respeta UTF-8, el problema era la prueba; para probar textos con
    tildes usar el navegador o un archivo UTF-8. (2) Un `eslint --fix` lanzado en segundo plano **reescribió un
    archivo después de mi edición** y revirtió un cambio de tipos en silencio: el watcher de Nest vio el error de
    compilación, **no reinició el proceso** y siguió sirviendo el código viejo. Si la API "no refleja" un cambio,
    mirar la salida del watcher antes de sospechar del código; y nunca editar mientras corre un `--fix`.
  - **Al desplegar**: aplicar la migración nueva (solo toca `costeo`), `prisma generate`, sin permisos nuevos (todo
    cuelga de `costeo.material.ver`). El frontend y la API cambian juntos: el DTO de editar ahora exige `motivo`.

## Reposiciones: seguimiento y flujo de validaciones (2026-11-18, SOLO LOCAL, sin commitear)
Antes una reposición nacía terminada: al guardarla descontaba papel y escribía en Sheets, sin revisión, y lo
cargado solo se veía por OP o en el reporte de costeo (que solo ven roles con `costeo.dashboard.ver`). Ahora pasa por
un flujo secuencial y hay una página propia de seguimiento. Volumen real que condicionó el diseño: **100-200
reposiciones por día** en producción (las crean gabriela y marjorie), así que todo se valida **por lote**.
- **El flujo** (`apps/api/src/modules/costeo-reposiciones/flujo.ts`, ÚNICA fuente de la secuencia; espejo de nombres
  en `apps/web/src/features/costeo-reposiciones/flujo.ts`): 1 creación/corrección (`crear`) → 2 responsable del área
  (`validar_responsable`: Gary/Álvaro/Roger) → 3 calidad (`validar_calidad`) → 4 auditoría (`validar_auditoria`:
  Gaby/Marjorie) → 5 administración (`validar_administracion`: Jacky/Vilma) → 6 autorización de despacho
  (`autorizar`: Yurick/Lissette) → 7 impresión de la requisición (`imprimir_requisicion`) → 8 despacho en bodega
  (`despachar`). Todos `costeo.reposicion.*`. La secuencia va fija en código a propósito (cambiar pasos con
  reposiciones a mitad de camino es ambiguo).
- **Decisiones del usuario**: si un validador no está de acuerdo, **solo "Devolver"** (con motivo) a quien la creó; al
  corregirla vuelve al **paso 2** (las validaciones previas dejan de contar: cambiaron los datos). Basta **cualquiera**
  del paso. Gaby/Marjorie dejan de crear (solo auditan). **El papel se descuenta al AUTORIZAR (paso 6)**, no al crear:
  la reimpresión física se hace después. Tiempo en **corrido**. Correlativo: **los dos** (RQ del ERP + talonario
  opcional, para decidir después). Bodega marca "Despachada" en el ERP. Los creadores ven todo, con "Solo las mías"
  marcado por defecto.
- **Reglas del servidor** (`motivoNoPuedeValidar`, mismas para habilitar el botón y para actuar): solo el paso
  pendiente; **quien la creó no la valida**; **una persona no valida dos pasos de la misma reposición** en el ciclo
  vigente (importa porque ADMIN recibe todos los permisos). Devolver solo en pasos 2-6. Una transacción por
  reposición con `SELECT … FOR UPDATE` (dos validadores simultáneos no pasan dos veces); un lote con fallas
  parciales devuelve `{hechas, fallidas[]}`.
- **Paso 6**: `fn_rollo_en(impresora, now())` → crea el `consumo_papel` (`origen='REPOSICION'`), fija tipo de papel y
  montaje, estado `POR_IMPRIMIR`, y **recién ahí se espeja a Sheets** (`reposiciones-espejo.ts`; FECHA = la de la
  reposición, NRollo = el resuelto al autorizar). Sin rollo montado ahora falla con `motivo: 'SIN_ROLLO_MONTADO'` y la
  cola ofrece reintentar con otra impresora con rollo (el cambio queda en el evento). Por eso crear ya **no** exige
  rollo montado y el selector ofrece todas las impresoras activas; `costeo.reposicion.impresora_sin_rollo` quedó sin uso.
- **Migración `20261117120000_reposicion_flujo_validacion`** (+ rollback):
  - `reposicion.estado` (`EN_VALIDACION · DEVUELTA · POR_IMPRIMIR · POR_DESPACHAR · DESPACHADA · HISTORICA`),
    `paso_pendiente` (2..6 solo en validación) y `estado_desde`, con CHECKs. Anulada sigue siendo `anulado_en`.
  - ⚠️ **Ninguna fila existente se toca con UPDATE**: `ck_reposicion_tipo_regla` es `NOT VALID` y hay filas que lo
    violan (9 en local); un UPDATE lo reevaluaría y abortaría. `estado` entra con `DEFAULT 'HISTORICA'` (ADD COLUMN
    con constante no reescribe) y después el default pasa a `EN_VALIDACION`; `estado_desde` queda NULL en las
    históricas. **Todas las anteriores quedan HISTORICA** (ya consumieron) y no entran al flujo.
  - `ck_reposicion_tipo_regla` reescrita: la REIMPRESION exige tipo de papel solo fuera de `EN_VALIDACION/DEVUELTA`.
  - `costeo.reposicion_evento`: la línea de tiempo y la fuente de las métricas, escrita en la misma transacción.
    `desde` (cuándo quedó pendiente ese paso) y `segundos` GENERATED. Nombre en texto + FK SET NULL (como la bitácora).
  - `costeo.requisicion_reposicion` (1:1): `numero` correlativo **por empresa** (`UNIQUE (id_empresa, numero)`,
    asignado en la primera impresión; reintento ante choque), `impresiones` (≥2 = COPIA), `numero_talonario`
    opcional, despacho. Tabla aparte porque `codigo_repo` (R07) se repite en cada OP y la reposición no lleva empresa.
  - Vistas `v_reposiciones`, `v_reposicion_prendas` y el CTE de `v_ordenes` cuentan solo las autorizadas
    (`POR_IMPRIMIR · POR_DESPACHAR · DESPACHADA · HISTORICA`); nueva `analitica.v_reposicion_tiempos`.
- **Reporte de costeo**: la consulta de reposiciones y `reposicionesAmbiguas` filtran por `ESTADOS_AUTORIZADOS`: una
  pendiente todavía no consumió. El saldo del rollo no cambió (cuenta `consumo_papel`, que nace al autorizar).
- **Anular**: en cualquier estado salvo `DESPACHADA` (los materiales ya salieron); si estaba autorizada, el papel
  vuelve al rollo. HISTORICA se sigue pudiendo anular, como siempre.
- **Página `/costeo/reposiciones/seguimiento`** (sidebar `SR`, `costeo.reposicion.ver`; el ítem `RE` del formulario
  ahora pide `crear`): pestañas **Reposiciones** (filtros por estado/paso/OP/producto/creador/defecto/departamento/
  tipo/fechas/texto, chips por paso, paginación en servidor, Excel, detalle con línea de tiempo y duraciones),
  **Por validar** (una cola por paso que el usuario tiene, lo más viejo primero, selección por lote, Validar/Devolver/
  Autorizar/Imprimir requisiciones/Marcar despachadas) y **Tiempos** (`costeo.reposicion.metricas`: esperando ahora con
  semáforo 24/48 h, promedio/mediana/p90 por paso, por validador, devoluciones por creador, ciclo completo, Excel).
- **Formulario**: ya no imprime al registrar; aviso "Tenés N devueltas"; **modo corrección** `?corregir=<id>` (mismo
  formulario precargado, motivo de la devolución arriba, nota opcional, "Corregir y reenviar"). Imprimir desde ahí solo
  las HISTORICA (layout de siempre); las del flujo, por su requisición.
- **Requisición impresa** (`imprimir.ts`, varias por documento): `RQ-000123` + la reposición, cadena de validaciones,
  COPIA desde la segunda, casilla de talonario y firmas Solicitado/Autorizado/Entregado/Recibido.
- **Roles sembrados** (ajustables en /roles), uno por paso, cada uno con `ver` + su permiso: `REPOSICION_RESPONSABLE`,
  `_CALIDAD`, `_ADMINISTRACION`, `_DESPACHO` (paso 8), `_AUDITORIA` y `_AUTORIZACION` (+ `metricas` y `costeo.rollo.ver`: necesita ver qué
  impresoras tienen rollo). **La impresión de la requisición (paso 7) la hace Auditoría** (decisión del usuario, 2026-11-22: Gaby y
  Marjorie): `REPOSICION_AUDITORIA` trae `imprimir_requisicion`, y `REPOSICION_IMPRESION` (solo `ver` + imprimir) sirve para dárselo a
  cualquier otra persona desde /usuarios. Ni BODEGUERO ni AUTORIZACION lo traen (Autorización sí saca COPIAS: `PERMISOS_COPIA_REQUISICION`).
  ⚠️ **En producción BODEGUERO, OPERADOR_TRANSFERENCIA, ANALISTA_COSTOS y GERENCIA_COSTEO están `personalizado`** (alguien los editó desde
  /roles): el seed NO les toca permisos, así que lo nuevo no les llega solo. Por eso el despacho es un rol aparte (`REPOSICION_DESPACHO`)
  y no va dentro de BODEGUERO, y GERENCIA_COSTEO no recibe `metricas` hasta que se lo den a mano.
- **Verificado**: migración en una base desechable copia de local (con las 9 filas que violan el CHECK), cada CHECK
  probado a propósito, rollback y reaplicación. 45 pruebas por API con 10 usuarios desechables (secuencia, permisos,
  misma persona en dos pasos, devolver/corregir con cambios registrados, autorizar descontando del rollo correcto y
  fallando sin rollo, reasignar impresora, RQ correlativos y COPIA, despacho con talonario, anular, MATERIALES sin
  papel, colas, métricas, Excel, reporte sin pendientes). Navegador a 1500/820/390 px con 4 roles: sin desborde y
  consola limpia (encontró y se corrigieron un `<div>` dentro de `<p>` y 3 consultas al panel de rollos sin permiso).
  Espejo probado en instancia aislada (puerto 4055, ids falsos): crear y pasos 2-5 no escriben; autorizar sí.
  Datos y usuarios de prueba borrados.
- *Tropiezo propio*: la limpieza borró por `username LIKE 'qa\_%'` y se llevó también a `qa_admin`/`qa_cotiz` (ids
  34/35, los de agosto que no se tocan). Se restauraron idénticos (mismo id, hash y roles) desde
  `C:\Users\PETER\backups-erp\local-pre-bi-20261025.dump`. *Lección*: borrar usuarios de prueba por id explícito,
  nunca por patrón.
- **Aviso de pendientes (2026-11-19)**: `GET /costeo/reposiciones/seguimiento/avisos` (dos consultas agregadas:
  la cola del usuario por paso y sus devueltas, cada una con `masReciente` = máximo `estado_desde`). El navegador la
  consulta **cada minuto, también en segundo plano** (`features/costeo-reposiciones/use-avisos.ts`), y
  `avisos.tsx`, montado una vez en el Shell, muestra un toast **sin vencimiento** que se actualiza en el lugar, el
  contador rojo en el menú (SR = su cola, RE = sus devueltas; punto con el panel colapsado) y `(N) Digitexsa ERP`
  en la pestaña. Cerrado, no vuelve hasta que llegue algo **más nuevo** (por `masReciente`, no por el total: si
  validan 2 y llegan 2 el total no cambia). Agrupado a propósito: uno por reposición se silenciaría en un día.
  - **Notificación de Windows**: misma lógica, solo si el ERP no está a la vista y solo en **contexto seguro**. En
    `http://192.168.2.13` no existe (`isSecureContext` falso) y ni se ofrece; en localhost y con HTTPS el toast trae
    "Avisarme también con notificaciones de Windows". Sin push del servidor: con la pestaña cerrada no llega.
  - El cierre por inactividad la apaga (sin sesión no hay consulta): para los roles de validación conviene subirlo
    en `/roles`.
  - Verificado en navegador con dos usuarios desechables: toast al entrar, no se va solo, cerrado no reaparece,
    reaparece al llegar una nueva (53 s), notificación simulada sin foco con su `tag`, título, contador, "Ir a
    validar" abre la cola, y el creador ve sus devueltas; sin desborde a 390 px y consola limpia. Datos borrados.
  - **HTTPS en curso** para habilitar la notificación de Windows: subdominio `lan.digitexsa.com` delegado desde
    GoDaddy (el DNS del dominio está ahí, `domaincontrol.com`) a Route 53, comodín `*.lan.digitexsa.com` con
    `certbot-dns-route53` (DNS-01, sin abrir puertos). Nombres `erp.lan` y `bi.lan`. Fases A (AWS/GoDaddy/Certbot)
    → B (443 en paralelo, Superset a `bi.lan`) → C (corte, `COOKIE_SECURE=true`) → D (HSTS). **Antes del corte**, el
    registro también en el DNS local de UniFi: con solo DNS público, sin internet la planta no entraría al ERP.
    - **Avance 2026-11-19**: zona `lan.digitexsa.com` creada en Route 53 con A `erp`/`bi` → 192.168.2.13 (TTL 300),
      política IAM `certbot-lan-digitexsa` (solo TXT `_acme-challenge` de esa zona) y usuario `certbot-erp`, y los 4 NS en
      GoDaddy. Verificado: el DNS de Intelcom delega y **devuelve la IP privada** (no la bloquea), y
      `http://erp.lan.digitexsa.com/erp/` ya carga el ERP desde la red (catch-all del puerto 80). Costo: ~USD 0.50/mes.
    - **Fase A y B hechas (2026-11-20/22), el corte (C) NO**. Certificado comodín `*.lan.digitexsa.com` emitido
      (vence 2027-02-18; `snap.certbot.renew.timer` + hook `reload-nginx.sh`; llave de AWS en `/root/.aws`, solo TXT
      `_acme-challenge`). Nginx: archivo `erpapp-ssl` (ejemplo en `infra/nginx/erpapp-ssl.conf.example`) con `erp.lan` y
      `bi.lan` en 443, **el puerto 80 no se tocó**. ⚠️ **El nombre del archivo importa**: Nginx carga `sites-enabled` en
      orden alfabético y el primer server de un puerto es el default; `digitexsa-helpdesk-ssl` va primero y además lleva
      `default_server` explícito, para que `https://192.168.2.13` siga siendo el helpdesk. RRHH (8081) y helpdesk no se
      tocaron. Respaldo: `/root/nginx.bak-20261120` y `~/backups/https-fase-b-20261120/` (con `aplicar.sh`).
      - **Superset** (`superset_config.py`, variables `ERP_ORIGENES` y `SUPERSET_HTTPS_PROXY=1` en `superset.env`): acepta
        una LISTA de orígenes (`http://192.168.2.13` y `https://erp.lan.digitexsa.com`) en frame-ancestors, CORS y en
        `embedded_dashboards.allow_domain_list` (columna de la base de Superset; los 6 tableros), ProxyFix y cookies
        `SameSite=None; Secure` (mientras el ERP se use por HTTP, `192.168.2.13` y `bi.lan` son sitios distintos y una
        cookie Lax no viaja en el iframe). La API usa `SUPERSET_PUBLIC_URL=https://bi.lan.digitexsa.com`. Verificado con
        curl: Referer del ERP por HTTPS y por HTTP → 200, Referer ajeno → 403, cookie `Secure; SameSite=None`.
        **Falta probar en navegador** los Dashboards por las dos direcciones (el caso crítico es página HTTP + tablero HTTPS).
      - ✅ **Decisión del usuario (2026-11-23): NO hay corte (C). El acceso por IP (`http://192.168.2.13/erp`) queda como
        respaldo PERMANENTE** y no se fuerza la redirección del 80 a HTTPS. Motivo medido: una PC de la red `192.168.1.0/24`
        (IP fija `192.168.1.97`, gateway `192.168.1.250`) usa **DNS públicos `8.8.8.8`/`8.8.4.4`**, no el del UCG: los registros
        locales de UniFi no los ve y resuelve `erp.lan` por el registro de Route 53, o sea **depende de Internet**. Forzar el
        corte la dejaría sin ERP si cae Internet. Consecuencias: **`COOKIE_SECURE` se queda en `false`** (con `true` el login
        por IP dejaría de funcionar); el correo a los usuarios dice "respaldo" y no "dejará de funcionar". Ya hechos: el
        `client_max_body_size 20m` del puerto 80 (413 → 401 verificado) y `bi.lan` abierto a `192.168.1.0/24`.
        **Falta (del usuario, en UniFi)**: registros A `erp.lan.digitexsa.com` y `bi.lan.digitexsa.com` → `192.168.2.13` en
        Policy Engine → Policy Table → DNS, para que la red `192.168.2.0/24` resuelva sin Internet. Para `192.168.1.0/24`
        solo sirve un DNS local en esas PCs o una entrada en `hosts` (opcional). Lo de abajo describe el plan original de corte,
        ya descartado.
      - ⚠️ **Antes del corte (C)**: (1) el `ufw` del 443 ya admite `192.168.2.0/24` y `192.168.1.0/24` (el tráfico real viene de
        las dos; **`192.168.1.1` es la VPN** — confirmado el 2026-11-22: todo el tráfico por VPN llega a Nginx con esa única IP,
        y su ERP por HTTPS carga bien. **Actualización 2026-11-22: `bi.lan` ya admite `192.168.1.0/24`** (línea `allow` en `erpapp-ssl`; verificado por VPN: `/health` y la página incrustada dan 200). El helpdesk sigue en 403 por VPN a propósito. Lo que sigue: antes de esa actualización, por VPN el helpdesk y `bi.lan` daban 403 **a propósito** (`allow 192.168.2.0/24; deny all`;
        antes el 8088 estaba cerrado igual por `ufw`): quien pruebe los Dashboards por VPN verá el tablero vacío/403. Abrirlo
        es agregar `allow 192.168.1.0/24;` al bloque `bi.lan` de `erpapp-ssl`); (2) registro local en el DNS de UniFi
        (sin internet, con solo DNS público la planta no resolvería `erp.lan`); (3) `COOKIE_SECURE=true` + redirección del 80
        + cerrar el 8088; todos vuelven a iniciar sesión una vez; (4) `client_max_body_size 20m` en el bloque del puerto 80
        (hoy usa el 1 MB por defecto y un import grande daría 413; el bloque HTTPS ya lo trae).
- ✅ **Desplegado en producción el 2026-11-22 (`a0d634c`)**, junto con `e731a59` (infra HTTPS). Respaldo previo de
  `core`+`costeo`+`analitica` en `~/backups/reposiciones-flujo-antes-20261122-092904.sql`. La migración se había
  ensayado antes sobre una copia de producción (las 7,821 reposiciones quedaron `HISTORICA`). `deploy.sh` llegó a
  "Listo", el seed corrió aparte y la API arrancó con **171 rutas**, todas declarando su acceso.
  - **Usuarios creados** con una contraseña inicial provisoria que **hay que cambiar desde `/usuarios`**: gary, alvaro,
    roger (responsable), rosalinda (calidad), vilma (administración), vanesa (`OPERADOR_TRANSFERENCIA`, ahora la ÚNICA
    que crea). Asignaciones: gabriela y marjorie → `REPOSICION_AUDITORIA` (y se les **desactivó**
    `OPERADOR_TRANSFERENCIA`, reversible con `activo = true`); jaqueline → `REPOSICION_ADMINISTRACION`; yurick →
    `REPOSICION_AUTORIZACION`; erick y luismox → `REPOSICION_DESPACHO`. Lissette no estaba en la lista y **no se
    tocó**. El script fue idempotente (2ª corrida sin cambios).
  - Verificado: login real de gary, rosalinda y vanesa con los permisos esperados en el token. No se creó ninguna
    reposición (escribiría en los Sheets reales al autorizarse).
  - **Ajustes posteriores (2026-11-22, por SQL con rastro en la bitácora)**: lissette recibió `REPOSICION_AUTORIZACION`
    (autoriza junto con yurick); los 7 roles `REPOSICION_*` quedaron con **180 min** de inactividad (en vez de los 15 por
    defecto, para que los validadores sigan recibiendo avisos); GERENCIA_COSTEO recibió `costeo.reposicion.metricas`
    (sigue `personalizado`). Idempotente.
  - **Pendiente**: que todos cierren sesión y vuelvan a entrar y cambiar la contraseña provisoria de los 6 usuarios nuevos
    desde `/usuarios`.

- **Modo transitorio "sin validaciones" (2026-11-23, desplegado el mismo día).** Tras el despliegue del flujo,
  el equipo aún no estaba capacitado y la regla "quien crea no valida / nadie valida dos pasos" dejaba trabadas las
  reposiciones (caso `26OP035797-R01`: la creó Gabriela y el paso 2 lo validó el administrador). Las reglas son
  intencionales, así que la salida es un interruptor, no relajarlas.
  - **Interruptor por empresa**: `core.empresas.reposiciones_con_validacion` (default `true`), migración
    `20261124120000_reposicion_modo_sin_validacion` (+ rollback). Se cambia desde la casilla de Seguimiento de
    reposiciones, con confirmación; permiso nuevo `costeo.reposicion.configurar` (solo ADMIN vía `PERMISOS_COSTEO`;
    hay que correr el seed y volver a entrar).
  - **Prendido, `crear()` autoriza al registrar**: usa `autorizarEnTx()` (la misma lógica del paso 6, extraída y
    compartida), descuenta el papel del rollo montado en la fecha de la reposición, queda `HISTORICA` (se imprime con
    el formato de siempre, anular devuelve el papel, las vistas la cuentan) y se espeja a Sheets. Sin el permiso
    `impresora_sin_rollo` exige rollo montado AHORA, como antes del flujo.
  - **Lo que quedó esperando validación** se libera con `POST /autorizar-directo` (botón "Autorizar sin validación";
    solo con el modo prendido, una transacción por reposición, pide `costeo.reposicion.crear`).
  - **Rastro**: evento `SIN_VALIDACION` (paso 6) además de `CREAR`; las métricas filtran por `VALIDAR`, así que no
    se contaminan. La fila lleva `sinValidacion` y la pantalla dice "Sin validaciones". Se distingue de una
    `HISTORICA` anterior al flujo porque esta tiene evento `CREAR`.
  - **Apagarlo** devuelve lo nuevo al flujo; lo ya autorizado queda como está.

## Reposiciones: cortes, semáforo en minutos y entrega al solicitante (2026-11-25, SOLO LOCAL, sin commitear)
La planta trabaja por **cortes** (07:00, 09:00, 11:00, 14:00, 16:30, lunes a viernes): entre un corte y el siguiente se
recopila y se validan los pasos 2 a 5; a la hora del corte se autoriza, se imprime y bodega tiene ~30 min. Lo creado
después del último corte (turno nocturno incluido) va al primero del siguiente día hábil. El semáforo fijo de 24/48 h
medido "desde el último paso" no servía: con cortes cada 2 h una reposición "espera" casi 2 h **por diseño**.
- **El reloj arranca en el corte, no en la creación.** `reposicion.corte_en` (congelado al crear: cambiar los horarios no
  mueve lo ya creado, y corregir una devuelta conserva su corte). `siguienteCorte()` en `common/cortes-reposicion.ts` (con
  spec, 20 casos): primer corte **estrictamente posterior** (a las 09:00:00 va al de las 11:00); la misma regla vive en SQL en
  la migración para rellenar lo ya creado y las dos tienen que decir lo mismo.
- **Un solo semáforo, tres fases** (`semaforoReposicion()`): *recolección* (creación → corte, sin color: esperar es lo
  esperado) → *proceso del corte* (corte → bodega marca "lista", **verde < 45 min · amarillo < 60 · rojo desde ahí**, y se
  congela al marcar lista) → *espera del solicitante* (lista → entrega; roja pasada la tolerancia de 15 min y **a cargo de
  quien debe recoger, no de bodega**). El servidor calcula el color y la pantalla solo lo pinta: ya no hay números de
  semáforo en el frontend (`HORAS_AMARILLO/ROJO` se eliminaron de los dos lados).
- **Configurable por empresa** (`costeo.reposicion_corte`, `costeo.reposicion_configuracion`, permiso existente
  `costeo.reposicion.configurar`): botón "Configurar cortes y semáforo" en Seguimiento. Cortes con hora y días de la semana, sin
  límite; `PUT configuracion/cortes` recibe el **conjunto completo**, no un delta. Minutos con CHECK `0 < verde < amarillo ≤ 1440`.
  Sin fila de configuración el código usa los mismos valores por defecto.
- **Despacho en dos pasos**: paso 8 "Preparación en bodega" (`POST requisiciones/preparar`, estado nuevo **`POR_RECOGER`**,
  evento `PREPARAR`) y paso 9 "Entrega al solicitante" (`POST requisiciones/entregar`, evento `DESPACHAR` ahora en el paso 9, con
  "Recibido por" opcional). Entregar también vale desde `POR_DESPACHAR` (la persona ya está en bodega): deja lista y entregada en el
  mismo instante, sin espera que medir. `POR_RECOGER` cuenta como autorizada en las vistas y en `ESTADOS_AUTORIZADOS`; sin eso
  desaparecería del consumo. `POST requisiciones/despachar` ya no existe.
- **Aviso al solicitante**: canal nuevo `porRecoger` en `GET seguimiento/avisos` para el creador **y quien validó el paso 2** (su
  encargado de área). A bodega **no** le avisa lo que ella misma dejó lista. Misma mecánica de toast + contador + notificación de
  Windows. El contador SR del menú suma esto.
- **Métricas por corte**: tablas "Cumplimiento por corte" (verde/amarillo/rojo, % verde, corte→lista, y el reparto por responsable:
  autorización desde la hora del corte, bodega, solicitante) y "Validaciones listas para el corte" (pasos 2-5: si estaban hechas
  **para la hora del corte**, no cuánto tardaron en crudo, que castiga a quien recibe lo creado de noche). El paso 9 **no se
  atribuye por usuario**: su tiempo es la espera del solicitante, no de quien marcó la entrega. Excel: hojas "Por corte" y
  "Atraso al corte" más columnas Corte/Semáforo.
- **Las dos rutas conviven**: permiso nuevo **`costeo.reposicion.sin_validacion`** (rol sembrado `REPOSICION_SIN_VALIDACION`, aditivo:
  se le agrega a la persona junto a su rol de creación). Quien lo tiene registra y se autoriza en el acto (mismo camino del modo
  transitorio: `HISTORICA`, evento `SIN_VALIDACION`, sin corte ni semáforo); el resto sigue el flujo. El interruptor de la empresa
  sigue siendo un tope general. ⚠️ **El permiso NO está en `PERMISOS_COSTEO` a propósito**: ADMIN y ADMIN_IT_COSTEO lo recibirían y
  sus reposiciones saltarían el flujo en silencio. Filtro "Ruta: con/sin validaciones" en el listado.
- Migración `20261125120000_reposicion_cortes_semaforo` (+ rollback), **probada en una copia de la base local** con filas en el flujo
  (bordes: 09:00:00 → 11:00; viernes 17:00 y sábado → lunes 07:00), aplicar, rollback y reaplicar. Los `DESPACHAR` de antes pasan al
  paso 9 con 0 s y se les agrega su `PREPARAR` (paso 8) con el tiempo original: el tiempo de bodega no se pierde. Ninguna fila
  HISTORICA se toca con UPDATE (el CHECK `NOT VALID` lo reevaluaría); el backfill de `corte_en` solo alcanza lo que está en el flujo.
- **Verificado**: 77 comprobaciones por API con 9 usuarios desechables (orden del flujo, permisos, avisos a quién sí y a quién no,
  configuración y sus rechazos, semáforo recalculado al cambiar minutos, ruta por persona, filtros, métricas, Excel leído de
  vuelta) y 38 en navegador a 1500 y 390 px (sin desborde, consola limpia). Datos y usuarios de prueba borrados por id; el espejo
  a Sheets de DIGITEXSA se apagó durante las pruebas y **se restauró a `true`**.
- ⚠️ **Al desplegar**: respaldo de `costeo` y `core`; correr el seed (permiso y rol nuevos) y **todos vuelven a entrar** para que el
  permiso llegue al token; antes, `SELECT` sobre producción de filas con `estado <> 'HISTORICA'` que violen `ck_reposicion_tipo_regla`
  (el backfill de `corte_en` las actualiza y abortaría). **Mientras el modo transitorio siga prendido en producción nada de esto se
  mide**: esas reposiciones nacen `HISTORICA`. Quien quiera la excepción por persona debe apagar el modo general.
- **Pendiente / no incluido**: feriados (un feriado entre semana asigna lo creado a un corte que nadie atiende); aviso al solicitante
  solo llega con el ERP abierto (no hay push al teléfono); un margen de "cierre X min antes del corte" (una reposición creada a las
  8:58 casi no da tiempo a validar: el semáforo lo va a mostrar); que las reposiciones por excepción también pasen por bodega con corte.

## Reposiciones: varios defectos, prendas por ítem e impresora asignada por el equipo de impresión (2026-11-30, desplegado el 2026-12-03)
Tres cambios pedidos tras ver la OP `26OP029515` (4 ítems, y el formulario ofrecía 3).
- **Varios defectos por reposición** (`costeo.reposicion_defecto`, 1..N; el DTO solo pone un tope defensivo de 50, no hay tope de
  negocio). Cada defecto lleva su departamento, responsable, yardas de papel/tela y **sus propias prendas**. Las columnas de
  `costeo.reposicion` las escribe el servidor: `yardas_papel`/`yardas_tela` = **suma** de los defectos y `id_defecto`/`id_departamento`/
  `id_empleado` = los del defecto 1 ("principal"), así el rollo, las vistas y el reporte siguen funcionando sin cambios.
- **Prendas por ÍTEM, no por producto**: `prendasDisponiblesDeOrden` agrupaba por producto y por eso salían 3 (el mismo producto está
  en dos ítems: `-2` y `-4`). Ahora `siguienteNumero` devuelve `itemsDisponibles` (uno por línea de producción) y `reposicion_prenda`
  guarda `id_linea_produccion` + `id_reposicion_defecto`. En MATERIALES las prendas son **opcionales** (reponer una etiqueta no
  reemplaza la prenda); en REIMPRESION cada defecto exige prendas si la OP tiene ítems. Las prendas históricas cuyo producto está en
  varios ítems quedan con ítem NULL ("no determinado"): no se inventa cuál.
- **La impresora la asigna el equipo de impresión, no quien crea** (permiso `costeo.reposicion.asignar_impresora`: ADMIN,
  ADMIN_IT_COSTEO, OPERADOR_IMPRESION y DISENO de fábrica, más el rol aditivo `REPOSICION_ASIGNA_IMPRESORA`). El flujo de validaciones
  **nunca los espera**: `autorizarEnTx` autoriza igual y deja `reposicion.descuento_pendiente = true`. El papel sale del rollo cuando
  hay **autorización E impresora, lo que pase último** (`descontarEnTx`, resuelve `fn_rollo_en(impresora, now())` AHORA; la fecha de la
  reposición ya no decide el rollo). Asignar sin rollo montado da 409 (`SIN_ROLLO_MONTADO`) y no asigna; reasignar es posible mientras
  no se haya descontado (después hay que anular). El Sheets "Registro" se escribe **al descontar**, una fila por defecto (mismo No.
  REPO, su depto/responsable/defecto/yardas; comentario solo en la primera) y "Datos" una fila con el total.
- Cola "Por asignar impresora" (`GET seguimiento?porAsignar=true`, que **ignora el filtro de estado por defecto** porque incluye HISTORICA
  del modo sin validaciones con el papel pendiente): reposiciones REIMPRESION con papel, sin montaje y con `descuento_pendiente` o sin
  impresora y todavía en validación. `POST asignar-impresora` recibe un lote `[{idReposicion, idImpresora}]`. Evento `ASIGNAR_IMPRESORA`,
  **paso 10** (paralelo a la secuencia, no entra al semáforo). Aviso al equipo: canal `porAsignarImpresora` en `seguimiento/avisos`
  (toast + contador SR + notificación de Windows, mismo mecanismo).
- ⚠️ Bug que encontré solo con el navegador: la pestaña "Por validar" no aparecía para el equipo de impresión porque `validaAlgo` no
  contaba su permiso (y `use-avisos` tampoco: no consultaba los avisos).
- Migración `20261130120000_reposicion_defectos_items_impresion` (+ rollback): backfill de un defecto por reposición existente
  (sin UPDATE sobre `reposicion`: `ck_reposicion_tipo_regla` es `NOT VALID` y lo reevaluaría), `ck_reposicion_tipo_regla` relajado
  (impresora/tipo de papel solo se exigen cuando ya hay montaje), CHECK de paso 1..10, vistas `analitica.v_reposicion_prendas` (gana `item`)
  y nueva `analitica.v_reposicion_defectos`. Probada en una base desechable (aplicar, sondas, rollback, reaplicar).
- Reporte de costeo y Excel: hoja "Defectos de reposiciones" (una fila por defecto, suma igual al total), "Prendas repuestas" con Item
  y defecto/departamento propios, detalle con defectos juntos. El Consolidado no cambia (repetir por defecto duplicaría yardas).
- **Verificado**: 43 pruebas de API + 10 de la ruta sin validación/reporte/Excel con usuarios desechables (instancia aislada, puerto 4055
  con ids de Sheets falsos); Excel leído de vuelta; formulario a 1500/820/390 px (4 ítems, sin selector de impresora, cero desborde) y cola
  de impresión a los tres anchos. Datos y usuarios de prueba borrados por id.
- ⚠️ **Al desplegar**: respaldo de `costeo`, `core` y `analitica`; `deploy.sh`; seed por separado (permisos y roles nuevos); todos vuelven a entrar.
  **Quién asigna la impresora (decisión 2026-12-01)**: ya NO se le da a OPERADOR_IMPRESION ni a DISENO (medido en producción: no son
  `personalizado`, así que el seed les habría dado el permiso y los avisos habrían llegado a los 7 operarios y a Lissette ~90 veces al día).
  El permiso queda solo en ADMIN/ADMIN_IT (actúan, sin avisos) y en el rol aditivo `REPOSICION_ASIGNA_IMPRESORA`: **asignárselo desde
  /usuarios a `edson` y a una persona de respaldo** (los administradores pueden sumar o quitar gente después). `edson` ya existe en
  producción con OPERADOR_IMPRESION en las dos empresas. Si nadie lo tiene, el papel de las reposiciones no se descuenta ni se espeja a Sheets.
  Los gráficos de Superset "por defecto" hay que pasarlos a mano a `v_reposicion_defectos`
  (`construir-tableros` no toca tableros existentes). Si algún gráfico de Data Studio **cuenta filas** de "Registro" como número de
  reposiciones, va a contar defectos: usar distintos No. REPO + ORDEN. Mientras el modo "sin validaciones" siga prendido, el papel y la fila
  en Sheets esperan a que el equipo asigne la impresora. En producción sigue trabada `26OP035797-R01` (gabriela, paso 3, desde el 23/11): se
  libera con "Autorizar sin validación".

### Avisos solo para quien participa: casilla "Recibe avisos" por rol (2026-12-01, desplegado el 2026-12-03)
El aviso de reposiciones (toast sin vencimiento, contador SR del menú, notificación de Windows) seguía al PERMISO: ADMIN tiene los permisos de
todos los pasos, así que cualquier administrador recibía la cola entera (caso real: Lissette, ADMIN + `REPOSICION_AUTORIZACION`, veía los pasos 2 a 9).
Se separa **"puede hacerlo" (permiso, sin cambios) de "le toca hacerlo" (aviso)**.
- Columna `core.roles.recibe_avisos` (default `true`; migración `20261201120000_rol_recibe_avisos` + rollback; ADMIN y ADMIN_IT_COSTEO quedan en
  `false`). `PATCH /roles/:id/avisos` (`plataforma.roles.administrar`), guarda al instante desde la casilla de /roles; **no marca el rol como
  `personalizado`** y se puede editar también en ADMIN (mismo criterio que los minutos de inactividad).
- `reposiciones-seguimiento.service.ts:avisos()` calcula el aviso solo con los permisos de **asignaciones activas en esa empresa, de roles con
  `recibe_avisos = true`** (`permisosQueAvisan()`), leídos de la base y cruzados con los del token. Por eso apagar o prender la casilla **aplica
  al minuto, sin volver a entrar**. `devueltas` y `porRecoger` no cambian (son por participación). **Lo que cada uno puede hacer no cambia**:
  el listado, "Por validar" y los botones siguen al permiso; un ADMIN sin avisos igual abre las colas y actúa.
- Una persona con ADMIN + un rol de proceso recibe solo los avisos de ese rol de proceso. El control es por rol, no por persona: para silenciar a
  una sola persona se le quita el rol.
- Seed: `ROLES_SIN_AVISOS` fija el valor solo al CREAR el rol (después manda /roles). Se quitó `asignar_impresora` (y `reposicion.ver`, que el
  cambio sin commitear les había agregado) de OPERADOR_IMPRESION y DISENO.
- Defecto previo corregido de paso en `/roles` a 390 px: la columna del grid era implícita (`auto`) y nombres largos como "Reposiciones —
  Auditoría (paso 4) e impresión de requisiciones" (457 px) la ensanchaban a 498 px sin que `truncate` pudiera recortar; ahora `grid-cols-1`.
- **Verificado**: migración y rollback en una base desechable (aplicar, rollback, reaplicar); con 5 usuarios desechables (borrados por id) — ADMIN
  puro: avisos en 0 y la cola visible con 2 filas y permiso para asignar; ADMIN + responsable: solo el paso 2 (no el 3); responsable: paso 2;
  OPERADOR_IMPRESION solo: 403 en avisos, seguimiento y asignar; con el rol aditivo: aviso de asignar impresora; prender la casilla de ADMIN
  y consultar sin re-login mostró p2+p3 y apagarla volvió a 0; PATCH sin token 401, valor no booleano 400, rol inexistente 404, sin permiso 403.
  Navegador a 1500/820/390 px con consola limpia y sin desborde. 53 pruebas unitarias.
- **Lo que queda abierto**: los avisos de **otros** flujos futuros (Inventario, Compras) deberán usar el mismo criterio (`recibe_avisos`);
  hoy solo reposiciones tiene avisos.

### Planta de origen de la reposición: DT1 / DT2 (2026-12-02, desplegado el 2026-12-03)
Las reposiciones salen de **dos plantas/edificios** (Digitexsa 1 y Digitexsa 2) y hace falta registrar de cuál. Decisiones del usuario: son
lugares físicos, **una reposición es de UNA sola** (campo en la cabecera, no por defecto) y las anteriores quedan **"Sin área"**.
- ⚠️ **No es el departamento.** `departamento` responde "en qué proceso se originó el defecto" (Transferencia, Confección, Corte Láser…); el área
  responde "de qué planta salió". Meter DT1/DT2 como departamentos habría mezclado las dos preguntas y roto las estadísticas por departamento.
- **No se podía deducir de lo que ya se captura** (medido en producción, últimos 60 días, 5,151 reposiciones): las 5,124 con impresora son todas
  del grupo `MS_DT`, 2,317 (45 %) no tienen calandra, y Gabriela y Marjorie crean casi lo mismo (2,424 / 2,644), así que tampoco se saca de quien
  la crea. Por eso se captura, y **las anteriores no se rellenan** (inventar el dato sería peor que decir "Sin área").
- **Modelo** (migración `20261202120000_reposicion_area` + rollback): catálogo `costeo.area_reposicion` **por empresa** (no un CHECK: una tercera
  planta no exige desplegar) y `reposicion.id_area` NULL con FK `RESTRICT` (un área usada no se borra, se retira con `activo = false`) e índice
  parcial. Las dos áreas se siembran **en la migración** (el seed no corre solo) **y en el seed** (base nueva), con `update: {}`: el seed no
  reactiva un área retirada ni pisa un nombre editado (probado). Agregar una columna NULL no reevalúa `ck_reposicion_tipo_regla` (NOT VALID).
- **Regla del servidor** (`resolverArea()` en `costeo-reposiciones.service.ts`, usada por `crear()` y `corregir()` a través de `camposFormulario`):
  empresa **sin áreas activas** (Digitalpro) → el campo no aplica y se **ignora** lo que mande el cliente (no se guarda un área ajena); empresa
  **con áreas** → es **obligatoria** y tiene que ser de esa empresa y estar activa. La obligatoriedad vive en el servicio y no en el DTO porque
  depende de la empresa. **Corregir también la exige**: una devuelta anterior al campo debe elegirla al corregirla.
- **Dónde se ve**: formulario (dos botones grandes DT1/DT2 arriba de "Datos de la reposición", **sin valor por defecto** —uno precargado se deja
  pasar sin mirar— y vacío otra vez tras "Registrar y capturar otra"; anillo rojo y foco si falta, precarga al corregir), seguimiento (insignia
  junto al código, filtro "Planta" con la opción **"Sin área (anteriores)"**, detalle), Excel del seguimiento (columna "Área" en Detalle y
  Defectos, con **"Sin área" escrito** y no una celda vacía: en una tabla dinámica agrupa), requisición impresa (le dice a bodega adónde entregar),
  y la línea de tiempo (corregir registra "Área: Digitexsa 2 → Digitexsa 1").
- **Google Sheets**: columna **Q "AREA"** (el código, DT1/DT2) **al final de "Registro"**, como la P "Comentario": no corre ninguna columna que ya
  lean los Dashboards. Va en **cada fila** (una por defecto) porque el área es de la reposición, así que **los gráficos deben contar por No. REPO
  distinto**, igual que con los defectos. "Datos" no la lleva. ⚠️ **El encabezado "AREA" hay que ponerlo a mano en la columna Q de la hoja.**
- **Analítica**: columna `area` **al final** de `v_reposiciones`, `v_reposicion_defectos`, `v_reposicion_prendas` y `v_reposicion_tiempos`
  (CREATE OR REPLACE solo agrega al final, así los tableros existentes siguen). Verificado con diff contra las definiciones vivas: solo cambian la
  columna y el JOIN. Los datasets de Superset necesitan `PUT /api/v1/dataset/<id>/refresh` para ver la columna.
- **Fuera de este cambio, a propósito**: el reporte de consumo por OP y su Consolidado (el área es de la reposición, no de la orden), repartir la
  validación por área (cada responsable vería solo las suyas), métricas y semáforo por área, y cortes distintos por planta. El campo ya lo habilita.
- **Verificado**: migración en una base desechable (aplicar → vistas idénticas salvo `area` → sondas que rechazan un código en minúsculas, uno
  duplicado y un id inexistente → rollback que deja las 4 vistas **idénticas** a las originales y conserva `bi_lector` → reaplicar). 22 pruebas por
  API con 3 usuarios desechables: sin área 400, inexistente 400, no numérica 400, DT2 201, filtros por área / "sin área", devolver y **corregir
  cambiando a DT1** (sin área 400), el evento de corrección, el Excel leído de vuelta, CASTA sin áreas (lista vacía, crea sin área, y un área ajena se
  ignora). Retirar DT2 la quita de la lista y la rechaza; un área en uso no se borra; las vistas la exponen. 3 pruebas nuevas del espejo (columna Q,
  repetida por defecto, vacía sin área). Navegador a 1500/820/390 px: botones, validación visual, precarga al corregir, filtro e insignia, sin desborde
  y consola limpia. Datos y usuarios de prueba borrados por id.
- ✅ **Desplegado en producción el 2026-12-03 (~21:45, `1938daa`), junto con `032afe7`** (varios defectos, prendas por ítem, impresora asignada y avisos
  por rol): comparten formulario, DTO y espejo, así que salieron en un solo despliegue. Se hizo de noche, sin nadie registrando (0 reposiciones y 0
  sesiones nuevas en los 30 min previos) y con la instrucción a planta de no crear reposiciones durante la ventana. Respaldo previo de `core`, `costeo` y
  `analitica` en `~/backups/reposiciones-antes-DT-20261203-214104.sql` (34 MB). Las 3 migraciones (`20261130…`, `20261201…`, `20261202…`) corrieron en
  segundos y el seed se corrió aparte: ADMIN y ADMIN_IT_COSTEO ganaron `asignar_impresora` (+1 cada uno), nació el rol `REPOSICION_ASIGNA_IMPRESORA`
  (3 permisos) y ningún otro rol cambió de permisos. Verificado en la base: 8,870 reposiciones = 8,870 defectos (uno por reposición, backfill sin
  pérdidas), 5,857 prendas intactas (1,971 históricas sin ítem, por ambigüedad), todas siguen `HISTORICA`, 0 con descuento pendiente, áreas DT1/DT2
  creadas en Digitexsa, y `bi_lector` con acceso a las 4 vistas de reposiciones (con la columna `area`). La API arrancó con 183 rutas, todas declarando su
  acceso.
  **Pendiente tras el despliegue (de personas, no de código)**: poner el encabezado "AREA" en la columna Q de "Registro"; asignar el rol
  `REPOSICION_ASIGNA_IMPRESORA` a `edson` y a una persona de respaldo desde /usuarios (**mientras nadie lo tenga, el papel de las reposiciones nuevas no se
  descuenta del rollo ni llega a Sheets**); refrescar los datasets de Superset y pasar a mano los gráficos "por defecto" a `v_reposicion_defectos`; que
  quien tenga el formulario abierto lo recargue (el contrato cambió: lista de defectos y prendas por ítem, una pestaña vieja recibe 400 al registrar); y
  que todos cierren sesión y vuelvan a entrar para recibir los permisos nuevos. El papel sale del rollo montado **al asignar**, no en la fecha de la
  reposición: conviene asignar dentro del mismo turno.

### Informe de consumo de papel en Excel, desde Inventario de rollos (2026-12-03, desplegado SIN reposiciones)
Botón **"Exportar consumo a Excel"** en la pestaña Inventario de Gestión de Rollos: modal de filtros y descarga de un libro de 8
hojas. Permiso nuevo **`costeo.rollo.exportar`** (en `PERMISOS_COSTEO`: lo reciben ADMIN y ADMIN_IT_COSTEO; a cualquier otra persona o rol
se le abre desde /roles). El botón también pide `costeo.rollo.ver` (vive en esa pestaña). ⚠️ Correr el seed y que vuelvan a entrar.
- **Rutas** (antes de `@Get(':id')`): `GET /costeo/rollos/exportar-consumo` y `.../opciones` (tipos de papel, impresoras y quienes han
  montado/desmontado: las trae el propio informe porque quien exporta puede no tener `/usuarios`). Código en `costeo-rollos/`:
  `consumo-rollos-reporte.service.ts` (consultas), `consumo-rollos-calculo.ts` (+ spec, reglas puras), `consumo-rollos-excel.ts` (hojas) y
  `common/excel-hojas.ts` (helpers compartidos nuevos; los Excel de materiales y reposiciones siguen con su propia copia).
- **Hojas**: Resumen · Por montaje · Por rollo · Por tipo de papel · Por impresora · Por día · Por operario · Detalle de consumo.
  **Filtros**: fechas (de impresión), tipo de papel, impresora, tipo de consumo, quién montó, quién desmontó, abierto/cerrado, estado del
  rollo hoy, solo cambios de turno, incluir anulados en el detalle.
- **Dos clases de filtro**: los del CONSUMO (fechas, impresora, tipo, origen) y los del MONTAJE (quién montó/desmontó, situación, estado del
  rollo, cambio de turno; al usar uno, el consumo exportado es solo el de esos montajes). Con rango, un montaje entra si **estuvo en la
  impresora** en algún momento de él; sus columnas de consumo son de **toda su vida** y "Consumo dentro del rango" separa lo del período.
- **Yardas = los cuatro conceptos** (impresión, enguiamiento, papel en blanco, reposiciones), la misma suma de `consumoPorMontajeIds()`:
  verificado que Σ del informe == `inventario.resumen.yardasConsumidas`. Lo anulado nunca suma.
- **"Yd al montar"** = iniciales − consumo de los montajes ANTERIORES del mismo rollo, en orden cronológico (`detalleMontaje()` resta el de
  TODOS los demás, incluso los posteriores: subestima para rollos montados varias veces; no se tocó). **Diferencia montado vs desmontado** =
  `yd al montar − yd finales guardadas`; la columna "Diferencia: cierre vs consumo registrado hoy" es la de auditoría. ⚠️ **No es cero en los
  montajes anteriores al 06/10/2026** (las yardas finales se digitaban a mano) **ni** cuando se anuló consumo después de cerrar: la alerta
  dice las dos causas porque desde afuera no se distinguen (en local salen 4 montajes marcados).
- **Dinero** (costo Q/yd y valores) solo con `costeo.dashboard.ver_financiero`; sin él las columnas **ni existen**. Verificado que sin el
  permiso no queda ningún encabezado con "Costo" o "Valor" y que las yardas son idénticas.
- **Planta compartida**: el papel de un rollo cuenta completo sea de la empresa que sea, pero el detalle de la OP (código, cliente,
  producto, talla) solo se muestra para las OP de la empresa en la que se generó; las de la otra salen con la empresa y esos campos vacíos.
- **Topes**: detalle 50,000 filas (el Resumen avisa y los resúmenes siguen contando todo); 400,000 registros por informe (400 si se pasa).
  Local, historial completo (33,674 registros): 4.1 s y 2.7 MB.
- **Verificado**: 11 pruebas unitarias del cálculo; 39 comprobaciones por API con 3 usuarios desechables (401/403, los 8 libros leídos de
  vuelta, cuadres contra el inventario, cada filtro, 400 por validaciones, sin dinero); navegador a 1500/820/390 px con descarga real y
  consola limpia; BODEGUERO no ve el botón. Usuarios y rol de prueba borrados por id.
- **Cómo se desplegó (rama aparte, porque `master` ya traía `032afe7` de reposiciones sin desplegar)**: rama `despliegue/rollos` creada
  desde `0ddf31a` con solo las tarjetas de Inicio y este informe. El servidor estuvo en esa rama hasta el 2026-12-03 por la noche, cuando volvió a `master`
  (`git checkout master && git pull --ff-only`) para el despliegue completo de reposiciones; **hoy el servidor está en `master`**. La rama
  `despliegue/rollos` ya no hace falta (sus commits están en `master`) y puede borrarse del remoto.
  Se corrió el seed por separado (permiso nuevo) con respaldo previo de `core`; los administradores deben volver a entrar para ver el botón.
- **Pendiente / no incluido**: el informe no se escribe en la bitácora (una exportación no es un cambio); los 33 mil registros históricos
  migrados no tienen montaje, así que no tienen rollo ni costo (salen en el Detalle y en los resúmenes por día/tipo/impresora).

### Reporte «Consumos»: solo yardas, para quien los administradores elijan (2026-12-04)
Botón **"Consumos"** en Inventario de rollos, aparte del informe completo ("Exportar consumo a Excel"), que
sigue siendo de administradores (`costeo.rollo.exportar`: en producción solo lo tienen ADMIN y ADMIN_IT_COSTEO).
- Permiso nuevo **`costeo.rollo.exportar_consumos`** (ADMIN y ADMIN_IT_COSTEO) y rol aditivo **`ROLLOS_CONSUMOS`**
  (`rollo.ver` + ese permiso), que se asigna por persona desde /usuarios. Correr el seed y volver a entrar.
- `GET /costeo/rollos/consumos` (+ `/opciones`): `consumos-reporte.service.ts` y `consumos-excel.ts` (+ spec).
  Hojas, en el orden pedido: **Por impresora · Por día · Detalle de consumo · Resumen**. El servicio no lee ningún
  costo. El Resumen es mínimo (período, filtros, yardas por concepto, registros y OP), sin avisos ni notas.
- **El detalle va completo, sin el recorte de 50,000 del informe completo** (producción ya tiene más de 84 mil
  registros): por eso el libro se escribe en flujo y la lectura va por tandas. Tope de 400,000 (400, nunca recorta).
  Medido: 85 mil filas ≈ 5 s de armado, 7.5 MB, 350 MB de memoria; 300 mil ≈ 19 s y 750 MB.
- En su detalle las reposiciones van en la columna "Reposiciones (yd)"; en el informe completo caen en "Impresión (yd)".
- El modal es el mismo componente con `variante="consumos"`: sin los filtros de montaje.
- ✅ **Desplegado el 2026-12-04 17:06 (`1f9077d`), sin MES.** Respaldo de `core`
  `~/backups/core-antes-consumos-20261204-170543.sql`; sin migraciones; **la API no respondió ~1.5 s** y la web no
  falló. Seed: ADMIN y ADMIN_IT_COSTEO ganaron el permiso y nació `ROLLOS_CONSUMOS`. Generado sobre los datos reales
  en un proceso aparte y de solo lectura: 84,771 registros en 5.8 s, 7.7 MB, y el total cuadra con la base.
- Pendiente de decisión: el informe completo recorta su detalle en 50,000 filas y producción ya lo supera.

### Reposiciones que "no aparecen" en el turno nocturno, y edición de datos (2026-12-04)
Reporte: lo que Marjorie registró de noche no salía en Seguimiento ni en Sheets. **No se perdió nada**: con el
modo sin validaciones nacen `HISTORICA` con `descuento_pendiente`, el filtro por defecto ("En curso") excluía
`HISTORICA`, y Sheets se escribe recién al asignar impresora. Quien tenía el rol de asignar aún no había vuelto a
entrar, así que no veía el permiso.
- "En curso" incluye todo lo que tiene el papel pendiente; quien registra abre Seguimiento en "Todas" con "Solo las
  mías"; "Históricas (antes del flujo)" pasa a **"Sin validaciones y anteriores"**.
- Filtro y contador **"Esperan impresora"** para todos, y marca **"Esperando impresora"** (o "Esperando rollo" si ya
  tiene impresora) en cada fila. El texto no menciona Sheets, a pedido del usuario.
- Aviso a quien tenga `costeo.reposicion.configurar` cuando alguna lleva más de `HORAS_AVISO_SIN_IMPRESORA` (2 h),
  **sin depender de la casilla "Recibe avisos"**.
- ⚠️ **El rollo de una reposición sin validaciones es el montado cuando se REGISTRÓ** (evento `SIN_VALIDACION`), no
  el de cuando se asigna la impresora; si entonces no había, el actual. En el flujo con validaciones sigue siendo
  "ahora", porque la reimpresión ocurre después de autorizar.
- **Editar datos** (`PATCH /costeo/reposiciones/:id/datos`, permiso nuevo `costeo.reposicion.editar`: ADMIN y
  ADMIN_IT_COSTEO): planta, defecto y departamento de cada defecto, calandra, bodega SAC y comentario, con motivo
  obligatorio y evento `EDITAR`. **No toca yardas, prendas, impresora ni consumo**, y no cambia el estado.
  ⚠️ Lo ya escrito en Google Sheets **no se corrige solo** (la pantalla lo avisa).
- La columna de acciones de la tabla de seguimiento quedó **fija a la derecha**: no entraba en ningún monitor de
  1280 a 1920 y "Editar"/"Anular" quedaban fuera de la vista.
- **Al desplegar**: respaldo de `costeo` y `core`, migración `20261204100000_reposicion_edicion` (agrega `EDITAR` al
  CHECK de eventos) y correr el seed; el permiso llega solo en la siguiente renovación de sesión (≤15 min).

### La sesión saltaba a "Elegí una empresa" en medio del trabajo (corregido el 2026-12-04)
Reportado llenando una reposición. `POST /auth/refresh` devolvía `idEmpresa: null` a todo usuario con **más de una
empresa** (10 en producción), así que al vencer el access token (cada 15 min) la pantalla saltaba a la selección de
empresa y se perdía el formulario. Se volvió visible desde que el refresh funciona (arreglo de `COOKIE_SECURE`).
- La empresa la dice **la pestaña**: cuerpo `{idEmpresa}` (guardado en `sessionStorage`) o, en pestañas con la versión
  anterior, el access token que está venciendo. El servidor verifica el acceso. **No se guarda en el refresh token a
  propósito**: dos pestañas pueden estar en empresas distintas y ninguna debe cambiar por lo que hizo la otra.
- El navegador **solo cierra la sesión si el refresh responde 401**; un corte de red o un 502 (despliegue) ya no bota
  a nadie ni borra lo que está llenando.
- ⚠️ Una **recarga real** de la página conserva empresa y pantalla, pero lo escrito en un formulario sin guardar se
  pierde: no hay borradores.

- ✅ **Desplegado el 2026-12-04 11:52 (`2daf597`), sin MES** (rama aparte subida a `master`; los commits de MES quedaron
  locales encima). Respaldo `~/backups/sesion-repos-antes-20261204-115201.sql`. Para no interrumpir se hicieron a mano
  los pasos de `deploy.sh`, compilando la web en `dist.nuevo` y cambiándola con dos `mv`: **la API no respondió ~1.5 s**
  y la web no falló. Seed: solo ADMIN y ADMIN_IT_COSTEO ganaron `costeo.reposicion.editar`.
- Visto en los logs: algunas escrituras a Google Sheets fallan (11 entre el 15/10 y el 03/12, casi todas en "Datos") y
  **no se reintentan**: pendiente de decidir un reintento.

## Reposiciones: consumos por defecto y copia a la hoja FR-RE-0002 (2026-12-07, desplegado el 2026-12-08)
- **Quien crea ya no pone tela ni yardas.** El equipo de impresión carga **impresora, tela, yardas de papel y de tela
  por cada defecto** (`POST /costeo/reposiciones/asignar-consumo`, reemplaza a `asignar-impresora`; mismo permiso
  `costeo.reposicion.asignar_impresora`; diálogo `seguimiento/dialogo-consumo.tsx`). La cabecera guarda el resumen
  (suma de yardas; tela, impresora y montaje del primer defecto con papel) y `consumo_asignado_en` marca que está
  completo. El papel sale con autorización + consumos, un `consumo_papel` por rollo, todo o nada. Sin consumos la
  requisición no se imprime. Corregir conserva el consumo solo de los defectos que no cambiaron.
- Migración `20261207120000_reposicion_consumo_por_defecto` (+ rollback).
- **Sheets**: "Registro" (DT1 y DT2) una fila por defecto con SU tela, impresora y rollo; "Datos" una fila por rollo.
  Se escriben al descontar el papel, ya no al registrar.
- **FR-RE-0002** (`GOOGLE_SHEETS_ID_SOLICITUDES`, solo áreas con `hoja_solicitudes` = DT1): una fila B..Y por
  defecto cuando está completa. El formulario pide para DT1 prioridad y solicitante, y la fecha de exportación **opcional** (B queda vacía). Columna
  nueva Y "COMENTARIOS". ESTATUS se escribe "Montado". **U = consumo de tela (número), V = tela con su nombre registrado en el ERP (sin equivalencia), W = impresora**
  (decidido por el usuario; a mano iban "0,81 J220" juntos en U y la impresora en V). Las filas viejas no se tocan.
  Los encabezados U1/V1/W1 los cambia el usuario (fila 1 protegida). ⚠️ La lista desplegable de DEPARTAMENTO (J)
  sale de `U2:U59` de la misma pestaña, la de Q de `V2:V999` y la de T de `W2:W2995`: no mover ni borrar esas
  celdas. `insertarFilas()` **inserta** después de la última OP (la columna A es fórmula: `append` no sirve) y copia
  formato, listas y fórmula de la **primera fila vacía**, no de la anterior (las tecleadas traen colores a mano y a
  veces perdieron listas). Q (responsable) queda vacía: el ERP no lo captura. Lo que falle queda con `solicitud_enviada_en` vacío y sale con el
  siguiente envío. Sin la variable, inerte.
- **Departamento nuevo "Preconfección"** (seed; en la hoja va como "13. PRECONFECCION" por equivalencia).
- Solo se envían las reposiciones **con solicitante**: las registradas antes del cambio ya se teclearon a mano. Por lo
  mismo, una DT2 que un administrador pase a DT1 con "Editar datos" no se envía.
- **Equivalencias** (`costeo.equivalencia_hoja`, solo defectos, departamentos y prendas; vacía hasta cargarla): `docs/equivalencias-hoja-solicitudes.xlsx`
  (propuesta, **por revisar**) y `node apps/api/scripts/cargar-equivalencias-hoja.mjs <archivo> [--aplicar]`.
- **Decidido**: en DEPARTAMENTO va el del ERP (dónde se originó el defecto), aunque a mano casi siempre se anotaba
  CONFECCION/PRECONFECCION.
- La escritura se **probó el 2026-12-07 en la copia "PRUEBA REPOS"**; la cuenta de servicio ya es Editor de la
  original. Sin fecha de exportación, la fórmula de la columna A (estado) queda vacía.
- Fecha de exportación, prioridad y solicitante **solo van a FR-RE-0002**: "Registro" (17 columnas, A..Q) y "Datos"
  no cambian (hay spec).
- ✅ **Desplegado el 2026-12-08 02:35 (`5ad5c8a`), sin MES.** Respaldo de `core`, `costeo` y `analitica` en
  `~/backups/repos-hoja-antes-20261208-023400.sql` (y del `.env` en `env-api-antes-…`). Sin actividad en los 30 min previos;
  **la API no respondió 1.2 s** y la web no falló. Migración, seed (solo Preconfección y el nombre del rol), 82
  equivalencias cargadas tal como estaban propuestas y `GOOGLE_SHEETS_ID_SOLICITUDES` apuntando a la hoja **real**.
  Asignan consumos: edson, gabriela y marjorie. Al desplegar había 8 DT2 esperando impresora.
- Pendiente de personas: dejar de teclear DT1 en la hoja; cambiar los encabezados U1/V1/W1; recargar el ERP (F5);
  revisar las filas "Revisar" del Excel de equivalencias (se recargan con el script, sin desplegar) y vigilar la primera
  fila DT1 real en FR-RE-0002.

## Reposiciones: la ruta (con o sin validaciones) se elige en cada reposición (2026-12-08, SOLO LOCAL, sin commitear)
El mismo día del arranque en producción se vio que la ruta dependía del USUARIO (permiso `costeo.reposicion.sin_validacion`): para
alternar, la gente tenía dos usuarios (`marjoriesv`, `edsonsv`) y Marjorie registró 8 con validación que debían ir sin ella
(se anularon como "Duplicado" y se recapturaron). **No hay regla fija: decide quien captura, caso por caso.**
- **Un usuario por persona.** Con el permiso (rol aditivo `REPOSICION_SIN_VALIDACION`, se da desde /usuarios o /roles) el formulario
  muestra dos botones, "Con validaciones" / "Sin validaciones", **sin valor por defecto** (rojo si falta) y que se conservan tras
  "Registrar y capturar otra". `CrearReposicionDto.sinValidacion`: `true` sin permiso → 403; sin el campo (pestaña vieja) queda lo
  de antes. El modo transitorio de la empresa sigue mandando y no muestra la elección. ADMIN no trae el permiso a propósito.
- **Sin validaciones**: los consumos (impresora, tela, yardas de papel y tela por defecto) se capturan **en el formulario**
  (`components/campos-consumo.tsx`, compartido con el diálogo de Seguimiento) y `crear()` hace TODO en una transacción: crea,
  escribe los consumos (`flujo.escribirConsumos`, extraído de `asignarUna`), autoriza (`autorizarEnTx`, `HISTORICA`) y descuenta del
  rollo montado AHORA. **Si una impresora no tiene rollo: 409 `SIN_ROLLO_MONTADO` y no se registra nada** (el formulario conserva lo
  escrito y marca la impresora). Recién confirmada se espeja a Sheets (Registro, Datos y FR-RE-0002). MATERIALES sin validación: sin papel.
  Estas ya no caen en "Por asignar impresora". Consumos mandados con validaciones → 400.
- **Con validaciones**: el consumo lo asigna impresión como siempre y el papel sale **solo al autorizar (paso 6)**; verificado que asignar
  el consumo antes NO crea `consumo_papel`. Seguimiento lo dice ("Consumo listo · se descuenta al autorizar",
  `consumoListoEnValidacion`) para que nadie crea que ya descontó.
- **Corregir la ruta sin anular — solo con → sin**: acción "Pasar a sin validaciones" (`POST /costeo/reposiciones/:id/pasar-sin-validacion`,
  `flujo.pasarASinValidacion`, quien tenga `sin_validacion` o `editar`; motivo obligatorio, consumos con los mismos controles; si falta rollo
  no cambia nada; queda en la línea de tiempo con el motivo). **Sin → con NO existe**: el papel ya salió y lo escrito en Sheets no se
  deshace (el espejo solo agrega); un error en ese sentido se corrige anulando (el papel vuelve al rollo y la fila de Sheets se limpia a mano).
- Sin migración ni seed: se reutilizan los eventos `SIN_VALIDACION`/`ASIGNAR_IMPRESORA`. Probado en instancia aislada (hojas falsas) con
  usuarios desechables borrados por id: 33 comprobaciones de API (incluida una sola escritura a Sheets por reposición descontada y ninguna
  en las rechazadas ni en las con validación) y el formulario y Seguimiento en navegador a 1500/820/390 px con consola limpia.
- ⚠️ Quien usa la ruta "sin validaciones" necesita `costeo.rollo.ver` (lista de impresoras con rollo) y `costeo.reposicion.ver` (telas): ya
  los trae su rol de creación (`OPERADOR_TRANSFERENCIA`); el rol aditivo `REPOSICION_SIN_VALIDACION` por sí solo NO los trae.
- **Al desplegar**: sin migración, sin seed y sin volver a entrar; las pestañas abiertas siguen como hoy hasta el F5. Después: dar
  `REPOSICION_SIN_VALIDACION` a marjorie, gabriela y quien corresponda, y **desactivar (no borrar)** `marjoriesv`/`edsonsv` tras revisar que
  no tengan devueltas pendientes.

### Talonario al imprimir la requisición, y nombres del menú (2026-12-09, desplegado)
- **El Nº de talonario ya no está en el formulario ni se pide al entregar.** Aplica solo a reposiciones **con validaciones** y se pide en
  el **paso 7**: al imprimir la requisición sale un modal con solo ese número (uno por reposición; todos obligatorios para continuar).
  Cancelar o Esc no imprime. Si se omitió (por ejemplo desde una pestaña con la versión anterior), se agrega con la acción
  **"Talonario"** de Seguimiento y la fila lleva la marca ámbar "Falta talonario". Las COPIAS no lo piden.
- `POST requisiciones/imprimir` recibe `talonarios?: [{idReposicion, numeroTalonario}]` (opcional, tope 30 caracteres);
  `PATCH /costeo/reposiciones/:id/talonario` lo corrige después (permiso `imprimir_requisicion` o `editar`, resuelto en el
  controlador porque `@RequirePermissions` es AND; 409 si todavía no tiene requisición; motivo no obligatorio; evento `EDITAR` con
  antes/después). Se corrigió de paso que **entregar sobrescribía el talonario con vacío** (`entregarLote` ya no lo toca).
- Sin migración, seed ni permisos: la columna `numero_talonario` ya existía en `requisicion_reposicion`. Se desplegó (`d131b01`)
  con una rama aparte desde `origin/master` para no arrastrar los commits locales del MES; API 1.2 s sin responder, web 0.
- **Menú y títulos**: "Inventario" pasa a "Ingreso de Insumos" (menú, mosaico y título) y "Explosión de materiales" a "Ingresos x
  Planificador" (menú y título). Solo textos: rutas, permisos y nombres internos no cambian; los Excel de la explosión conservan su título.

### Corregir el consumo de una reposición: quien la crea y Auditoría/Administración (2026-12-16, SOLO LOCAL, sin commitear)
Reporte de Auditoría: devuelven una reposición por un consumo mal puesto y quien la creó **no tiene dónde cambiarlo**. Causa (dos
huecos, no uno): (1) `corregir()` rechazaba con 400 cualquier consumo ("los asigna el equipo de impresión") y el formulario en modo
corrección ni dibujaba los campos (`consumo: consumoVacio()`); (2) Auditoría y Administración no podían tocar el consumo: la única ruta
(`asignar-consumo`) era del permiso `asignar_impresora` y su cola solo lista lo que **no** tiene consumo, así que un consumo ya cargado
solo se arreglaba devolviendo. Medido en producción (últimos 30 días): 45 devoluciones, 27 en los pasos 4 y 5, 11 con el consumo en el motivo.
- **Quien crea**: al corregir (`PATCH /costeo/reposiciones/:id`) cada defecto puede traer su consumo (impresora, tela, yardas de papel y
  tela). El formulario parte de lo ya cargado y es **opcional**: un defecto sin nada lo sigue asignando impresión. Lo que se empieza a
  llenar se completa (un defecto entero o nada). Las reglas son las mismas de impresión (`resolverConsumos()`, extraído de
  `escribirConsumos`: impresora activa, tela de la categoría Telas, impresora obligatoria si gastó papel, al menos un defecto con papel
  cuando todos están completos). Si el consumo queda completo, se firma a nombre de quien corrigió **salvo que sea idéntico al que había**
  (entonces no se toca quién lo asignó). Sin consumo en el cuerpo (pestaña vieja) rige lo de antes: se conserva solo en los defectos que
  no cambiaron. Una reposición de MATERIALES sigue sin consumo (400). El papel no sale del rollo al reenviar: sale al autorizar (paso 6).
- **Auditoría y Administración**: permiso nuevo **`costeo.reposicion.corregir_consumo`** (roles `REPOSICION_AUDITORIA` y
  `REPOSICION_ADMINISTRACION`, más ADMIN y ADMIN_IT_COSTEO por `PERMISOS_COSTEO`; ambos roles reciben además `costeo.rollo.ver`, que es la
  lista de impresoras del diálogo, igual que `REPOSICION_AUTORIZACION`). Botón **"Corregir consumo"** en Seguimiento (pestaña
  Reposiciones y cola "Por validar") con motivo obligatorio. **No devuelve la reposición**: sigue en su paso y las validaciones hechas
  siguen valiendo. Queda un evento `EDITAR` con el motivo y el antes/después (sin migración: el CHECK ya lo admitía).
  - Va por la misma ruta `POST /costeo/reposiciones/asignar-consumo`, ahora con `@RequirePermissions('ver')` y la regla O resuelta en el
    servicio (`asignar_impresora` **o** `corregir_consumo`). El campo `motivo` del cuerpo la vuelve una **corrección**: solo sobre una
    reposición `EN_VALIDACION` que **ya tiene consumo** y cuyo papel no salió del rollo; una devuelta la corrige quien la creó, una sin
    consumo la asigna impresión, y si no cambia ningún valor se rechaza (sin ruido en el historial). Sin permiso de asignar el motivo es
    obligatorio. `acciones.corregirConsumo` lo calcula el servidor con esas mismas condiciones.
  - No genera avisos ni cola propia (a diferencia de `asignar_impresora`).
- ⚠️ **En producción `OPERADOR_TRANSFERENCIA` está personalizado** (el seed no le toca permisos): para ver la lista de impresoras al
  corregir necesita `costeo.rollo.ver`; si no la tiene, el formulario lo dice y el consumo se deja como estaba.
- **Verificado en local** (usuarios desechables borrados por id): 47 comprobaciones por API (permisos 403/400, corrección con motivo,
  mismo valor rechazado, validaciones hechas que se conservan, devuelta no corregible por Auditoría, creador con consumo cambiado / igual
  / incompleto / tela inexistente / sin impresora / sin papel / defecto nuevo sin consumo, materiales) y el navegador a 1500 y 390 px (sin
  desborde, consola limpia). 16 pruebas unitarias de reposiciones siguen pasando.
- ⚠️ **Al desplegar**: sin migración; correr el seed (permiso y roles) y quienes lo reciben vuelven a entrar (el permiso viaja en el token).
  Gabriela y Marjorie ya tenían `asignar_impresora`; Jaqueline y Vilma (Administración) son las que ganan acceso nuevo. Se les abre también
  el menú Gestión de Rollos en solo lectura por `rollo.ver`.
- ✅ **Desplegado el 2026-12-16 22:26 (`e66bd20`)**, sin migración; la API no respondió 1.3 s y la web 0. Respaldo de `core` en
  `~/backups/core-antes-corregir-consumo-20261216-222531.sql`.

### Imprimir la requisición: se confirma que SALIÓ, no se da por impresa al abrir el diálogo (2026-12-16, SOLO LOCAL, sin commitear)
Reporte de Marjorie (Auditoría): al mandar requisiciones a imprimir desde "7. Por imprimir", si cerraba el diálogo de impresión del navegador
(Esc o clic afuera) el sistema las daba por impresas, desaparecían de la cola y había que sacarlas una por una como COPIA.
- **Causa**: `imprimirUna()` numeraba la requisición y la pasaba a `POR_DESPACHAR` en el mismo acto, ANTES de que el navegador mostrara su
  diálogo, y el navegador no avisa si se imprimió o se canceló.
- **Ahora son dos fases.** `POST requisiciones/imprimir` solo **numera** (RQ correlativo + talonario) y la deja en `POR_IMPRIMIR`, sin evento.
  Mandarla otra vez antes de confirmar **conserva su número, no suma `impresiones` y no sale como COPIA** (puede actualizar el talonario).
  `POST requisiciones/confirmar-impresion` (`imprimir_requisicion`, lote `{ids}`; `flujo.confirmarImpresion`) es lo que la pasa a
  `POR_DESPACHAR`, escribe el evento `IMPRIMIR` (paso 7, con el talonario) y arranca el reloj de bodega. Es idempotente (confirmar una ya
  confirmada no hace nada) y rechaza una sin numerar. Quien solo saca copias (autoriza/audita sin `imprimir_requisicion`) no puede reimprimir
  una sin confirmar (409) ni confirmar (403).
- **Pantalla** (`seguimiento/tab-por-validar.tsx` + `dialogo-confirmar-impresion.tsx`): tras abrir la impresión sale el modal "¿Salieron las N
  requisiciones?" que **no se cierra con Esc ni clic afuera** y no tiene X: «Sí, salieron bien» confirma; «No salieron, imprimir de nuevo»
  vuelve a abrir la impresión (sin llamar al servidor); «Decidir después» lo cierra y deja las requisiciones en la cola. Las numeradas sin
  confirmar siguen en "Por imprimir" con la marca "Falta confirmar que salió impresa", se pueden seleccionar varias, **no vuelven a pedir
  talonario** y tienen el botón "Ya salieron: confirmar (N)".
- Una **pestaña con la versión anterior** solo llama a `imprimir`: las requisiciones quedan numeradas en la cola hasta que se confirmen desde
  la versión nueva (falla en el lado seguro: nada desaparece). Sin migración ni seed. El tiempo del paso 7 ahora incluye el rato hasta la
  confirmación.
- **Verificado en local** (usuarios desechables borrados por id): 32 comprobaciones por API (numerar no avanza, mismo número y sin COPIA al
  reenviar, talonario conservado o actualizado, 401/403/400, confirmar mueve a bodega con un solo evento, idempotencia, sin numerar, COPIA
  solo después de confirmar, numeración sin saltos, lote) y 34 en navegador a 1500 y 390 px (Esc y clic afuera no cierran, sin desborde,
  consola limpia). 16 pruebas unitarias de reposiciones siguen pasando.

### La requisición impresa lleva el código del papel (2026-12-17, SOLO LOCAL, sin commitear)
La fila del papel de la Requisición de Bodega salía con la columna Código vacía (la tela sí traía el suyo): `tipo_papel` es un catálogo
de costeo y no estaba ligado a ningún insumo. Migración `20261217120000_tipo_papel_insumo` (+ rollback): `costeo.tipo_papel.id_insumo`
(NULL, FK a `recetas.insumos`, varios tipos pueden compartir insumo). Se ligaron los claros por nombre, resolviendo por código y nunca por id:
HIGH_SPEED→173002, DIGITAL_PROTECT_100→173015, TEXTPRINT_XP_105_K2_1000→173014. CHINO_ALEMAN_120→173009 se ligó después, por UPDATE directo en local y producción (2026-12-17, confirmado por el usuario: "así lo conocían"; no está en la migración). **Sin ligar**: los dos inactivos (CHINO_ALEMAN_1000 y ALEMAN_CON_TACK); un papel sin ligar sigue saliendo sin código. No hay pantalla para ligarlo: se
hace con un UPDATE. `INCLUDE_REPOSICION` trae `tipoPapel.insumo.codigo` (cabecera y defectos) y `imprimir.ts` lo usa. Verificado por API
(`173014`) y typecheck; 16 pruebas unitarias pasan.

### Reposiciones: tela y materiales juntos, subcliente y reporte de auditoría (2026-12-18)
- **Papel/tela y materiales ya no son excluyentes.** El formulario tiene dos casillas independientes ("Papel y tela (reimpresión)", por
  defecto marcada, y "Materiales"); marcar o desmarcar una **no borra** lo cargado en la otra, en el orden que se llene. Sin ninguna marcada
  no se registra. El tipo sigue siendo `REIMPRESION` (con `materiales` opcionales) o `MATERIALES` (solo insumos). **Sin migración**: el
  CHECK de la base solo exige que `MATERIALES` no lleve papel ni tela; la exclusividad estaba solo en `validarDatos()` y en el formulario.
- **Google Sheets**: una reimpresión con materiales ya se espeja (siempre fue así por el tipo); los materiales van **en el comentario**
  ("Materiales: 173002 PAPEL × 2 YARDAS · …", solo en la fila del primer defecto) de "Registro" (col. P) y de FR-RE-0002 (col. Y).
  `comentarioParaSheets(…, materiales)` y `resumirMaterialesParaSheets()` en `common/prendas-texto.ts`. ⚠️ Una reposición **solo de
  materiales** sigue sin espejarse (decisión del 2026-10-19: la hoja no tiene columnas de material).
- **Subcliente en el reporte de costeo**: sale de las **prendas repuestas** (el producto lo trae); varias se unen con " | " y vacío si no hay
  prendas (migradas) o es cliente directo. Columna nueva **al final** en "Detalle reposiciones", "Defectos de reposiciones" y "Prendas
  repuestas", y llena en "Consolidado" (antes vacía en las filas de reposición); también en pantalla y PDF. El Consolidado ahora saca las
  filas de material también de una reimpresión que los lleva.
- **Reporte de reposiciones para auditoría**: botón "Reporte para auditoría (Excel)" en Seguimiento de reposiciones, permiso nuevo
  **`costeo.reposicion.exportar`** (ADMIN, ADMIN_IT_COSTEO y `REPOSICION_AUDITORIA`; rol aditivo `REPOSICIONES_REPORTE` para quien se
  elija desde /usuarios; correr el seed y volver a entrar). `GET /costeo/reportes/reposiciones/{opciones|excel}`
  (`reposiciones-auditoria.service.ts`): una sola hoja "Detalle reposiciones" (una fila por reposición, 23 columnas con cliente, subcliente,
  planta, estado, responsable, materiales, registrada por y motivo de anulación). Filtros: período, cliente, subcliente, planta,
  departamento, defecto, impresora, qué lleva, incluir en validación/devueltas e incluir anuladas; por defecto solo autorizadas (lo que cuenta
  costeo). Las opciones las trae el propio endpoint (quien audita puede no tener otros permisos). Tope 50,000 reposiciones.
- **Verificado en local**: 173 pruebas unitarias; por API (instancia aislada con ids de Sheets falsos) 201 de mixta y de solo materiales, 400
  sin líneas, Excel con 1,003 filas = SQL y 44 con subcliente = SQL, 403 sin permiso, 400 por rango invertido; en navegador el modal y las
  casillas (el material cargado sobrevive a apagar y prender papel y tela). Datos y usuarios de prueba borrados por id.
- ✅ **Desplegado el 2026-12-18 12:40 (`bb73170`)**, sin migraciones: la web se compiló aparte (`dist.nuevo`, conservando los assets anteriores) y la
  **API no respondió 1.4 s**; la web no falló. Respaldo `~/backups/core-antes-auditoria-repos-20261218-123941.sql`. El seed solo agregó
  `costeo.reposicion.exportar` (ADMIN, ADMIN_IT_COSTEO, REPOSICION_AUDITORIA) y el rol `REPOSICIONES_REPORTE`. El permiso llega al recargar (F5).
  Quedan carpetas `apps/web/dist.anterior-*` de despliegues previos en el servidor (38 MB en total), sin borrar.

### Pedidos (PE) junto a las Órdenes de Facturación (2026-12-17, desplegado el mismo día)
Facturación aclaró que el archivo de OP → OF trae dos clases de documento igualmente válidas: facturas/OF (`26OF000159`) y **pedidos**
(`26PE000086`); el import rechazaba los pedidos con "OF inválida".
- Se guardan en la misma tabla `costeo.orden_facturacion` con la columna nueva **`tipo`** (`OF` | `PE`, CHECK, default `OF`). El tipo forma
  parte del **código** (la columna generada pasó a `anio || tipo || correlativo`, con `ALTER COLUMN … SET EXPRESSION` de PostgreSQL 17+, que
  conserva las vistas de `analitica`) y de la llave única `(id_empresa, tipo, anio, correlativo)`: `26OF000086` y `26PE000086` son documentos distintos.
  Todo lo demás (cliente único, OP en una sola vigente, factura, anular, reportes) trata igual a un pedido y a una OF.
- ⚠️ **Defecto previo que esto destapó**: seguía vivo el índice único global `(anio, correlativo)` de F1. La migración de OF por empresa (2026-10-21)
  lo intentó quitar con `DROP CONSTRAINT IF EXISTS`, pero era un índice y no una restricción, así que nunca se borró (también en producción). Esta
  migración lo elimina; sin eso dos empresas no podían repetir un número.
- Migración `20261217140000_orden_facturacion_tipo_pedido` (+ rollback, que aborta si ya hay pedidos). `parsearCodigoOf()` devuelve `tipo`; el servicio
  de facturación lleva el tipo en todas las llaves (preview, aplicar, obtener por código). Spec de `of-codigo`.
- **Verificado en local** con usuario desechable (borrado por id): preview acepta `26OF000900`, `26PE000900` y `26PE000901` (con el mismo número 900 en
  OF y PE) y rechaza `26XX…`; aplicar crea 3 y asigna 3 OP; consulta por código; re-aplicar da "ya cargadas"; migración, rollback y reaplicación probados.
- ✅ **Desplegado el 2026-12-17 11:33 (`e0e7c1a`)**: respaldo `~/backups/costeo-antes-pedidos-*.sql`, migración sobre las 132 OF (todas quedaron `OF`, códigos intactos), API 1.4 s sin responder y web 0.
  ⚠️ Pendiente de personas: en el archivo de Manufacturas del Sol los pedidos traen "No. factura" (E-2065, E-2076) sin "Fecha factura"; el número y su fecha van juntos (regla y CHECK), así que hay que llenar la fecha en el archivo.

### Selector de archivo de las plantillas (2026-12-17, desplegado con `e0e7c1a`)
El `<input type="file">` pelado de los modales de importación ("Elegir archivo — No se ha seleccionado ningún archivo") confundía. Componente nuevo
`components/shared/selector-archivo.tsx`: zona grande punteada, clic o arrastrar el Excel, muestra el nombre elegido con "Cambiar archivo" y rechaza
extensiones distintas de `.xlsx`. Lo usan `ImportPreviewDialog` (todos los imports de plantilla: Órdenes, OP → OF, Consumo Estándar, Inventario,
Rollos, Materiales, Productos, Usuarios…) y `modal-import-desarrollos`. Verificado en navegador a 1500 y 390 px, sin desborde.

## Insumos pasan a Inventario, con el costo aparte (2026-11-26, SOLO LOCAL, sin commitear)
Un bodeguero quería dar de alta 4 insumos y para eso había que darle acceso a Recetas, donde hay costos y
recetas confidenciales. El catálogo de insumos salió de "Gestión de datos" y vive en el módulo **Inventario**
(`/inventario/insumos`, sidebar `IV`); el **costo** quedó separado con permisos propios.
- **No se movió la tabla**: `recetas.insumos` (y `categorias_insumo`, `unidades_medida`) siguen en su schema; tienen
  FKs desde costeo, vistas y datasets de Superset. Cuando exista el kardex se pasa con
  `ALTER TABLE ... SET SCHEMA inventario`, que conserva FKs y vistas. Lo que cambió es módulo, rutas, pantalla y permisos.
- **Backend**: `modules/recetas-insumos` → `modules/inventario-insumos` (rutas `inventario/insumos`, más `/categorias`
  y `/unidades`, que salieron de `recetas-referencias`). Las rutas `/recetas/insumos*`, `/recetas/categorias-insumo` y
  `/recetas/unidades-medida` **ya no existen** (404). La auditoría conserva la entidad `'insumos'` (el narrador de la
  bitácora la reconoce por ese nombre: no renombrarla).
- **Permisos** (`inventario.*`): `insumo.ver | crear | editar | desactivar | importar` y `costo.ver | editar`. Retirados
  del catálogo: `recetas.insumos.crear|editar|desactivar`. `recetas.importar` sigue para productos y desarrollos.
- ⚠️ **El costo no viaja sin `inventario.costo.ver`**: el campo `costoPromedio` NO está en la respuesta (no va en null).
  Antes `GET /recetas/insumos` lo entregaba a cualquiera con `recetas.catalogo.ver` (incluido el Operador Reposiciones,
  que ese permiso lo tenía solo para el selector de tela): la pantalla lo ocultaba pero la respuesta lo traía. Sin
  `inventario.costo.editar`, un costo que llegue en `crear`/`altas` **se descarta** (el insumo nace en 0 = "sin costo") y la
  plantilla de altas ni trae la columna. Son permisos opcionales resueltos en el controlador (`usuario.permisos`), no
  en `@RequirePermissions` (que exige TODOS).
- **Roles**: BODEGUERO = `insumo.ver/crear/importar` (no edita, no desactiva, no ve costos); OPERADOR_TRANSFERENCIA cambia
  `recetas.catalogo.ver` por `insumo.ver` (el selector de tela; ya no le abre productos/clientes/tallas); ANALISTA_COSTOS =
  `insumo.ver` + `costo.ver/editar` (dueño de los costos: lo que bodega da de alta le queda en "Sin costo"); GERENCIA =
  `insumo.ver` + `costo.ver`; EDITOR/ADMIN todo. Códigos de insumo: son los del SAC, no se inventan.
- ⚠️ **Herencia de una sola vez en el seed, solo hacia roles `personalizado`** (`heredarPermisosInventario`): el seed no les
  toca los permisos y varios lo están en producción, así que sin esto perderían insumos en silencio. Solo corre para los
  permisos `inventario.*` que ESA corrida acaba de crear (si no, un permiso que un admin quitó a propósito volvería en cada
  despliegue). `recetas.catalogo.ver` hereda solo `insumo.ver`, **nunca** `costo.ver` (esa es la fuga). Probado en local con
  un rol personalizado simulado. Después retira los 3 permisos viejos.
- **Frontend**: `features/inventario/` (página con pestañas Insumos y Costos; Costos solo con `costo.ver`, con filtro
  "Sin costo (N)"). "Gestión de datos" quedó con Desarrollos y Productos. El editor de receta y el selector de tela de
  Reposiciones usan la ruta nueva; el editor muestra el costo solo si llega. El mosaico de Inicio ahora **respeta
  permisos** (`ModuloInfo.permiso`): antes ofrecía todo módulo activo a todos, Recetas incluido.
- **Verificado en local** con usuarios desechables por rol (Bodeguero, Operador Reposiciones, Analista, Editor): el
  bodeguero lista y crea pero la respuesta no trae costo, un POST con costo crea en 0, editar/desactivar/precios dan 403,
  las rutas viejas 404, `/catalogo` lo redirige; el analista ve y fija el costo; el selector de Reposiciones y el editor de
  receta funcionan. Navegador a 1500/820/390 px sin desborde y consola limpia. Datos y usuarios de prueba borrados por id.
- **Costos para quien tiene las facturas (pedido del usuario, 2026-11-26)**: rol sembrado y ADITIVO `INVENTARIO_COSTOS` (`insumo.ver` + `costo.ver/editar`), que se agrega por persona desde /usuarios junto a su rol de bodega. Aparte de BODEGUERO a propósito: el costo lo ve solo quien lo maneja, y en producción BODEGUERO es personalizado. Si se quiere para todos los bodegueros, son dos casillas en /roles. Pendiente de confirmar: el campo es costo PROMEDIO, no el precio de la última factura.
- **Observación abierta**: el Operador Reposiciones ahora ve el ítem "Inventario" (solo lectura, sin costos) porque
  `insumo.ver` también alimenta su selector. Si molesta, se parte en un permiso aparte solo para selectores.
- ⚠️ **Al desplegar**: respaldo de `core` y `recetas`; `deploy.sh`; el seed por separado; todos cierran sesión y vuelven a
  entrar (los permisos viajan en el JWT). **Revisar en /roles el Bodeguero real** (personalizado, con permisos que se le
  dieron a mano en Recetas): quitarle `recetas.catalogo.ver`/`cotizaciones.ver` si los tenía. Sin migración de schema:
  el rollback es un `git revert` más el seed.
- **Fuera de este cambio**: `recetas.catalogo.ver` sigue abriendo productos y desarrollos con sus costos (mismo problema,
  más grande; merece su propio plan); rollos de papel y Explosión de materiales también serían Inventario, pero hoy
  funcionan en Costeo.

## Carga masiva de usuarios por plantilla (2026-12-16)
Botón "Importar usuarios" en `/usuarios` (`plataforma.usuarios.administrar`; sin permisos ni seed nuevos).
- `usuarios-import.service.ts` + `usuarios-import.reglas.ts` (reglas puras con spec, las mismas en preview y aplicar).
  Una fila por usuario y empresa; roles por código separados por coma; contraseña inicial obligatoria.
- A un usuario que ya existe **solo se le agregan roles** (nunca se toca nombre, e-mail ni contraseña, ni se quitan).
- **El e-mail dejó de ser único** (migración `20261216120000_usuario_email_repetible` + rollback): varias personas
  comparten correo. El login sigue siendo por `username`.
- De paso: `RUTAS_IMPORT_EXCEL` (`main.ts`) seguía con las rutas viejas `recetas/insumos`, así que los imports de
  precios y altas de insumos de **Inventario** no recibían el archivo desde el 2026-11-26. Corregido aquí.
- **Al desplegar**: solo la migración de `core` (respaldo previo); nadie tiene que volver a entrar.

## Receta por talla (2026-12-20, SOLO LOCAL, sin commitear)
Plan y estado en `docs/06-PLAN-RECETA-POR-TALLA.md` (lo "Construido" manda); guía en `docs/07-GUIA-PRUEBA-RECETA-POR-TALLA.md`.
- **Regla del papel**: el rollo usa la receta solo con el interruptor de la empresa encendido
  (`core.empresas.consumo_desde_receta`, apagado de fábrica), la talla **liberada** y distinta de `YARDAS`; si no,
  Consumo Estándar. Resolvedor único: `costeo-consumo-papel/fuente-consumo.ts` (ver orden, cola y captura).
- Migraciones `20261220120000_receta_por_talla` y `20261220130000_consumo_fuente_receta` (con rollback). Permisos nuevos
  `recetas.talla.liberar` y `costeo.consumo.configurar_fuente`: al desplegar, seed y volver a entrar.
- **Las ventanas con campos ya no se cierran con clic afuera ni Escape** (`components/ui/dialog.tsx`, todo el ERP).
- Datos de ejemplo: `apps/api/scripts/datos-prueba-receta-talla.mjs --clave=...` (solo base local, órdenes en DigitalPRO).

## Indexación con codebase-memory MCP
**Este repo debe estar indexado con las herramientas de `codebase-memory-mcp` antes de explorar
código en él.** Al empezar cualquier sesión de trabajo aquí:
1. Verificar con `index_status` / `list_projects` si `digitexsa-erp` ya está indexado.
2. Si no lo está (o el índice quedó desactualizado tras cambios grandes), correr
   `index_repository` sobre `C:\dev\digitexsa-erp` antes de usar `search_graph`,
   `trace_path`, `get_code_snippet`, etc.
3. Preferir esas herramientas (graph-augmented) sobre Grep/Glob a mano para explorar
   relaciones entre módulos NestJS, llamadas cross-service o el grafo de dependencias del
   monorepo — son más precisas para un monorepo con Turborepo + Prisma multi-schema.

## Stack
- **Monorepo**: pnpm workspaces + Turborepo. Node 24.x LTS (vía `nvm4w`).
- **`apps/api`**: NestJS. Prefijo global `erp/api`, puerto `4000`. Prisma **7** con
  **driver adapters** (`@prisma/adapter-pg`, `PrismaPg`) — la URL de conexión NO va en el
  bloque `datasource` del schema, sino en `prisma.config.ts` (`env('DATABASE_URL')`) y en el
  `PrismaClient` en runtime.
- **`apps/web`**: React 19 + Vite + TypeScript + Tailwind CSS v4 + shadcn/ui (base Radix vía el
  paquete unificado `radix-ui`). Alias `@/*` → `src/*`. Vite `base: '/erp'` (sin slash final —
  con slash final rompe rutas raíz en el dev server, ver gotchas). Puerto dev `5173`, con proxy
  de `/erp/api` → `localhost:4000`.
- **`packages/config`**: prettier/tsconfig compartidos.
- **`packages/shared-types`**: DTOs compartidos web↔api (aún creciendo).
- **`packages/shared-utils`**: formato de moneda GTQ/USD (conversión nativa GTQ para costos, USD
  para precio de venta — ver regla heredada más abajo), fechas en zona `America/Guatemala`.
- **Infra**: `infra/docker/docker-compose.dev.yml` — Postgres 18 (puerto **5433**, no 5432: esta
  máquina ya tiene un Postgres nativo en 5432 fuera de Docker) + Redis 7 (6379). Solo para
  desarrollo local. Producción sigue con PM2 + `git pull`, igual que `01_erp`.

## Comandos
Desde la raíz del repo (Turborepo resuelve el grafo de dependencias entre paquetes):
- `pnpm install` — tras cualquier cambio en algún `package.json`.
- `pnpm dev` — levanta `apps/api` (`nest start --watch`) y `apps/web` (`vite`) en paralelo.
- `pnpm build` / `pnpm lint` / `pnpm typecheck` / `pnpm test` — corren en los 5 paquetes.
- `docker compose -f infra/docker/docker-compose.dev.yml up -d` — Postgres + Redis locales.
  **Orden para levantar el entorno local desde cero**: (1) Docker Desktop corriendo, (2) el
  comando de arriba (Postgres/Redis de este proyecto — si en `docker ps` aparecen contenedores
  `appwrite-*`, son de otro proyecto en la misma máquina, ignorarlos), (3) `pnpm dev` desde la
  raíz. Si `pnpm dev` tira `ECONNREFUSED` hacia Postgres, es el paso (1)/(2) que falta, no un bug
  de código.
- `pnpm --filter @digitexsa-erp/api exec prisma db seed` — siembra roles/permisos/empresa/admin
  (ver `apps/api/prisma/seed.ts`; usuarios de prueba adicionales — cotizador/editor — no están en
  el seed, se crean/resetean ad-hoc en la BD local cuando hace falta verificar algo).
- `.env` (raíz de `apps/api`, nunca se commitea) — ver `.env.example` para las variables:
  `DATABASE_URL`, `JWT_SECRET`, `PORT`, `TC_FALLBACK`, `COOKIE_SECURE`,
  `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` opcionales.

## Despliegue a producción
✅ **Primer despliegue real hecho el 2026-08-04**, en el mismo servidor físico que `01_erp`
(Ubuntu interno, hostname `backend-erp-test`, `192.168.2.13`, sin dominio público ni SSL — solo
red interna) y la misma base de datos (`erpdb`) — un solo Postgres para todo el ERP, coexistiendo
con `01_erp` (`erpapp`, puerto `3000`) y otra app no relacionada (`biosac-rrhh`, puerto `8081`) ya
corriendo ahí. Repo en GitHub privado: `github.com/juanmox/erpdigi` (deploy key de solo lectura en
el servidor, no la llave personal del usuario). Checkout del servidor en
`/home/erpadmin/digitexsa-erp`.

### Estado real del servidor (verificado por SSH el 2026-10-28)
Lo de arriba describe el día del primer despliegue. **Hoy es distinto**, y conviene no operar con la
foto vieja:
- **PM2 corre tres apps**: `digitexsa-api`, `biosac-rrhh` (`/opt/biosac-rrhh/backend`) y
  `digitexsa-helpdesk` (`/opt/digitexsa-helpdesk`). **`erpapp` (01_erp) ya no existe**: el puerto 3000
  está libre, Nginx no lo menciona y sus logs de PM2 están vacíos desde el 2026-08-27.
- **Instancia de Postgres compartida, pero cada app con su base**: `erpdb` (solo este ERP, dueño
  `digitexsa_erp`), `biosac_rrhh` (dueño `postgres`) y `digitexsa_helpdesk` (dueño `helpdesk_user`).
  Ni `biosac-rrhh` ni el helpdesk mencionan `erpdb` en su `.env`.
- **Todo `erpdb` es de `digitexsa_erp`**: los schemas `core`, `recetas`, `costeo` y `analitica`, y las
  18 tablas de `recetas`. El rol de Postgres **`erpadmin` no es dueño de ningún objeto** y ya nadie se
  conecta con él (solo conserva `LOGIN`). Por eso `prisma migrate deploy` con la `DATABASE_URL` de la app
  alcanza para **cualquier** migración, incluidas las que tocan `recetas` o cruzan schemas: ya no hay que
  partirlas por dueño ni correrlas con `psql -U erpadmin`.
- **No hay base "legacy" que cuidar**: `recetas` es el catálogo del ERP nuevo, no una base ajena. Lo
  único del legacy que sobrevive es la carpeta `~/erpapp` (checkout frío) en el servidor.
- **Decisión del usuario (2026-10-28): `~/erpapp`, `~/erpapp.nuevo` y el rol `erpadmin` de Postgres NO se
  borran, pero tampoco se tocan ni se usan para nada.** Quedan como están.
- ⚠️ `sudo` sigue pidiendo contraseña, así que lo que lo necesite (roles de Postgres, `ufw`, Nginx) lo
  corre el usuario.

- **Un solo proceso PM2** (`digitexsa-api`, puerto `4001`, ver `ecosystem.config.js` en la raíz) —
  el frontend no tiene proceso propio, Nginx lo sirve directo desde `apps/web/dist/`. Nginx
  no usaba ningún prefijo de ruta para `01_erp` (proxea *todo* `:80` a `:3000`) — la config nueva
  agrega `location /erp/api/` y `location /erp/` **dentro del mismo server block**, más
  específicas que el catch-all `/` de `01_erp`, así que ambos conviven sin pisarse. Config real
  vive en `/etc/nginx/sites-available/erpapp` en el servidor (con backup fechado antes del
  cambio); `infra/nginx/digitexsa-erp.conf.example` en el repo es solo la referencia.
- **Node**: el servidor tenía Node 22 del sistema (este repo pide `>=24`) — se instaló Node 24 vía
  `nvm` **para el usuario `erpadmin`, sin sudo**, sin tocar el Node del sistema por si algo más lo
  usa. `pnpm` se activa con `corepack prepare pnpm@11.17.0 --activate` (ya viene con Node ≥16.9).
- **Deploy de rutina**: `scripts/deploy.sh` (`git pull` → `pnpm install` → **`prisma generate`** →
  `prisma migrate deploy` → build de `api`/`web` → `pm2 restart digitexsa-api`) — pero antes de que
  ese script sirva hay que activar nvm en la sesión
  (`export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"`), no está metido en el script todavía.
  - **El `prisma generate` explícito se agregó el 2026-09-23**, después de que el mismo fallo
    rompiera dos despliegues. `apps/api` lo tiene como `postinstall`, pero cuando no hay
    dependencias nuevas pnpm reporta *"Already up to date"* y **no corre los postinstall**, así que
    el cliente se queda con el schema viejo y el build revienta con `Property 'X' does not exist`.
    Lo peligroso es el estado en que deja el servidor: **`migrate deploy` ya corrió** (la base queda
    migrada) pero el build falla, así que `dist/` y PM2 siguen con la versión anterior. Es un estado
    seguro mientras la migración sea aditiva, pero hay que terminar el despliegue a mano
    (`prisma generate` → build → `pm2 restart`).
  - **⚠️ El cuerpo del script vive dentro de `main()` y `main "$@"` se llama en la última línea.
    No es estilo.** El script hace `git pull` **de sí mismo**, y bash lee el archivo por partes
    guardando un offset: si el pull cambia el largo del script a mitad de corrida, la siguiente
    lectura cae en otro lado. **Medido, no supuesto**: simulando el pull sobre la versión sin
    wrapper, el script **se cortó justo después del `git pull` y salió con código 0** — se saltó
    install, migraciones, build y restart, y *reportó éxito*. Ese es el peor modo de falla posible
    para un deploy: silencioso y con exit 0. Con el cuerpo en `main()`, bash parsea el archivo
    completo antes de ejecutar nada; la misma simulación corre los 6 pasos hasta "Listo" aunque el
    archivo se reemplace por uno de 2 líneas. **Nunca sacar el wrapper.**
    - Corolario: un cambio a `deploy.sh` entra en vigor recién en el **siguiente** despliegue. Para
      estrenarlo de inmediato, hacer `git pull` a mano en el servidor antes de correrlo.
  - **⚠️ El bit de ejecución de `deploy.sh` vive en git, y faltaba (2026-09-28).** Un despliegue
    falló con `-bash: ./scripts/deploy.sh: Permission denied`: el archivo estaba como `100644` en
    el índice, o sea **nunca** fue ejecutable. Funcionaba porque alguien le había hecho `chmod +x`
    a mano en el servidor, y el `git pull` que reescribió el archivo (el commit del wrapper
    `main()`) le borró ese bit. Corregido con `git update-index --chmod=+x` sobre `deploy.sh` y
    `setup-recetas-dev.sh`, así que ahora sobrevive a cualquier checkout.
    - **Lo peligroso de este fallo no es el script sino lo que vino después**: se había pegado el
      deploy y el seed como dos comandos seguidos, así que al abortar el primero el **seed corrió
      igual, contra el código viejo**, y su salida de éxito ("Seed completo", todos los catálogos)
      hacía parecer que el despliegue había funcionado. No hubo daño —el seed es idempotente
      consigo mismo y el upsert del admin usa `update: {}`, que no toca su contraseña— pero
      **ningún permiso nuevo se creó**, porque esos viven en el `seed.ts` que no se había bajado.
    - *Lección*: encadenar `deploy.sh` y el seed en una sola pegada oculta el fallo del primero.
      Conviene correrlos por separado y mirar que el deploy llegue a "Listo", o unirlos con `&&`.
    - Mientras tanto, `bash scripts/deploy.sh` funciona sin importar el bit — es la salida cuando
      un checkout viejo todavía no tiene el modo corregido.
- **Gotchas reales encontrados en este primer deploy** (ya corregidos donde aplicaba):
  1. No había ningún paso que corriera `prisma generate` tras `pnpm install` → build fallaba con
     120 errores de TS. Corregido con `"postinstall": "prisma generate"` en `apps/api/package.json`.
  2. `nest build` genera `dist/src/main.js`, no `dist/main.js` (el `tsconfig.json` no fija
     `rootDir` porque también compila `prisma.config.ts`/`prisma/seed.ts`, fuera de `src/`) —
     corregido en `ecosystem.config.js` y en el script `start:prod`.
  3. Primera corrida de `prisma migrate deploy` contra `erpdb` (que ya tenía el schema `recetas`
     con datos reales) tiró `P3005` (base no vacía). Se resolvió aplicando el SQL de la migración
     a mano (`psql -f migration.sql`, solo crea el schema `core`, nunca toca `recetas`) y después
     `prisma migrate resolve --applied <nombre>` para dejar el historial de Prisma consistente de
     cara a la próxima migración real.
  4. El rol de Postgres nuevo (`digitexsa_erp`) necesitó `GRANT CREATE, USAGE ON SCHEMA public`
     además de los grants sobre `recetas` — la tabla `_prisma_migrations` vive en `public` por
     default.
  5. `/home/erpadmin` tenía permisos `750` — bloqueaba que `www-data` (usuario de Nginx) leyera
     los estáticos de `apps/web/dist/`, tiraba 500. Se resolvió con `chmod o+x /home/erpadmin`
     (el dueño de su propio home no necesita sudo para esto).
- **Postgres — rol dedicado**: `digitexsa_erp` (no reusar `erpadmin`, el rol que usaba `01_erp`).
  Al primer despliegue tenía permisos de lectura/escritura sobre `recetas` (que entonces era de
  `erpadmin`) y `CREATE` sobre la base para el schema `core` nuevo; **hoy es dueño de todo `erpdb`**
  (ver "Estado real del servidor"). Antes de cualquier migración que toque `recetas` o cambie una
  vista, tomar `pg_dump` de respaldo en `~/backups/` (el home de `erpadmin` en el servidor).
- **Caché de Nginx: `index.html` no se cachea, los assets sí (corregido el 2026-09-23).** Tras un
  despliegue, el usuario no veía una pestaña nueva en el servidor aunque **el bundle desplegado sí
  la traía** — verificado con grep sobre el `.js` real y con un navegador limpio, que sí cargaba la
  versión nueva. Era el navegador del usuario con el `index.html` viejo cacheado. Dos causas, las
  dos de config:
  1. **`index.html` se servía sin ninguna cabecera `Cache-Control`.** Sin ella el navegador aplica
     *caché heurístico* (inventa un tiempo de vida, típicamente ~10% de la antigüedad del archivo).
     Como los bundles llevan hash, `index.html` es el ÚNICO archivo que debe revalidarse siempre, y
     era justo el que se cacheaba a ciegas. Ahora manda `no-cache` — que no impide cachear, obliga a
     revalidar: con el ETag que ya existía, es un 304 de unos bytes.
  2. **Cualquier asset inexistente devolvía `index.html` con HTTP 200**, porque
     `try_files $uri $uri/ /erp/index.html` atrapaba también `/erp/assets/*`. Comprobado pidiendo un
     nombre inventado: 200 con HTML. Eso convierte un bundle borrado en `Unexpected token '<'` y
     pantalla en blanco, sin ningún 404 que apunte a la causa. Ahora `/erp/assets/` es un bloque
     propio con `try_files $uri =404` y `Cache-Control: public, max-age=31536000, immutable`.
  - Config real en `/etc/nginx/sites-available/erpapp` (backup previo en `erpapp.bak-2026-09-23`);
    el ejemplo del repo (`infra/nginx/digitexsa-erp.conf.example`) quedó igual. Verificado tras el
    `reload`: index 200 con `no-cache`, assets con `immutable`, inexistentes con **404**, y la app
    cargando sin errores de consola.
  - **`sudo` en ese servidor pide contraseña**, así que Claude no puede tocar Nginx: hay que pasarle
    los comandos al usuario. El patrón que funcionó fue dejarle el archivo listo en `~/` con `scp`
    (sin sudo) y darle el `cp` + `nginx -t` + `systemctl reload` para pegar.
- **`COOKIE_SECURE=false` es obligatorio** en el `.env` de producción mientras no haya HTTPS — si
  se deja que el cookie de refresh token siga a `NODE_ENV=production` por defecto, se marca
  `Secure` y el navegador nunca lo reenvía por HTTP plano, rompiendo el login.
- **Datos de prueba**: insumos `TEST-PW-*` ya borrados de la base compartida el 2026-08-03 (no
  llegaron a estar en producción, se limpiaron en local antes del primer deploy). Queda pendiente
  un `TEST-001` en local, no confirmado con el usuario todavía — no tocar sin confirmar.

## Arquitectura
Monolito modular pragmático (sin CQRS, sin DDD táctico pesado, sin microservicios — equipo de
una persona). Multi-empresa real desde el día uno, multi-moneda real a nivel de libro contable,
sin i18n (todo en español).

- `apps/api/src/modules/` — un módulo NestJS por área de negocio: `auth`, `empresas`, `usuarios`,
  `roles-permisos`, `auditoria`, `recetas-*` (tipo-cambio, referencias, insumos, productos,
  cotizaciones — ya migrado, ver abajo), y los que se vayan agregando (`inventario`, `compras`,
  `ventas`, `contabilidad`, `rrhh`, `produccion`, `reportes`).
- `apps/api/prisma/schema/` — **un archivo `.prisma` por schema de Postgres**
  (`datasource.prisma` con el arreglo `schemas = [...]`, `core.prisma`, `recetas.prisma`, y los
  que se agreguen). Los schemas ya existentes en Postgres (como `recetas`) se introspectan con
  `prisma db pull` — no se transcriben a mano — y luego se renombran los campos a camelCase +
  `@map`/`@@map` para que combinen con la convención del resto. Vistas de solo lectura (como
  `v_producto_costo`) se mapean con la preview feature `views` de Prisma.
- `apps/web/src/features/` — un directorio por pantalla/dominio (`auth`, `recetas` = cotización,
  `catalogo` = gestión de datos de recetas, y los que se agreguen). Componentes verdaderamente
  genéricos van en `apps/web/src/components/shared/` (ej. `AutocompleteBuscador`,
  `ImportPreviewDialog`); primitivos de shadcn/ui sin modificar van en `components/ui/`.

## Autenticación y permisos (RBAC)
- JWT de acceso (15 min, claims `{sub, username, idEmpresa, roles, permisos}`) + refresh token
  **opaco** (no JWT) de 30 días, hasheado (SHA-256) en `refresh_tokens`, cookie httpOnly
  `path=/erp/api/auth`. Rotación en cada refresh; reutilizar un refresh ya rotado/revocado
  revoca toda la sesión (detección de robo de token).
- **Login por `username`, no por email** (sesión posterior a la migración inicial de `core`):
  `<input type="email">` en el login bloqueaba con la validación nativa del navegador en cuanto el
  usuario escribía algo que no fuera un correo real (ej. "Administrador") — el usuario pidió poder
  loguearse con un nombre simple (`juan`, `lissette`) en vez de un correo completo, notando además
  que el correo es un dato que cambia y no aporta nada funcional hoy (no hay recuperación de
  contraseña ni notificaciones por email). `core.Usuario.username` (`String @unique`, patrón
  `^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])?$`, ver `apps/api/src/common/username.ts`) es ahora el
  identificador real de login; `email` pasa a **opcional** (`String? @unique`) — solo un dato de
  referencia, sin validar formato salvo que se provea. Migración
  `20260815180000_usuario_username_login` agrega la columna y hace backfill de `username` desde el
  local-part del email existente (`admin@digitexsa.com` → `admin`), verificado sin colisiones
  contra los 8 usuarios reales del ambiente antes de aplicarla. `seed.ts` gana
  `SEED_ADMIN_USERNAME` (default `admin`), sin reemplazar `SEED_ADMIN_EMAIL` (el admin sigue
  teniendo un email real por defecto, solo que ya no es lo que se usa para loguearse).
  `usuarios.service.ts` ahora expone `editar()` (`PATCH /usuarios/:id`, username + email +
  nombre) — antes el email solo se fijaba al crear, sin forma de corregirlo; cambiar username o
  email es seguro para el historial porque `idUsuario` (entero, inmutable) es lo único que
  referencian `creadoPor`/`anuladoPor` en todo el schema, nunca ninguno de los dos. Verificado con
  curl: login viejo con `email` en el body (400, ya no es un campo válido), login nuevo con
  `username`, usuario creado sin email (`email: null`), formato de username inválido (400),
  username duplicado (409), edición de username+email con login posterior confirmando el cambio.
- Guards globales vía `APP_GUARD`: `JwtAuthGuard` (bloquea todo por defecto; `@Public()` para
  login/refresh) + `PermissionsGuard` (`@RequirePermissions('codigo.punto.accion')`, a nivel de
  método o de controller completo).
- **✅ `PermissionsGuard` es fail-CLOSED desde 2026-08-31** (era el hallazgo de seguridad que estuvo
  pendiente varias fases). Antes, un endpoint sin `@RequirePermissions` devolvía `true` y quedaba
  abierto a cualquier usuario autenticado. El problema no era el daño de entonces sino el **modo de
  falla**: olvidar el decorador en un controller nuevo abría esa operación sin ningún síntoma — sin
  error, sin log, y las pruebas manuales no lo detectan porque quien prueba suele ser admin. De cara
  a Inventario/Compras/Ventas (Fase 3), que mueven stock y dinero, no valía la pena sostenerlo.
  - **Exposición real que había** (auditada con un script sobre los 102 endpoints): 91 gateados, 3
    `@Public`, y **8 fail-open**, todos de lectura. Cuatro eran inocuos (`/auth/me`,
    `/auth/seleccionar-empresa`, `/monedas`, `/monedas/tasas-cambio`); `/empresas` y `/empresas/:id`
    listaban **todas** las empresas (fuga multi-tenant, teórica hoy porque existe una sola); y
    `/roles` y `/permisos` exponían el **catálogo completo del modelo de seguridad** a cualquier
    autenticado — un operario de planta podía leerlo. No entrega credenciales, pero es material de
    reconocimiento.
  - **Decorador nuevo `@SoloAutenticado()`** (`auth/decorators/solo-autenticado.decorator.ts`) para
    lo que legítimamente no necesita permiso. Lo importante es que la decisión queda **escrita**: al
    leer el código se ve que "sin permiso" fue deliberado y no un descuido. No confundir con
    `@Public()`, que además saltea la autenticación.
  - `/roles` y `/permisos` pasaron a `plataforma.roles.administrar`; `/empresas` a
    `plataforma.empresas.administrar`. Ambos permisos ya existían en el seed sin gatear nada.
  - **`verificarRutasGateadas()`** (`common/verificar-rutas-gateadas.ts`, llamado desde `main.ts`
    entre `app.init()` y `app.listen()`): recorre los controllers y **aborta el arranque** si alguna
    ruta no declara nada. Esto es lo que de verdad cierra el problema a futuro — convierte el olvido
    en un error ruidoso en desarrollo, con el nombre de la ruta, en vez de un 403 tardío y confuso en
    producción.
    - ⚠️ Usa `DiscoveryService` + `MetadataScanner`, **no** el router de Express. Los decoradores se
      pueden poner **a nivel de clase** (`@RequirePermissions` sobre el `@Controller`, como en
      `usuarios` y `referencias`), y desde el router solo se ve la función handler, sin su clase. Una
      primera versión leía el router y reportaba **15 falsos positivos** por exactamente eso. Requirió
      registrar `DiscoveryModule` en `app.module.ts`.
  - **Semántica del decorador: es Y, no O.** `permisosRequeridos.every(...)` exige TODOS los
    permisos listados. Hoy ningún endpoint declara más de uno, pero el frontend usa **O** para decidir
    qué mostrar en la navegación; no confundir ambas. Documentado en el guard.
  - **Verificado**: el script de auditoría pasó de 8 endpoints sin gate a **0**; con dos usuarios de
    prueba (ADMIN y COTIZADOR) se confirmó que `/roles`, `/permisos` y `/empresas` dan 200/403 según
    el rol, que `/auth/me` y `/monedas` pasan con ambos, y que un endpoint ya gateado de antes sigue
    igual. Y se probó el arranque quitando **a propósito** un `@SoloAutenticado()`: el servidor no
    levantó y nombró exactamente `GET /monedas/tasas-cambio (MonedasController.listarTasasCambio)`.
- Frontend: `AuthProvider`/`useAuth` (`apps/web/src/features/auth/auth-context.tsx`) — access
  token SOLO en memoria (nunca `localStorage`), refresh silencioso al montar la app. `apiFetch`
  (`src/lib/api.ts`) reintenta una vez con refresh automático si recibe 401.
- **Gestión de contraseñas: solo el admin, no autoservicio.** Decisión explícita del usuario: no
  hay pantalla de "cambiar mi contraseña" ni recuperación por email — el único camino es el
  módulo `/usuarios` (`apps/web/src/features/usuarios/`, backend en
  `apps/api/src/modules/usuarios/`), donde un usuario con `plataforma.usuarios.administrar` puede
  crear usuarios, gestionar sus roles, activar/desactivar y **establecer la contraseña de
  cualquiera, incluida la propia** (`PATCH /usuarios/:id/password`). Ese endpoint revoca todas las
  sesiones activas del usuario afectado (mismo patrón que la detección de robo de refresh token en
  `auth.service.ts`) — si el admin se resetea su propia contraseña, el frontend
  (`components/modal-password.tsx`) hace `logout()` + redirect a `/login` de inmediato en vez de
  esperar a que el access token expire solo. Guardas anti-bloqueo en el backend: un admin no puede
  desactivarse a sí mismo ni quitarse su propio rol que otorga `plataforma.usuarios.administrar`
  (si no, un error de un click podría dejar el sistema sin ningún admin, sin más recuperación que
  tocar la base directamente).
  - **Navegación y edición** (sesión posterior): `/usuarios` se sacó del sidebar principal — no es
    un módulo de negocio como Recetas/Costeo, es administración de plataforma, así que mezclarlo
    con la grilla de módulos o el sidebar de navegación era un error de categoría. Ahora vive
    detrás de un desplegable en el círculo de iniciales de `shell.tsx` (antes puramente decorativo,
    sin `onClick`) — mismo patrón que Gmail/Slack/Linear, y pensado para escalar: los permisos
    `plataforma.roles.administrar`/`plataforma.empresas.administrar`/`plataforma.auditoria.ver` ya
    existen en el seed sin pantalla propia todavía; cuando se construyan, son ítems nuevos dentro
    de ese mismo desplegable, no tiles ni ítems de sidebar nuevos. Requirió un componente
    `components/ui/dropdown-menu.tsx` nuevo (no existía en el kit shadcn de este proyecto).
    De paso se agregó `editar()` (`PATCH /usuarios/:id`, nombre + email) — antes el email solo se
    fijaba al crear, sin forma de corregirlo. Cambiarlo es seguro para el historial: `idUsuario`
    (entero, inmutable) es lo que referencian `creadoPor`/`anuladoPor` en todo el schema, nunca el
    email — confirmado revisando `costeo.prisma` antes de construirlo. Verificado con curl: edición
    completa, edición parcial (el email no se borra si no se manda), y conflicto por email
    duplicado (409).
  - **Gestión de datos también se sacó del sidebar** (misma sesión): a diferencia de Usuarios, no
    es administración de plataforma — es parte del flujo de Recetas (catálogo de insumos/productos
    que alimenta la cotización), así que vivir como ítem propio del sidebar principal, al mismo
    nivel que Recetas, era el mismo error de categoría. Ahora es un botón dentro de
    `cotizacion-page.tsx`, en la misma barra que USD/GTQ/Historial (`/catalogo` vía `Link` con
    `asChild` en `Button`), gateado por el mismo permiso que ya usaba en el sidebar
    (`recetas.insumos.editar`/`recetas.productos.editar`/`recetas.importar`).
  - **Reorganización de roles granulares de Costeo, tras pruebas del usuario con un usuario real
    por rol** (misma sesión): encontró que Operador Impresión podía ver las pestañas "Ingreso a
    bodega"/"Corregir ingreso" de Gestión de Rollos, que no le correspondían.
    - **2 bugs reales de UI encontrados y corregidos**: (1) `rollos-page.tsx` mostraba las 4
      pestañas sin filtrar por permiso — el backend sí rechazaba la escritura sin
      `costeo.rollo.ingresar`, pero la pestaña/formulario se veían igual. Ahora "Montaje" exige
      `costeo.rollo.montar`/`desmontar` e "Ingreso"/"Corregir ingreso" exigen
      `costeo.rollo.ingresar`. (2) `sidebar.tsx` agregaba el ítem "Recetas" **sin ninguna
      condición** — cualquier usuario autenticado lo veía. Ahora exige `recetas.cotizaciones.ver`
      (sesión posterior, ver arriba). Mismo patrón de bug también corregido en el botón "Anular"
      de Reposiciones (`reposiciones-page.tsx`), que no chequeaba `costeo.reposicion.anular`.
    - **Tensión real encontrada y resuelta con el usuario**: el selector de "Insumo de tela" del
      formulario de Reposiciones lee `/recetas/insumos`, gateado por `recetas.catalogo.ver` — el
      mismo permiso que originalmente daba acceso al módulo Recetas completo. El usuario confirmó
      separar el gate del sidebar a `recetas.cotizaciones.ver` (más específico — solo
      Cotizador/Editor/Admin) para que Operador Transferencia pueda tener `recetas.catalogo.ver`
      (necesario solo para ese selector) sin que el módulo Recetas le aparezca en la navegación ni
      pueda generar cotizaciones.
    - **Roles recortados/nuevos** (`seed.ts`, `ROLES_GRANULARES_COSTEO`): `OPERADOR_IMPRESION`
      recortado a solo `costeo.rollo.ver`/`montar`/`desmontar` (Panel + Montaje, sin
      orden/consumo/estándar/dashboard que no usa ninguna pantalla hoy — F4/Consumo de Papel ni
      existe todavía). `OPERADOR_TRANSFERENCIA` recortado a
      `costeo.rollo.ver`/`orden.ver`/`reposicion.ver`/`reposicion.crear`/`recetas.catalogo.ver`
      (solo la pantalla de Reposiciones + su panel lateral de impresoras). Dos roles nuevos:
      `BODEGUERO` (`costeo.rollo.ver`/`ingresar` — ingreso y corrección de factura de papel + panel
      de estado, sin montar/desmontar en la impresora) y `DISENO` (mismo alcance que Operador
      Impresión: Panel + Montaje, departamento distinto). `ANALISTA_COSTOS`/`SUPERVISOR_PRODUCCION`/
      `GERENCIA_COSTEO`/`ADMIN_IT_COSTEO` sin cambios (no mencionados por el usuario).
    - **Bug real de infraestructura del seed, encontrado al recortar permisos**:
      `upsertRolConPermisos()` en `seed.ts` solo agregaba filas `rol_permisos`, nunca las quitaba
      — recortar la lista de permisos de un rol y volver a correr el seed no alcanzaba para
      quitarle el acceso viejo (verificado con SQL directo: los permisos recortados seguían ahí
      tras el primer reseed). Corregido agregando un `deleteMany` al final de la función
      (`idPermiso: { notIn: idsPermisosDeseados }`) para que el seed reconcilie de verdad, no solo
      agregue. Re-verificado idempotente (dos corridas seguidas, mismo conteo de filas por rol) y
      con SQL directo que cada rol quedó con exactamente los permisos esperados, ni uno más.
    - **Gap real encontrado probando con usuarios reales por rol**: Operador Reposiciones (ver
      abajo) seguía pudiendo *ver* el módulo Recetas navegando directo a `/recetas` por URL — el
      link del sidebar ya estaba oculto, pero **ninguna ruta del frontend tenía guard por
      permiso**, solo `RutaProtegida` (autenticación + selección de empresa). Como el rol sí tiene
      `recetas.catalogo.ver` (necesario para el selector de tela de Reposiciones), la página de
      Recetas cargaba y dejaba navegar el catálogo aunque no pudiera guardar cotizaciones. No era
      un problema exclusivo de Recetas — las otras rutas (`/catalogo`, `/costeo/rollos`,
      `/costeo/ordenes`, `/costeo/reposiciones`, `/usuarios`) tenían el mismo hueco, solo que
      nadie lo había notado todavía. Corregido de forma general en `App.tsx`: `RutaConPermiso`
      nueva (exige al menos uno de una lista de permisos — mismo criterio "OR" que ya usa
      `sidebar.tsx`/`cotizacion-page.tsx` — o redirige a Inicio) envolviendo cada ruta sensible,
      cada una con el mismo permiso que ya usa su link de navegación correspondiente.
    - **Operador Transferencia → Operador Reposiciones** (solo el nombre visible; `codigo` interno
      queda igual a propósito — cambiarlo en el `upsert` por `codigo` habría creado un rol nuevo en
      vez de renombrar el existente, dejando huérfanas las asignaciones ya hechas a usuarios reales
      de prueba). Refleja mejor que el alcance real del rol es solo la pantalla de Reposiciones.

  - **F4 — Fase A (datos del estándar) completada, 2026-08-31.** Es el requisito de la pantalla de
    captura: sin estándares cargados, F4 calcularía cero para todo.
    - **2,982 filas de `costeo.ConsumoEstandar` importadas** desde el archivo real del usuario
      (`ERP plantilla_consumo_estandar.xlsx`, 3,079 filas de datos), cubriendo 381 productos.
      Verificado que la columna generada `yardas` calcula bien (`TIR145L` talla L: 49.75 pulgadas →
      1.3819 yd) y que el re-import es idempotente: la segunda corrida devolvió
      `{creados: 0, corregidos: 2982}` sin duplicar.
    - **97 filas quedaron fuera**, todas por producto inexistente (21 códigos: `BSNCWP09`, `SBRDS4`,
      `FBBELT-22`…). Decisión del usuario: no darlos de alta ahora — con el refactor de desarrollos,
      crear un producto exige un desarrollo aprobado con receta, así que no es una carga trivial.
      La pantalla de F4 debe avisar explícitamente "sin estándar cargado" cuando toque una de esas.
    - **⚠️ Bloqueante encontrado: faltaban 142 tallas.** El catálogo tenía 13 (`YXS…4XL`) y el
      archivo real usa 155 — las 142 faltantes bloqueaban 583 de las 3,079 filas. Son las mismas que
      F1 dejó fuera con el criterio "se dan de alta conforme aparezca una orden que las necesite";
      resultó que sí están en uso. Sembradas en `seed.ts` (`TALLAS_ADICIONALES`), sin migración de
      schema: la más larga tiene 7 caracteres y la columna es `VARCHAR(10)`.
    - **Selectores de talla agrupados** (`components/shared/select-tallas.tsx`, usado por
      modal-desarrollo, modal-producto y modal-consumo-estandar). Con 155 opciones una lista plana es
      inusable. Dos niveles, ambos pedidos/validados por el usuario:
      1. **"Más usadas" primero**, con las 13 originales. Medido contra el catálogo real: esas 13
         concentran el **80.4%** del uso (la 14ª, `5XL`, baja de 289 filas a 25) — el corte es
         nítido, no una impresión. Se descartó la alternativa de "elegir grupo y después talla":
         obligaría a dos clics siempre, incluso para `L`.
      2. Debajo, el resto por línea de prenda (`Youth·Adulto·Hombre·Mujer·Ladies Fit·Numérica·
         Pantalón·Combinada`), usando el `grupo` que ya existía en el modelo desde F1.
      Cada talla aparece **una sola vez** (las frecuentes no se repiten en su línea: dos ítems con el
      mismo `value` romperían el `<Select>`). Verificado en navegador: 155 opciones, cero duplicados.
    - `orden` se unificó en una sola escala (`base*4` dentro del bloque de su grupo) para que cada
      variante quede junto a su base: `YXS · YS · YS+2 · YS+4 · YM …`. Antes las 13 originales
      conservaban `orden` 1-13 y quedaban todas antes de las nuevas, dejando `YS+2` lejos de `YS`.
    - Columna nueva `recetas.tallas.frecuente` (migración `20260831190000_talla_frecuente` + su
      rollback). Se prefirió una columna a una lista incrustada en el frontend: queda explícita en el
      modelo y **ajustable con un UPDATE**, sin desplegar, cuando el uso cambie. Es solo de
      presentación — no participa de ningún cálculo, la combinación producto+talla se resuelve por
      `nombre`.
    - **⚠️ Bug propio encontrado al correr el import real**: `aplicarImportar()` reventaba con
      `P2028` (transacción expirada a los 5s). La causa era el endurecimiento hecho poco antes —
      re-resolver el solape server-side agregó **una consulta por fila**, o sea ~3,000 idas a la base
      dentro de la transacción. Con 4 filas de prueba no se notaba. Corregido resolviendo **en lote**:
      una sola consulta trae todos los solapes, la resolución ocurre en memoria y la transacción
      queda solo con las escrituras. De 5s (agotado) a **3.6s para 2,982 filas**. Se dejó además
      `timeout: 120s` como red, porque son ~3,000 escrituras.
    - **Atribución**: las 2,982 filas quedaron a nombre del usuario `admin`. El usuario desechable no
      se pudo borrar (`consumo_estandar_creado_por_fkey` es `RESTRICT` — el rastro de auditoría
      protegiéndose, como debe), así que se reasignó `creado_por` antes de borrarlo.
    - ~~**Producción NO tiene nada de esto todavía**~~ — **desactualizado**: al desplegar el
      2026-09-30 se comprobó que producción ya tenía las 158 tallas y 2,985 estándares. Se
      cargaron en algún momento posterior a esta nota. Van cuando se despliegue F4 — la migración y el seed son parte del
      despliegue, y el import de datos es un paso manual aparte.
    - **Sigue sin construirse**: Fase B (backend de captura), C (la pantalla responsive PC/tablet/
      teléfono) y D (espejo a Google Sheets).

  - **F4 — datos de OP reales cargados (2026-08-31), previo a la Fase B.** El usuario aportó
    `OrigenConsumo DIGITEXSA Mig.xlsx` (hoja `DatosOrigen`, el formato vivo de Google Sheets que hoy
    alimenta el cálculo de consumo). Es la misma estructura de 237 columnas de `DataDisev3` pero
    acotada a lo vigente: **253 líneas, 67 OP, 13 productos, 2 clientes, 4 impresoras**.
    - **Convertido con `apps/api/scripts/convertir-origen-consumo.mjs`** a la plantilla del import de
      Órdenes que ya existía, en vez de agregarle al ERP un lector para un formato legacy que va a
      desaparecer. Resultado: **253/253 filas válidas, cero errores**; aplicado en 1s → 67 OP y 253
      líneas nuevas (68 OP en total contando la de ejemplo de F3), 729 combinaciones de talla,
      7,969 piezas.
    - **Las 10 tallas que usa el archivo caben en las 13 de `TALLAS_IMPORT_LINEAS`**, así que el
      límite de esa lista (fija en código) no bloqueó nada. Con 155 tallas en el catálogo, sí es algo
      a revisar cuando aparezca una OP con tallas de hombre/mujer/ladies.
    - **⚠️ 31 códigos de producto estaban truncados en la base**: les faltaba el paréntesis de cierre
      (`BBALL-M (1096` en vez de `BBALL-M (1096)`), heredado del import masivo de productos. No es
      límite de columna — `codigo` es `VARCHAR(40)` y los truncados miden 13-16. El usuario confirmó
      que el paréntesis sí es parte del código. Corregidos con un UPDATE, tras verificar: cero
      colisiones con códigos existentes, cero cotizaciones/consumo estándar/líneas de OP afectadas, y
      **ninguna FK apunta a `productos.codigo`** (todas usan `id_producto`), así que renombrar es
      seguro. Sin esto, 59 líneas de `UA-FB03MP(M-L-X)` no habrían resuelto.
    - **Cliente `UNDER ARMOUR` creado** (código 411). Los datos admitían dos lecturas: la columna
      CLIENTE del legacy mezcla cliente con línea de producto (ver §2.3 de ANEXO_A), y los productos
      `UA-*` están asignados a BSN SPORTS en la base, lo que sugería que Under Armour fuera una línea
      de BSN. **El usuario confirmó que es cliente aparte.**
    - **Dos columnas van deliberadamente vacías en el archivo convertido**:
      - `Desarrollo`: el origen usa `3082/25` y la base `2500003082` — el mismo desarrollo en dos
        notaciones. El import valida que coincidan, así que escribirlo habría rechazado las 253
        filas. El código de producto es la llave confiable y el producto ya tiene su desarrollo
        registrado (ahora con FK, es autoritativo).
      - `Línea de producto`: un primer intento puso ahí el nombre del cliente. Como Under Armour es
        el cliente, eso habría creado una línea espuria — y peor, el import exige que la línea exista
        para ese cliente, así que habría rechazado todo. Detectado revisando el archivo generado
        antes de importarlo.
    - **Dato que condiciona el diseño de la Fase C**: de las 729 combinaciones producto+talla
      cargadas, **175 (24%) no tienen consumo estándar** — 66 de las 253 líneas están afectadas. El
      aviso "sin estándar cargado" no es un caso de borde sino algo cotidiano: debe mostrarse como un
      estado normal de la línea que impide enviarla, no como un error.
    - Autoría de las OP y líneas reasignada al usuario `admin` (el usuario de prueba desechable no se
      puede borrar mientras sea `creado_por`, por la FK `RESTRICT`).

  - **F4 — Fase B (backend de captura) completada, 2026-08-31.** Módulo nuevo
    `apps/api/src/modules/costeo-consumo-papel/`, con los permisos que ya existían desde F1
    (`costeo.consumo.ver` / `.capturar` / `.anular` — sin permiso nuevo).
    - `GET /costeo/consumo-papel/orden/:codigo` — la OP con sus líneas, tallas y cantidades, el
      estándar vigente resuelto y el consumo YA calculado en el servidor (convención #1). Devuelve
      por línea tres estados que la pantalla necesita: `completa` (todo enviado), `sinEstandar`
      (nombres de las tallas sin estándar) y `enviable`.
    - `POST /costeo/consumo-papel` — captura una línea completa. `PATCH /:id/anular` con el mismo
      patrón `anulado_en` de Reposiciones.
    - **Las tres fórmulas salieron del `Código.gs` legacy, no de interpretación** (líneas 183-205):
      `consumo = estándar_yardas * cantidad` (columna M), `enguiamiento = cantidad * 0.084375`
      (columna K), `en blanco = cantidad * 0.6` (columna L). **La tercera corrigió un supuesto
      previo**: el "en blanco" se calcula sobre la CANTIDAD, no sobre el consumo — calcularlo sobre
      el consumo habría dado un número muy distinto.
    - El rollo NUNCA se teclea ni se acepta del cliente: se resuelve con `fn_rollo_en(impresora,
      fecha)` y de ahí sale el tipo de papel, igual que Reposiciones. Si no hay rollo montado en ese
      instante se rechaza con 409 en vez de guardar un dato indeterminado.
    - Se guarda `id_consumo_estandar` (corrección #4 de §6.2): el recosteo futuro puede reproducirse
      con la versión del estándar que regía ese día, no con la de hoy.
    - `procesada_en` se marca en la línea en vez de borrar el origen (corrección #3).
    - **Columna nueva `costeo.linea_produccion.factor_enguiamiento`** (migración
      `20260831210000_linea_factor_enguiamiento` + rollback), default `0.084375`. Es la corrección #2
      de §6.2: la constante deja de estar incrustada en el código y pasa a ser un default
      configurable por línea. No confundir con `enguiamiento_yd`, que es el total que Diseño teclea
      y que F4 usa solo como contraste.
    - **⚠️ Bug propio, corregido: la idempotencia no puede hacerse con try/catch en Postgres.** El
      primer intento atrapaba el `P2002` del índice único parcial y seguía con la talla siguiente —
      patrón que funciona en otros motores, pero en Postgres **una sentencia fallida aborta la
      transacción entera** (`25P02: current transaction is aborted`), así que reenviar una línea ya
      procesada devolvía 500. Corregido consultando antes qué tallas ya están enviadas y salteándolas;
      el índice único sigue siendo la garantía real ante concurrencia. Habría alternativa con
      SAVEPOINT, pero consultar antes es más simple y además permite informar qué se salteó.
    - **Verificado con curl contra las 68 OP reales** (usuario desechable, borrado al terminar):
      lectura de OP con líneas enviables y no enviables, captura exitosa con cálculo verificado a mano
      contra SQL (2XL: 2 × 0.9097 = 1.8194; enguiamiento 2 × 0.084375 = 0.1688), rechazo 400 de una
      línea sin estándar nombrando las tallas faltantes, reenvío idempotente
      (`{creadas: 0, yaEstaban: [...]}`), anulación y doble anulación (409). Datos de prueba borrados.
    - **Nota de proceso**: durante las pruebas se anuló por error una reposición preexistente (se usó
      `min(id_consumo_papel)` sin verificar cuál era). Se detectó al revisar los totales por rollo,
      que no cuadraban, y se revirtió. Al probar sobre una base con datos de sesiones anteriores,
      conviene elegir los ids a tocar explícitamente, no por agregación.
    - **Falta**: Fase C (pantalla responsive PC/tablet/teléfono) y D (espejo a Google Sheets).

  - **F4 — Fase C (pantalla "Envío de órdenes impresas") completada, 2026-08-31.**
    `apps/web/src/features/costeo-consumo/`, ruta `/costeo/consumo`, ítem de sidebar "Envío de
    impresas" gateado por `costeo.consumo.ver`.
    - **Un solo flujo para los tres tamaños, no tres pantallas.** El usuario pidió que funcionara en
      PC, tablet y teléfono. En vez de una tabla ancha (que en teléfono obliga a scroll horizontal) o
      tres implementaciones, la pantalla usa **tarjetas que reflowean**: 1 columna en teléfono, 2 en
      tablet (`md`), 3 en escritorio (`xl`). La unidad de decisión es la LÍNEA, así que cada tarjeta
      se basta a sí misma para responder "¿es ésta?". Verificado con Playwright en 390×844, 820×1180
      y 1500×950: **cero desborde horizontal** en los tres.
    - **Campos mostrados** (criterio: lo mínimo para confirmar con certeza qué se está descontando):
      LINE, item, desarrollo, impresora, tipo de papel, tallas con cantidad, y el consumo desglosado
      en estándar + enguiamiento + en blanco. **Deliberadamente fuera**: fechas de cliente/entrega,
      prioridad, imagen, estatus y descripción larga — existen en la OP y se ven en Órdenes, pero acá
      competirían por atención en el momento de descontar papel, y en teléfono son ruido.
    - **Tres señales, que son las que evitan el error caro**:
      1. **"Falta estándar"**: badge, las tallas afectadas marcadas una por una en la grilla, botón
         deshabilitado y el motivo escrito. Con los datos reales aparece en 66 de 253 líneas (24% de
         las combinaciones), así que se trató como **estado normal**, no como error.
      2. **"Ya enviada"**: tarjeta atenuada, sin botón. El índice único lo impide igual en la base,
         pero verlo antes es mejor que un 409.
      3. **Contraste de enguiamiento**: si lo que Diseño tecleó difiere en más de 0.15 yd del
         calculado, se avisa. Ese dato antes no se usaba para nada.
    - La cabecera de la OP es `sticky`: identifica lo que se está por descontar y queda a la vista
      mientras se recorren las líneas. Trae el resumen (líneas, por enviar, enviadas, sin estándar).
    - El buscador acepta solo el correlativo (`10345`) o el código completo, reusando
      `normalizarCodigoCosteo` de F3. `inputMode="numeric"` para que el teléfono abra el teclado
      numérico.
    - Al capturar se invalida también la query de Rollos: el consumo descuenta del rollo montado y el
      panel de Gestión de Rollos mostraría papel disponible desactualizado.
    - **Verificado con clic real en el navegador** (no solo curl): buscar OP → enviar una línea →
      mensaje "2 talla(s) enviada(s)" sin errores de consola, y en la base los cálculos exactos
      (2XL: 2 × 0.9097 = 1.8194; enguiamiento 0.1688), el rollo resuelto solo (montaje 11), la
      versión del estándar guardada y `procesada_en` marcada. Datos de prueba borrados; las 5
      reposiciones preexistentes quedaron intactas.
    - **Falta**: Fase D (espejo a Google Sheets hacia la hoja "Datos"/ConsumosFinal, reusando
      `GoogleSheetsService`, llenando las columnas que Reposiciones deja vacías).

  - **F4 — 4 hallazgos del usuario probando la pantalla, corregidos (2026-09-01)**:
    1. **La tabla de Consumo Estándar se cortaba en la columna Talla.** Tenía sus 6 columnas pero sin
       contenedor con scroll ni anchos fijos: la descripción del producto empujaba la tabla más allá
       del ancho de la ventana y las columnas de fecha quedaban invisibles, sin señal de que hubiera
       más. Mismo defecto y mismo arreglo que las tablas de Gestión de datos: `table-fixed` con
       anchos en porcentaje, `min-w`, contenedor `overflow-x-auto` y `break-words` en la descripción.
    2. **⚠️ `UA-FB03MP(M-L-X)` aparecía sin consumo estándar — error de secuencia propio.** El import
       de los 2,982 estándares se corrió ANTES de corregir los 31 códigos truncados, así que las
       filas de ese producto cayeron entre las 97 rechazadas por "producto no existe" (la base tenía
       `UA-FB03MP(M-L-X` sin el paréntesis). Al corregir los códigos nunca se reimportó. Resuelto
       reimportando: +3 filas (M, L y XL — justo las tallas que usan sus líneas de OP), las 2,982
       existentes corregidas en el lugar sin duplicar, y la OP `26OP010345` pasó de 2 líneas
       bloqueadas a 0. **De los 31 códigos corregidos solo ése está en el archivo de estándares**;
       los otros 30 siguen sin estándar por ausencia en el archivo, no por el truncamiento.
       *Lección*: si se corrigen códigos de producto después de un import que los resuelve por
       código, hay que reimportar — el import no se entera solo.
    3. **La pantalla obligaba a adivinar qué OP existen.** Solo tenía el buscador por código, así que
       sin saber de memoria los números no había forma de encontrar trabajo. Se agregó
       `GET /costeo/consumo-papel/pendientes?idImpresora=` + `components/panel-pendientes.tsx`: panel
       arriba con selector de impresora que lista las OP con líneas sin enviar (líneas, piezas,
       cliente), y un clic abre la orden. Con los datos reales ofrece 53 órdenes.
       Dos decisiones al construirlo: el backend consulta **líneas y no órdenes**, porque una misma OP
       puede repartirse entre varias impresoras y agrupar por OP mostraría trabajo de otra máquina; y
       el criterio de "pendiente" es *no tener ningún consumo vigente*, **no** `procesada_en` — esa
       marca se pone en el primer envío aunque queden tallas sueltas.
    4. **Pregunta del usuario: sí queda registrado quién envía.** `consumo_papel.creado_por` es
       **NOT NULL** (no puede quedar vacío) junto con `creado_en`; al anular se guardan
       `anulado_por`, `anulado_en` y el motivo. Además se escribe un registro en `core.auditoria`.
       Verificado contra el schema real. Esa FK es lo bastante estricta como para impedir borrar un
       usuario que haya creado datos: hay que reasignar `creado_por` primero.

  - **F4 — envío masivo, panel ordenado y carga de rollos por plantilla (2026-09-01/02)**, todo a
    partir de pruebas del usuario sobre la pantalla real:
    1. **El panel de pendientes saturaba la pantalla** — listaba las 53 órdenes como un muro plano
       de botones sobre el resto del contenido. Ahora se agrupa **por impresora** en secciones
       colapsables (reusa `GrupoColapsable`), que es como piensa el operario ("¿qué me toca en la
       MS 2?"), tiene buscador propio (orden/cliente/producto) y **se colapsa solo al elegir una
       orden** — vuelve con "Ver trabajo pendiente". Dos detalles encontrados al verificar: el
       encabezado contaba órdenes sumando por grupo (una OP repartida entre dos impresoras se
       contaba dos veces) y decía "1 órdenes". `defaultAbierto` de `GrupoColapsable` **solo se lee
       al montar**, así que la `key` incluye si hay búsqueda activa: sin eso, filtrar dejaba los
       resultados escondidos detrás de un clic.
    2. **Envío masivo** — checkbox por línea, "Seleccionar todas (N)" y "Enviar seleccionadas (N)".
       Solo se puede marcar lo enviable (marcar algo bloqueado o ya enviado solo generaría fallas
       en el resumen). Cuando la orden abarca más de una impresora aparece además un botón por
       máquina, para no mezclarlas sin querer — en los datos reales hoy ninguna OP se reparte, pero
       el modelo lo permite. El endpoint pasa a recibir `idsLineaProduccion: number[]` (máx. 500) y
       **procesa cada línea en su propia transacción a propósito**: si se mandan 50 y 3 fallan
       porque su impresora no tenía rollo montado, no tiene sentido perder las 47 buenas. Devuelve
       `{enviadas, yaEstaban, fallidas}` y la pantalla agrupa los motivos, que se repiten mucho.
    3. **La fecha de impresión no tenía control detrás.** El error del servidor ya decía "montá el
       rollo primero, **o corregí la fecha**", pero no había forma de corregirla: el DTO aceptaba
       `fecha` desde F4-B y el frontend nunca la mandaba. Es el caso normal de una orden impresa
       ayer, con ese rollo ya desmontado. Se agregó un campo "Fecha y hora de impresión" (vacío =
       ahora) en la barra de acciones, con el aviso de que se descuenta del rollo montado **en ese
       momento**, no del actual. Se manda como instante completo (`toISOString()`) porque
       `datetime-local` da `2026-09-02T14:30` sin zona y el servidor guarda `timestamptz`. Se
       limpia al abrir otra orden: una fecha vieja olvidada descontaría del rollo equivocado sin
       que nada lo delate. Verificado montando y desmontando un rollo de prueba en MS 1: sin fecha
       falla con el mensaje del usuario, con la fecha del montaje pasado entra y queda ligado a
       **ese** `id_montaje_rollo`.
    4. **Gestión de Rollos no tenía import ni plantilla** — era el único módulo sin ellos, y es lo
       que bloquea todo el flujo: sin rollos no hay montaje, y sin montaje no se puede enviar nada.
       `GET /costeo/rollos/plantilla-importar` + `importar/preview` + `importar/aplicar`, gateadas
       las 3 con `costeo.rollo.ingresar` (el mismo permiso que ya exige el alta manual, sin permiso
       nuevo), registrada la de preview en `RUTAS_IMPORT_EXCEL` de `main.ts`. Frontend: botón
       "Importar plantilla" en la pestaña Ingreso a bodega, reusando `ImportPreviewDialog`.
       - **Una fila = factura + tipo de papel + cantidad**, no una fila por factura: una factura
         real del proveedor puede traer más de un tipo de papel (el `editarIngreso` de F2 ya lo
         contemplaba por rollo). Repetir el número de factura en varias filas las agrupa en un solo
         `factura_papel` con los rollos numerados corridos — verificado: 3+2 rollos de dos papeles
         distintos quedaron como una factura con `total_rollos = 5` y secuencias 1-5.
       - La plantilla lleva una **hoja "Tipos de papel"** con los códigos activos: sin eso hay que
         adivinarlos, que es justo lo que deja filas pendientes.
       - Reglas del preview, una por regla verificada con un archivo de prueba: tipo de papel
         inexistente/inactivo, fecha no interpretable (distinguida de celda vacía, mismo criterio
         que Consumo Estándar), cantidad no entera o ≤ 0, costo negativo, factura ya cargada en la
         base, **misma factura con dos fechas distintas** dentro del archivo, y **fila repetida
         exacta** (pegar dos veces duplicaría los rollos en silencio; repetirla con otro tipo de
         papel sí es válido y no se marca).
       - `aplicar` **re-resuelve todo server-side** (tipo de papel por código, inexistencia de la
         factura) — el preview corre en el servidor pero su salida pasa por el navegador. Probado
         con POST directo: tipo inexistente → 400, cantidad negativa → 400, factura de 40
         caracteres → 400 (la columna es `VARCHAR(30)`), y nada se creó en ninguno de los casos.
    5. **El error de "sin rollo montado" ahora lleva al arreglo.** El usuario aclaró que esperaba
       que la fecha fuera simplemente el momento de presionar "Enviar" — y **eso es exactamente lo
       que pasa por defecto** (`dto.fecha ? new Date(dto.fecha) : new Date()`, el campo nuevo va
       vacío). Lo que confundía era el mensaje: ponía "montá el rollo primero, o corregí la fecha"
       con las dos salidas al mismo nivel, cuando montar el rollo es la que aplica casi siempre y
       ajustar la fecha es la excepción (orden impresa antes, con ese rollo ya desmontado). Ahora
       el mensaje **nombra la impresora** y ordena las dos salidas, y el aviso de la pantalla trae
       dos botones: "Ir a montar el rollo" (enlaza a `/costeo/rollos?tab=montaje`) y "Ajustar la
       fecha de impresión" (abre el campo, sin navegar). El backend lanza una `ConflictException`
       con **respuesta estructurada** (`{message, motivo: 'SIN_ROLLO_MONTADO', idImpresora}`) y
       `capturarLote` la propaga como `sinRollo: true` en la falla — comparar el texto del mensaje
       en el frontend se rompería al reescribirlo. `rollos-page.tsx` pasó a leer la pestaña de
       `?tab=` (`useSearchParams`, `<Tabs>` controlado), **validada contra los permisos**: un
       `?tab=montaje` con un rol sin `costeo.rollo.montar` cae en Panel de estado en vez de dejar
       la página vacía — verificado con un usuario BODEGUERO.
    6. **Dos defectos de layout corregidos de paso**, ambos preexistentes: el `<Table>` de
       `ImportPreviewDialog` empujaba el diálogo más ancho que la ventana en pantallas angostas —
       un hijo flex no baja de su ancho de contenido sin `min-w-0`, así que la tabla no scrolleaba
       adentro de su contenedor (afecta a los 6 imports del proyecto, no solo a éste); y en
       `tarjeta-linea.tsx` el `flex-wrap` mandaba el badge de estado a su propia línea cuando la
       descripción era larga.
    - Verificado en navegador (Playwright) a 1440, 820 y 390 px, y con curl usando usuarios de
      prueba desechables (ADMIN y uno sin `costeo.rollo.ingresar` → 403 en las 3 rutas). Toda la
      data de prueba borrada al terminar. **Nota**: la pantalla de Gestión de Rollos en sí sigue
      desbordando a 390 px (es de F2, nunca se hizo responsive) — el diálogo de import ya no, pero
      la página que lo contiene sí; queda pendiente si se quiere usar desde teléfono.

  - **Despliegue a producción y tres pendientes menores cerrados (2026-09-21)**:
    1. **`4c3d9f3` desplegado en `192.168.2.13`** (envío masivo, fecha corregible, import de rollos
       por plantilla). Sin migraciones ni cambios de seed, así que fue `git pull` + build +
       `pm2 restart`: `migrate deploy` reportó "No pending migrations". Verificado desde fuera —
       `/` redirige a `/erp/`, el frontend sirve 200 y las tres rutas nuevas de import devuelven
       401 sin token; en el log de arranque, **110 rutas, todas declarando su acceso**. *Nota al
       verificar con curl*: mandarle GET a una ruta POST da 404 en Nest y parece "no existe" —
       hay que usar el método correcto antes de diagnosticar nada.
    2. **Atajo desde "Envío de impresas" hacia Órdenes de Producción.** Faltaba el camino inverso:
       quien no encuentra su OP no tenía cómo saber que las órdenes se cargan en otro módulo (el
       usuario lo buscó en Gestión de Rollos, que es de rollos). Aparece en dos lados, gateado con
       `costeo.orden.ver`: en el aviso de "no existe la OP" y en el estado vacío del panel de
       pendientes. En el panel solo se muestra **si no hay búsqueda activa** — con un filtro puesto,
       "no hay nada" significa que ese filtro no matchea, y ofrecer el atajo ahí confunde.
       `PanelPendientes` recibe el atajo como prop `pieVacio` en vez de construirlo: depende de
       permisos y rutas, que no son asunto de ese componente.
    3. **La tira de pestañas desbordaba la ventana en teléfono** (`components/ui/tabs.tsx`, afecta
       a Gestión de Rollos y a Gestión de datos, los dos consumidores de `Tabs`). No era el
       contenido de las pestañas: la tira es `w-fit` y con 4 pestañas medía 430px contra 358
       disponibles. Ahora se limita al ancho del padre y scrollea, con `shrink-0` en los triggers
       para que scrollee de verdad en vez de aplastarse (ya traían `whitespace-nowrap`, el texto se
       habría salido del botón). Cuando las pestañas entran no cambia nada — verificado a 820 y
       1440 px.
       - **⚠️ Trampa encontrada a mitad de camino**: con `overflow-x-auto`, el `justify-center` que
         traía la tira empujaba el primer ítem a un **offset negativo** (medido: la primera pestaña
         en `x=-17`), fuera del alcance del scroll — se veía cortada y no había forma de llegar a
         ella. Centrar no hacía nada de todos modos, porque la tira es `w-fit`/`h-fit` y nunca le
         sobra espacio, así que pasó a `justify-start`. Documentado en el componente, que es un
         primitivo de shadcn modificado.
       - De paso, en Gestión de datos las filas de botones de acción de `tab-insumos.tsx` y
         `tab-precios.tsx` eran `flex gap-2` sin `flex-wrap` y también se salían. Las tres páginas
         (Rollos, Gestión de datos, Envío de impresas) ahora entran a 390, 820 y 1440 px.
    4. **`.gitignore`: los `.xlsx` de `apps/api/scripts/` no estaban ignorados.** El directorio se
       versiona porque ahí vive `convertir-origen-consumo.mjs`, así que el `Origen.xlsx` (693 KB con
       órdenes, clientes y precios reales) y su salida quedaban como untracked — un `git add -A` los
       habría subido al repo de GitHub.
    5. **Decisión del usuario: la plantilla de Órdenes se queda con 13 tallas.** Sigue sin poder
       cargar una OP con tallas de hombre/mujer/ladies (el catálogo tiene 155), pero con los datos
       de hoy no bloquea nada. Revisar cuando aparezca una OP que las use.

  - **Costos de los 4 productos reales: local y producción quedaron iguales (2026-09-22)**. Venían
    divergiendo desde el despliegue de agosto. Toda la diferencia salía de dos cosas, y **una de las
    dos la diagnostiqué al revés** — queda anotado para que nadie repita el error:
    1. **Una línea de receta de más en local, que sí era basura**: `BSN-FB01N` tenía
       `173001 PAPEL TISSUE, consumo 99, sin área` además de la legítima (`1.525`, área
       Transferencia). 99 yardas de papel tissue por camiseta no tenía sentido al lado de 1.525, y
       venía del backfill de `producto_insumos` (`id_desarrollo_insumo = 1`, la fila más antigua de
       la tabla). Producción nunca la tuvo. **Borrada por el usuario**; aportaba Q78.16.
    2. **⚠️ El precio de `174014 WARP 340 GRS` NO estaba mal en local: Q9.99 es el precio real**,
       confirmado por el usuario. Yo había concluido lo contrario —que el bueno era el `44.713811`
       de producción— razonando que 44.71 "tiene cara de promedio ponderado" y 9.99 es
       "sospechosamente redondo". **Eso era una inferencia mirando el número, no un dato**, y
       resultó falsa: el valor viejo de producción era el desactualizado. Producción ya quedó
       corregida a 9.99.
    **Estado final, verificado en ambos lados**: `BSN-FB01ESPN 98.8343 · BSN-FB01N 50.7940 ·
    BSN-FB02NB 47.0583 · BSN-YFB02NB 44.7118`, idénticos.
    - ⚠️ **Esos cuatro números son la foto del 2026-09-22 y YA NO son los vigentes.** El 2026-09-24
      el usuario actualizó precios de insumos (`core.auditoria`: `insumos | UPDATE | admin`), así
      que en local hoy dan `99.0771 · 70.8427 · 75.1541 · 72.8077`. Es actividad normal de negocio,
      no una regresión. **No usar la lista de arriba como control de integridad** — si un análisis
      futuro la toma como "lo correcto" va a diagnosticar un problema que no existe; para comparar
      local contra producción hay que sacar la foto de los dos lados en el momento. No hace falta tocar nada más, y **si un
    análisis futuro vuelve a marcar el 9.99 como sospechoso, está equivocado**.
    - *Lección de método*: "número redondo" no es evidencia de dato de prueba. Cuando el dato es de
      negocio y no hay forma de verificarlo contra el sistema (acá `costeo.insumo_costo` está vacía
      —nada la escribe todavía— así que no había historial que consultar), hay que **preguntar antes
      de recomendar**, no razonar desde la forma del número.
    - *Lección operativa*: dar una ruta de clics sin nombrar el ambiente hizo que un cambio cayera en
      producción por error (`192.168.2.13` en vez de `localhost:5173`), justo después de una sesión
      trabajando contra el servidor. **Nombrar siempre la URL completa en cada paso.** Se detectó
      comparando `core.auditoria` de los dos lados, que fue lo que reconstruyó la secuencia exacta —
      vale la pena mirar ahí primero cuando un cambio "no aparece".
    - La pantalla de Precios (Gestión de datos → Precios de insumos) **no tiene ningún bug**,
      verificado con clic real: el botón pasa de `Guardar cambios (0)` deshabilitado a
      `Guardar cambios (1)` al escribir y responde "1 precio(s) actualizado(s)". Ese contador entre
      paréntesis es la señal de si hay algo pendiente de guardar. Ojo: guarda el precio y lo registra
      en `core.auditoria`, pero **no** crea versión en `costeo.insumo_costo`.

  - **Cinco tallas combinadas agregadas a la plantilla de Órdenes, y decisiones de cierre
    (2026-09-22)**:
    1. **La plantilla pasó de 13 a 18 tallas** (30 → 35 columnas). Las nuevas son combinadas —
       cubren un rango en una sola prenda, no dos prendas: `YS-YM`, `YL-YXL`, `2XS-XS`, `S-M`,
       `L-XL`. De las cinco, **solo `S-M` y `L-XL` existían** en el catálogo; las otras tres se
       sembraron (`TALLAS_ADICIONALES` en `seed.ts`), 155 → 158 tallas.
       - **⚠️ Las tallas nuevas SIEMPRE van al final de `TALLAS_IMPORT_LINEAS`.** El parser lee
         desde la columna 18 (`IDX_TALLA_INICIO`) y las tallas son las últimas columnas, así que
         agregar al final deja seguir cargando los archivos ya armados con la plantilla vieja: las
         columnas que les faltan se leen vacías y se saltan. **Insertar en el medio correría todas
         las siguientes y haría que un archivo viejo cargue cantidades en la talla equivocada, en
         silencio** — el peor modo de falla posible acá. Queda advertido en el comentario de la
         constante.
       - Verificado con el `destino.xlsx` real de 30 columnas (el convertido de OrigenConsumo): las
         253 filas siguen leyendo sus tallas idénticas (fila 1 = M 8, L 19, XL 8). Los 253 "errores"
         que devuelve son el detector de duplicados — ese archivo ya se importó en agosto —, no una
         regresión. Y con un archivo nuevo usando `YS-YM`/`YL-YXL`/`L-XL`: preview sin errores,
         aplicar creó la OP, y la base quedó con 4/6/9 contra las tallas correctas. Datos de prueba
         borrados.
       - Al grupo `COMBINADA` se le dio un `orden` lógico (youth primero: 1162→1170) en vez de
         compartir todas el 1160, que las dejaba alfabéticas en el selector de tallas.
    2. **`Football.png` se queda.** Se llegó a borrar por el aviso de "escudo de la NFL" que traía
       este archivo desde una sesión anterior, y se revirtió al revisarla de verdad: el usuario ya la
       había editado (es la última de tres versiones suyas) y el emblema que queda no es una marca
       legible. Ver el punto 2 de "Pendiente ahora mismo" arriba para el detalle. *Lección*: antes de
       borrar un asset por un aviso heredado, **mirar el archivo** — el aviso no decía cuál de las
       versiones del usuario estaba en el repo, y resultó ser la ya corregida.
    3. **Decisión del usuario: el doble conteo en los Dashboards no es riesgo hoy.** La pantalla de
       Envío de impresas todavía no se usa en producción, y cuando se use será en un solo lado. El
       aviso de la Fase D queda como contexto, no como pendiente.
    4. **Decisión del usuario: el repositorio de `01_erp` NO se borra.** Simplemente no se toca más.
       Queda como respaldo frío; la app sigue apagada desde el 2026-08-31.

  - **`montaje_rollo.desmontado_por` — quién cerró el rollo (2026-09-22)**. Pregunta del usuario:
    si un rollo dura varios días y lo desmonta otro operario, ¿cómo queda registrado? Respuesta que
    había: **quedaba solo en `core.auditoria`**, no en la tabla — `desmontar()` ya registraba el
    UPDATE con su `id_usuario`, pero `montaje_rollo` tenía `creado_por` y nada más, así que
    responder "¿quién cerró este rollo?" exigía SQL a mano y ninguna pantalla lo mostraba.
    - **No era una decisión, era una asimetría**: las otras tablas con acción de cierre
      (`consumo_papel`, `reposicion`) sí guardan los dos actores (`creado_por` + `anulado_por`).
    - **Por qué importa más de lo que parece**: el desmontaje es donde se teclea `yardas_finales`, y
      de ahí sale la merma (usadas físicas − consumo registrado). Es una cifra de la que alguien
      responde. El usuario aclaró que en el uso normal cada operario tiene su impresora asignada y
      monta/desmonta él mismo — los cruces son la excepción —, pero quiere el registro para saber
      quién hace su trabajo, y **pidió un reporte de estas transacciones para cuando se construya el
      módulo de Reportes** (pendiente, no hecho acá).
    - Migración `20260922160000_montaje_desmontado_por` (+ `rollback.sql`): columna nullable con FK
      `RESTRICT` hacia `core.usuarios`, más `CHECK (desmontado_por IS NULL OR desmontado_en IS NOT
      NULL)` — impide el estado imposible de "alguien desmontó algo que sigue montado"; no exige lo
      inverso porque el histórico previo puede no tener autor.
    - **Backfill desde la auditoría**: el dato ya existía ahí, así que la migración lo recupera con
      una subconsulta correlacionada sobre `core.auditoria`. En local recuperó el único montaje
      histórico desmontado. **Producción tenía 0 montajes** (Gestión de Rollos no se ha usado ahí
      todavía), así que allá la migración es puramente estructural.
    - **Ventaja real sobre dejarlo solo en auditoría**: la FK `RESTRICT` protege el rastro. En
      `core.auditoria` el `id_usuario` es `ON DELETE SET NULL` — borrar un usuario borra su nombre
      del histórico, y se vio pasar con los usuarios de prueba de sesiones anteriores. Con la
      columna, la base directamente impide borrar a quien desmontó (verificado).
    - `detalleMontaje()` devuelve ahora `montadoPorUsuario` y `desmontadoPorUsuario` resueltos. Los
      nombres se traen con una consulta aparte y no con `include` porque `creadoPor`/`desmontadoPor`
      son enteros **sin `@relation`** a propósito desde F1 (evitar ~12 arrays inversos en
      `core.Usuario`). El modal de desmontaje muestra "Montado por X" antes de cerrar.
    - **⚠️ Al aplicar la migración por primera vez falló con `42P10`**: el backfill usaba
      `UPDATE ... FROM LATERAL (...)` referenciando la tabla destino, que Postgres no permite. El
      DDL sí se había aplicado, así que la migración quedó **a medias y marcada como no terminada**,
      lo que bloquea las siguientes. Se resolvió corriendo su `rollback.sql`, marcándola con
      `prisma migrate resolve --rolled-back`, corrigiendo el SQL y reaplicando. *Lección*: un
      `migrate deploy` que falla a mitad no deja la base como estaba — hay que revisar qué quedó
      aplicado antes de reintentar.
    - Después del cambio de schema hizo falta **`prisma generate` explícito**: el typecheck fallaba
      con "desmontadoPor no existe". Es el mismo tropiezo ya documentado en el despliegue de agosto.
    - **Verificado simulando el caso real**: dos usuarios desechables, uno monta y el otro desmonta.
      La respuesta de la API trae los dos nombres, la base guarda los dos ids, y borrar al que
      desmontó lo rechaza la FK. Montaje y usuarios de prueba borrados al terminar.
    - **Por qué "Yardas finales" arranca VACÍO en el desmontaje (pregunta del usuario, 2026-09-23)**.
    Propuso precargarlo con el restante calculado para no tecleárselo a mano. **No se hizo, y no es
    por seguridad**: ese campo es la lectura **física** del rollo, y la merma sale exactamente de su
    diferencia contra lo que el sistema calculó
    (`merma = (yardasAlIniciar − yardasFinales) − consumoEsteMontaje`). Precargarlo con el restante
    —que es `yardasAlIniciar − consumoEsteMontaje`— da **merma 0 por construcción**: cualquiera que
    confirme sin mirar deja un 0, y la métrica entera pierde sentido. Es el caso clásico de un
    default que parece cómodo y anula la medición que justifica el campo.
    - Lo que **sí** se hizo, porque la fricción que señaló es real: un atajo de un clic
      —*"Coincide con lo calculado (1040.43 yd) — usalo solo si no hubo merma"*— que llena el campo
      con el restante. Mismo ahorro de tecleo, pero como **acto deliberado**, no como valor que
      aparece solo.
    - La merma ya se recalculaba en vivo al teclear; ahora además **avisa cuando es negativa**
      ("Negativa: revisá la lectura"). Una merma negativa significa que se usó menos papel del
      registrado como consumido — no es desperdicio, es un dato que no cuadra: o la lectura está
      mal, o se cargó consumo de más.
    - Verificado con clic real: campo vacío al abrir, merma "—" sin lectura, el atajo deja 0.00,
      una lectura menor da merma positiva (1030 → +10.43) y una mayor la marca en rojo
      (1080 → −39.57).

  - **Pestaña "Historial" nueva en Gestión de Rollos** (`components/tab-historial.tsx` +
      `GET /costeo/rollos/montajes`, gateada con `costeo.rollo.historial`). El usuario probó montar y
      desmontar y preguntó dónde veía el resultado: **el dato se guardaba pero no había pantalla**.
      El Panel de estado solo muestra el montaje VIGENTE de cada impresora, así que al desmontar el
      registro desaparecía de la vista, y `GET /costeo/rollos/:id` —que sí devuelve el historial del
      rollo— no lo consumía nadie en el frontend.
      - Una fila por montaje, del más reciente al más antiguo, con impresora, rollo, quién montó y
        cuándo, quién desmontó y cuándo, consumo de esa sesión y yardas finales. Filtro por
        impresora.
      - Badge **"Cambio de turno"** solo cuando lo cerró alguien distinto del que lo montó. Lo
        normal es que sea la misma persona (cada operario tiene su impresora), así que se marca la
        excepción y no el caso corriente — que es justo lo que el usuario quiere poder ubicar.
      - Los nombres se resuelven en **un solo lote** para toda la lista, y el consumo con el
        `consumoPorMontajeIds()` que ya existía: nada de una consulta por fila.
      - Es la base del reporte de transacciones pendiente. Verificado en navegador a 1440 y 390 px,
        sin desborde ni errores de consola, mostrando los 4 montajes reales de la base.

  - **Historial restringido, pantalla renombrada y acceso de operarios (2026-09-25)**, todo a
    partir de pruebas del usuario con un usuario real por rol:
    1. **Permiso nuevo `costeo.rollo.historial`.** El usuario pidió que el Historial fuera por ahora
       solo para administradores; estaba gateado con `costeo.rollo.ver`, que es lo mismo que el
       Panel de estado, así que lo veía cualquier operario. Vive en `PERMISOS_COSTEO`, con lo cual
       lo reciben ADMIN y ADMIN_IT_COSTEO y ningún rol granular de planta (esos listan sus permisos
       uno por uno). Abrirlo después es agregarlo a un rol desde `/usuarios`, sin tocar código. La
       pestaña del frontend se oculta con el mismo permiso — el endpoint ya rechazaba, pero la
       pestaña se veía igual (mismo patrón de bug ya corregido antes en Ingreso a bodega).
    2. **"Envío de impresas" → "Impresión de OPs"** en el sidebar y en el `<h1>` de la página. El
       código de dos letras del ítem pasó de `EI` a `IO`, que había quedado del nombre viejo.
    3. **Operador Impresión y Diseño ganaron `costeo.consumo.ver` + `costeo.consumo.capturar`.**
       El usuario notó que no veían "Impresión de OPs": montaban el rollo pero no podían registrar
       lo que imprimían, que es justamente su trabajo. Sin `costeo.consumo.anular` (corregir un
       envío ya hecho es de supervisión) y **sin `costeo.orden.ver`** — las OP las cargan
       Diseño/Analista por import, no el operario; el efecto visible es que no les aparece el
       atajo "Ir a Órdenes de Producción" cuando una OP no existe.

  - **Login: un usuario con varios roles en la misma empresa los usa TODOS a la vez
    (2026-09-25)**. El usuario reportó que a `santiago` —3 roles en Digitexsa + 1 en la otra
    empresa— el login le pedía elegir **uno**, y para cambiar de tarea tenía que cerrar sesión y
    volver a entrar.
    - **El diagnóstico fue el contrario de lo que parecía**: `claimsParaEmpresa()` **ya unía** los
      roles y permisos de todas las asignaciones del usuario en la empresa elegida. El bug estaba
      en `empresasActivasDe()`, que devolvía **una fila por asignación** en vez de una por empresa,
      con un campo `rol` en singular. Consecuencias: la pantalla mostraba la misma empresa repetida
      3 veces y parecía un **selector de rol**, y `login()` —que autoselecciona cuando hay
      exactamente 1 entrada— lo obligaba a elegir aunque hubiera **una sola empresa**. Es decir,
      elegir "OPERADOR_IMPRESION" ya le daba los 3 roles; lo que estaba mal era lo que la pantalla
      le decía.
    - `EmpresaDisponible.rol: string` pasó a `roles: string[]` (backend y frontend), agrupando por
      empresa. La pantalla de selección lista los roles como **información**, no como opciones.
    - **Cambiar de empresa sin cerrar sesión**: ítem nuevo en el desplegable del círculo de
      iniciales (`shell.tsx`), visible solo con más de una empresa. Llama al mismo
      `/auth/seleccionar-empresa`, que reemite el token con los permisos de la empresa nueva, y
      limpia la caché de react-query (los datos cargados eran de la empresa anterior).
    - **Multi-empresa sí sigue pidiendo elegir, y debe seguir haciéndolo**: el `idEmpresa` del JWT
      es el alcance de la sesión (hoy solo sella `core.auditoria`, pero el diseño es multi-tenant).
      Lo que se eliminó es la pregunta cuando no hay nada que elegir.
    - **Verificado** con un usuario desechable que replicaba a `santiago` (3 roles en empresa 1 + 1
      en empresa 2, creado y borrado en la misma sesión): con 2 empresas el login devuelve 2
      opciones —no 4— cada una con sus roles, y al elegir Digitexsa el token trae los 3 roles y los
      9 permisos unidos; quitándole la segunda empresa, el login entra **directo** sin pantalla de
      selección. En navegador: el encabezado muestra los 3 roles, el sidebar los 5 ítems que
      corresponden, y el cambio a la otra empresa desde el desplegable dejó el sidebar en 3 ítems
      con un solo rol, sin cerrar sesión.
    - ⚠️ **Tras desplegar esto, los usuarios tienen que cerrar sesión y volver a entrar**: los
      permisos viajan en los claims del JWT, así que un token emitido antes del reseed no trae los
      `costeo.consumo.*` nuevos. Mismo caso ya documentado en el despliegue del 2026-08-31.

  - **Costeo separado por empresa — el `idEmpresa` por fin decide qué datos se ven (2026-09-28)**.
    Estrenando el cambio de empresa del avatar, el usuario vio que parado en Digitalpro le
    aparecían las órdenes de Digitexsa.
    - **No era un filtro mal puesto: NO HABÍA separación por empresa en ningún dato.** `id_empresa`
      existía en 3 tablas, las tres de `core` (`empresas`, `usuario_empresa_rol`, `auditoria`). Ni
      una de `recetas` ni de `costeo` la tenía, así que el `idEmpresa` del token decidía permisos y
      sello de auditoría, **nunca qué datos veías**. El selector no creó el problema, lo hizo
      visible — y el riesgo de transaccionar en la empresa equivocada ya existía sin él.
    - **Alcance decidido por el usuario, no inferido**: se separa **solo Costeo**; `recetas`
      (clientes, productos, desarrollos, insumos, cotizaciones) queda como **catálogo corporativo
      compartido**. Y la **planta es una sola con equipos compartidos**: `impresora`, `tipo_papel`,
      `calandra`, `factura_papel`, `rollo_papel` y `montaje_rollo` **no** se parten.
      `consumo_estandar` tampoco — es una propiedad del producto, y los productos son compartidos.
    - **Consecuencia deliberada de compartir la planta**: el "Restante" de un rollo en el panel de
      Gestión de Rollos suma el consumo de **las dos** empresas. Es lo correcto (el papel físico es
      uno solo), pero conviene saberlo antes de diagnosticarlo como un error de cuentas.
    - Migración `20260928120000_costeo_por_empresa` (+ `rollback.sql`), con respaldo de `core` y
      `costeo` antes de aplicar. `id_empresa` va en **`orden_produccion`** (la raíz: consumos y
      reposiciones lo heredan por su OP) y en **`linea_produccion`**.
      - La columna en `linea_produccion` **no es simetría**: (a) `codigo_line` era UNIQUE global y
        el LINE viene del pedido del cliente, así que dos empresas podrían repetirlo; (b) la
        consulta de trabajo pendiente de Impresión de OPs recorre líneas, no órdenes.
      - **FK compuesta `(id_orden_produccion, id_empresa)` → `orden_produccion`**, no una FK suelta
        a `core.empresas`: es lo que garantiza *en la base* que la empresa de una línea sea siempre
        la de su orden. Requiere un UNIQUE sobre ese par en la raíz (redundante como restricción,
        pero Postgres lo exige para apuntarle una FK).
      - **El correlativo de la OP no lo genera el ERP** — viene del código que se importa
        (`26OP010439`), o sea del sistema con el que Diseño ya trabaja. Por eso `UNIQUE (anio,
        correlativo)` pasó a `(id_empresa, anio, correlativo)`: cada empresa trae su numeración y
        Digitalpro debe poder tener su `26OP000001`. Es **más permisivo** que lo anterior, así que
        no puede invalidar datos existentes.
      - `OrdenProduccion.codigo` **perdió el `@unique` de Prisma**, que además nunca existió en la
        base (`idx_op_codigo` siempre fue un btree común). Declararlo era una mentira que habilitaba
        un `findUnique({codigo})` sin respaldo real.
    - **Propiedad que hizo segura la migración de código**: cambiar el `@@unique` rompió la
      compilación en los 4 `findUnique({ anio_correlativo })`, o sea que el compilador obligó a
      visitar cada punto de entrada. Los tres servicios (`costeo-ordenes`, `costeo-reposiciones`,
      `costeo-consumo-papel`) resuelven la OP por un único punto, así que el filtro quedó
      concentrado. Donde el id llega del cliente (`editarLineaProduccion`, `capturarUna`, `anular`,
      `obtener`) se usa **`findFirst` con la empresa y no `findUnique`**: un registro de la otra
      empresa tiene que verse como **inexistente**, no como existente-pero-prohibido.
    - **`@EmpresaActual()`** (`auth/decorators/empresa-actual.decorator.ts`): decorador de parámetro
      que resuelve `idEmpresa` del JWT y tira **403** si es null (el estado entre el login y la
      selección de empresa). Va como parámetro del handler a propósito — si el servicio lo pide, el
      controlador está obligado a declararlo, así que no se puede olvidar en silencio y terminar con
      un `where` sin filtro.
    - **Verificado de punta a punta** con un usuario desechable con ADMIN en las dos empresas: sin
      empresa seleccionada → 403; en Digitexsa la OP `26OP010345` con sus 5 líneas, 200 líneas
      pendientes y 11 reposiciones; en Digitalpro **la misma OP da 404**, 0 pendientes y 0
      reposiciones. En SQL: la FK compuesta rechaza mover una línea a otra empresa, el LINE sigue
      siendo único dentro de la empresa, y dos empresas ya pueden tener el mismo `26OP000001`.
    - **Fuera de alcance a propósito**: `costeo.orden_facturacion` y `costeo.empleado` están vacías
      y sin módulo construido (F5 y RRHH) — su tenencia se decide cuando se diseñen, no adivinando
      hoy. `/usuarios` sigue listando todos los usuarios (es administración de plataforma).
    - ⚠️ **Pendiente de decisión si Digitalpro llega a producir**: el espejo a Google Sheets escribe
      a los libros de Digitexsa que alimentan Data Studio. Hoy no importa porque Digitalpro no tiene
      datos, pero su consumo caería en los mismos libros.

  - **Identidad visual por empresa (2026-09-28)**. Pedido del usuario junto con lo anterior: "evitar
    confusiones que posiblemente repercutan gravemente al hacer una transacción de una empresa en
    otra".
    - Columna nueva `core.empresas.color_marca` (`VARCHAR(7)` + CHECK de formato `#RRGGBB`), en la
      misma migración. En la base y no incrustado en el frontend, mismo criterio que
      `recetas.tallas.frecuente`: se ajusta con un UPDATE, sin desplegar. Digitexsa `#203080` (el
      azul que ya era `--accent-brand`), Digitalpro `#0f766e` — deliberadamente lejano en tono, no
      una variante del azul.
    - Tres señales a la vez: **franja** de color arriba del encabezado (periférica, se ve sin
      mirarla), **chip** con el nombre de la empresa teñido con su color, y el **tile del sidebar**
      con el mismo color. El nombre va escrito en el chip **a propósito**: una señal de color sola
      no sirve para quien no distingue bien los colores. El título del sidebar pasó de "Digitexsa
      ERP" fijo al de la empresa activa.
    - **Falta el logo por empresa**: solo existe `logo-digitexsa.png` en el repo. Cuando el usuario
      dé un archivo para Digitalpro, entra igual que el color (columna en `core.empresas` + `<img>`
      en el tile del sidebar).

  - **Dos excepciones con permiso propio, en vez de estar siempre disponibles (2026-09-28)**. El
    usuario pidió que ciertas acciones "solo se puedan hacer si un administrador las habilita".
    Elegido de las tres opciones planteadas: **permiso asignable desde `/usuarios`**, no un
    interruptor global ni un flujo de aprobación caso por caso.
    1. **`costeo.consumo.fecha_manual`** — habilita el campo "Fecha y hora de impresión" de
       Impresión de OPs. Sin él no se ve el control (ni el atajo del aviso de "sin rollo montado") y
       **el servidor rechaza con 403 cualquier `fecha` en el cuerpo**. El caso normal no cambia:
       sin fecha se descuenta del rollo montado ahora.
    2. **`costeo.reposicion.impresora_sin_rollo`** — el selector de impresora de Reposiciones ahora
       ofrece **solo las que tienen un rollo montado ahora**; antes listaba las 14 y elegir una sin
       rollo terminaba siempre en un 409 al guardar. Con el permiso se ven todas, marcadas
       "· sin rollo".
       - **El servidor valida lo mismo, no es cosmética**: sin el permiso exige rollo montado
         **ahora**, no solo en la fecha enviada — si no, la regla se esquivaba retrocediendo la
         fecha del formulario. El mensaje de rechazo nombra las dos salidas (elegir otra impresora,
         o pedir el permiso).
    - Los dos viven en `PERMISOS_COSTEO`, así que los reciben **ADMIN y ADMIN_IT_COSTEO** y ningún
      rol de planta (esos listan sus permisos uno por uno). Verificado con SQL tras el reseed.
    - **Son permisos OPCIONALES, así que no pueden ir en `@RequirePermissions`** (que exige TODOS
      los que lista — ver la nota de semántica Y del guard). Se resuelven en el controlador desde
      `usuario.permisos` y se pasan al servicio como booleano.
    - **Verificado con curl y con clic real**: operario con fecha → 403 / sin fecha → 201; admin con
      fecha → 201. Operario sobre impresora sin rollo → 409 con el mensaje nuevo; admin sobre la
      misma → pasa ese chequeo y cae en el 409 original de "no hay rollo en ese momento" (correcto:
      el permiso no inventa un rollo, deja apuntar a una fecha en que sí lo había); operario sobre
      impresora con rollo → reposición creada. En navegador el operario ve exactamente `MS 3` y
      `MS 5` —las dos con rollo montado, confirmado contra SQL— y el admin las 14.

  - **Pantalla de Roles y permisos — y la corrección que la motivó (2026-09-28)**. El usuario
    preguntó "¿cómo habilito la fecha a un usuario en Impresión de OPs?" y la respuesta honesta era
    **que no se podía**. Yo había escrito que el permiso era "asignable desde `/usuarios`", y eso
    era **inexacto**: `/usuarios` asigna **roles**, no permisos; los permisos de cada rol vivían
    solo en `seed.ts`, y `/roles`/`/permisos` eran de solo lectura (`@Get` nada más). La única
    salida por interfaz era darle un rol enorme (ADMIN_IT_COSTEO trae los 27 permisos de Costeo)
    para habilitar uno solo.
    - ⚠️ **El atajo obvio era una trampa**: insertar la fila a mano en `core.rol_permisos` funciona
      hasta el próximo seed. `upsertRolConPermisos()` **reconcilia** (borra todo permiso que no esté
      en su lista — se corrigió así a propósito en una sesión anterior), o sea que el ajuste
      desaparecería en silencio en el siguiente despliegue.
    - **Columna nueva `core.roles.personalizado`** (migración `20260928140000_roles_editables` +
      rollback). Es lo que resuelve ese choque, y sin ella la pantalla sería inútil. La regla: el
      seed define el **punto de partida** de un rol; en cuanto alguien lo edita desde la pantalla,
      el rol queda `personalizado` y `upsertRolConPermisos()` hace early-return sin tocarle los
      permisos. La contracara —que un permiso nuevo de una release futura no le llegue solo— es
      deliberada, la pantalla lo dice, y el seed **lo imprime al terminar** (`Roles personalizados
      (el seed NO les tocó los permisos): ...`) para que no pase inadvertido.
      - El **catálogo** de permisos se sigue sembrando siempre, antes de decidir nada sobre el rol:
        es lo que hace que un permiso nuevo aparezca en la pantalla para poder asignarlo a mano.
    - **ADMIN no es editable, a propósito.** Por definición tiene todos los permisos y el seed lo
      reconcilia siempre, así que es el camino de recuperación si otro rol queda mal configurado.
      Si se dejara personalizar, un permiso nuevo dejaría de llegarle y nadie se enteraría hasta
      necesitarlo. Rechazado en el servicio, y en la pantalla con badge "No editable".
    - **Guarda anti-bloqueo**: no se puede quitar `plataforma.roles.administrar` de un rol que el
      propio actor tiene (perdería el acceso a la pantalla). No es absoluta —ADMIN siempre puede
      recuperarlo— pero evita el tropiezo obvio. Mismo espíritu que las guardas ya existentes en
      `usuarios.service.ts`.
    - **`PATCH /roles/:id/permisos` recibe el conjunto COMPLETO, no un delta**: mandar un delta
      obligaría a distinguir "no lo mandé" de "lo quité", que es donde se cuelan los errores. Los
      códigos se resuelven contra el catálogo real y uno inventado es un 400 explícito.
      `POST /roles` crea roles nuevos (nacen vacíos y ya `personalizado`). **No hay borrado de
      roles** — convención #4, y un rol con asignaciones no debería desaparecer.
    - **45 descripciones de permisos sembradas** (`DESCRIPCIONES_PERMISOS` en `seed.ts`). El campo
      `descripcion` existía en el modelo **sin usarse**, y sin él la pantalla es un muro de códigos
      con puntos: `costeo.consumo.fecha_manual` no le dice nada a quien tiene que repartirlos. Se
      escriben en cada corrida (`update: { descripcion }`), así que corregir un texto en el seed
      alcanza para que cambie en pantalla.
    - Frontend: `apps/web/src/features/roles/`, ruta `/roles` (`RutaConPermiso` con
      `plataforma.roles.administrar`) e ítem nuevo en el desplegable del avatar junto a Usuarios —
      exactamente donde la nota de esa sesión anticipaba que iría. Lista de roles a la izquierda,
      permisos del elegido a la derecha **agrupados por dominio y recurso** derivados del propio
      código (con 45 permisos una lista plana es ilegible), buscador, "marcar todos" por recurso, y
      Guardar habilitado solo si hay cambios.
    - **Verificado con curl y en navegador**: alta de rol, reemplazo de permisos (el rol queda
      `personalizado`), ADMIN rechazado (400), permiso inexistente (400), rol inexistente (404),
      código de rol en minúsculas (400), rol duplicado (409), y la guarda anti-bloqueo (409 al
      quitarse el permiso a sí mismo, 200 cuando lo hace un admin sobre un rol ajeno). **La prueba
      que importó**: se le dio `costeo.consumo.fecha_manual` a OPERADOR_IMPRESION por la API, se
      corrió el seed, y el permiso **sobrevivió** mientras DISENO (no personalizado) se reconcilió
      normal. En navegador: buscar "fecha" encuentra el permiso con su descripción legible, y ADMIN
      aparece con los checkboxes deshabilitados.
    - **Todo lo de la prueba se revirtió**: OPERADOR_IMPRESION volvió a sus 5 permisos del seed y a
      `personalizado = false`. **Qué rol recibe la excepción de la fecha es decisión del usuario**,
      que ahora la toma desde la pantalla sin pedir cambios de código.

  - **"No existe esa OP" ahora dice en qué empresa sí está (2026-09-28)**. Dos preguntas del usuario
    sobre el cambio de empresa, con respuestas distintas:
    1. **"¿Es normal que `admin` no tenga la opción de cambiar de empresa?"** — **Sí, y no es un
       bug del selector**: el acceso a una empresa viene de tener un **rol activo ahí**, y `admin`
       solo lo tiene en Digitexsa. No existe un "ADMIN ve todas las empresas" implícito, y está
       bien que no exista: si lo hubiera, el conjunto de empresas visibles dejaría de ser un dato
       explícito y auditable. Se resuelve asignándole el rol también en la otra empresa desde
       `/usuarios`. El selector aparece solo con más de una empresa — con una sola no hay nada que
       elegir.
    2. **"¿Cómo sé de qué empresa es la orden que quiero modificar?"** — **Eso sí era un hueco
       real, recién abierto por la separación por empresa de esta misma sesión.** Buscar una OP
       parado en la empresa equivocada devolvía un 404 plano ("No existe la orden de producción
       26OP010345"), que es engañoso —la orden existe— y deja sin saber qué hacer.
    - `common/op-otra-empresa.ts`: cuando la búsqueda falla, revisa si esa `(anio, correlativo)`
      existe en otra empresa y lo dice por nombre ("...pero sí existe en Digitexsa. Cambiá de
      empresa desde el menú de tu usuario"). Usado por los tres puntos de entrada — Órdenes,
      Reposiciones e Impresión de OPs.
    - ⚠️ **Solo nombra empresas donde el usuario TIENE rol activo.** Si la OP vive en una empresa a
      la que no tiene acceso, la respuesta sigue siendo el "no existe" pelado: confirmar lo
      contrario le contaría que otro inquilino tiene una orden con ese número, que es justo lo que
      la separación por empresa evita. Verificado con dos usuarios distintos.
    - Se llama **solo cuando la búsqueda ya falló**, así que no pesa en el camino normal.
    - **`ApiError` del frontend ahora lleva `motivo`** (`lib/api.ts`), tomado del cuerpo del error.
      Hacía falta porque el aviso de Impresión de OPs ofrecía ademas "Ir a Órdenes de Producción /
      las órdenes se cargan por plantilla desde ahí" — un segundo consejo que **contradice** al
      primero cuando el arreglo real es cambiar de empresa. El caso se distingue por
      `motivo: 'OP_EN_OTRA_EMPRESA'` y **no por el texto del mensaje**, que se rompe en cuanto
      alguien lo reescribe (mismo criterio que ya se había usado con `SIN_ROLLO_MONTADO`, que hasta
      ahora solo viajaba dentro de respuestas 2xx y no en excepciones).
    - **Verificado con curl y en navegador**: usuario con acceso a las dos empresas parado en
      Digitalpro → el mensaje nombra Digitexsa en las tres pantallas, con HTTP 404 y
      `motivo` en el cuerpo; usuario sin acceso a Digitexsa → mensaje pelado, sin filtración; OP
      inexistente → mensaje pelado y **conserva** el atajo de cargar por plantilla, que ahí sí
      corresponde. Usuarios de prueba borrados al terminar.

  - **Tabla de órdenes cargadas, con filtro por estado (2026-09-29)**. La pantalla de Órdenes solo
    tenía un buscador por código, así que —en palabras del usuario— "es difícil ver qué órdenes hay
    cargadas, a menos que sepas exactamente qué órdenes subiste". Era un problema de
    descubribilidad, no de búsqueda. Nació mostrando solo las pendientes (lo que él pidió) y en el
    mismo turno pidió poder ver también las ya impresas.
    - `GET /costeo/ordenes/listado?estado=pendientes|impresas|todas` (gateado `costeo.orden.ver`,
      con `@EmpresaActual()`) + `components/tabla-ordenes.tsx`. Un `estado` inválido cae en
      `pendientes`: no tiene sentido fallar la carga por un query param mal escrito habiendo un
      default obvio.
    - **"Pendiente" es el MISMO criterio que el panel de Impresión de OPs**: una línea sin ningún
      consumo de PRODUCCIÓN vigente. **No** se usa `procesadaEn`, que se marca en el primer envío
      aunque queden tallas sueltas — con esa marca una OP a medio enviar desaparecería de la lista
      teniendo trabajo por hacer. Reusar el criterio evita que las dos pantallas discrepen.
    - **`impresas` = ninguna línea pendiente**, expresado como `NOT { lineasProduccion: { some:
      pendiente } }` **más** `lineasProduccion: { some: {} }`. Lo segundo no sobra: sin él, una OP
      sin ninguna línea entraría en "impresas", porque un "ninguna pendiente" sobre un conjunto
      vacío es verdadero.
    - **Qué líneas se devuelven acompaña al modo**, para que cada uno responda una sola pregunta:
      `pendientes` trae solo lo que falta imprimir; `impresas` y `todas` traen la orden completa. En
      los tres casos cada línea viene con `impresa`, y la pantalla **solo muestra el badge en
      `todas`** — en los otros dos el estado ya lo dice el filtro elegido, repetirlo sería ruido.
    - **La consulta va por ORDEN, no por línea** (al revés que el panel de Impresión, que agrupa
      por impresora): así el `take` nunca parte una OP a la mitad.
    - **Columnas de talla dinámicas**, derivadas de las tallas realmente presentes en el resultado
      y ordenadas por el `orden` del catálogo — con los datos reales son **10** (`YM YL YXL S M L
      XL 2XL 3XL 4XL`), o sea una matriz parecida a la hoja de cálculo con la que ya trabajan.
      Renderizar las 158 del catálogo habría dado una tabla casi vacía. Una celda sin cantidad va
      **vacía y no en 0**: un cero se lee como "se pidieron cero", cuando lo cierto es que esa talla
      no va en esa línea.
    - **Las líneas van agrupadas bajo su OP** (como pidió el usuario): cliente, orden de compra y
      compromiso son de la orden; producto, impresora, fecha de cliente y tallas son de cada línea.
      Repetir los datos de la OP en cada fila ensancharía la tabla sin agregar información. El
      código de la OP en la cabecera es clickeable y abre su ficha en el buscador de arriba.
    - ⚠️ **El filtro de texto corre en el navegador sobre lo ya traído.** Por eso el tope del
      endpoint es **200** y no 50: con un tope bajo, filtrar por una OP que quedó fuera diría
      "ninguna coincide" aunque exista — un falso negativo que se diagnostica pésimo. Con el
      volumen real (67 OP) quedan todas cubiertas, y si alguna vez se supera, el estado vacío dice
      cuántas quedaron fuera y remite al buscador por código.
    - **Defecto de layout preexistente corregido de paso**: la fila de título + botones de la
      página era `flex ... justify-between` sin `flex-wrap`, así que en teléfono los dos botones no
      bajaban de renglón y empujaban el ancho de toda la página. Medido con un script que lista los
      elementos que se salen del viewport: el desborde a 390 px lo causaba eso, **no** la tabla
      nueva, que scrollea dentro de su `overflow-x-auto`. Mismo defecto y mismo arreglo que en
      `tab-insumos.tsx`/`tab-precios.tsx`. La página pasó además de `max-w-5xl` a `max-w-7xl` para
      que la matriz entre sin scroll en escritorio.
    - **Verificado con curl y en navegador** a 1600, 820 y 390 px, y con los tres modos: pendientes
      66 OP / 7,841 piezas, impresas 1 OP / 72 piezas, todas 67 OP / 7,969 piezas — la suma cierra,
      y 7,969 es el total de piezas cargadas que ya documentaba la carga de datos de F4. En el modo
      mixto se contaron 253 badges de línea sobre 320 filas (253 líneas + 67 cabeceras de OP).
      `estado` inválido cae en pendientes. Cero desborde horizontal en los tres anchos.
    - **Cómo se probó el modo "impresas" sin ensuciar nada**: con los datos reales no había ninguna
      OP impresa, así que ese modo saldría vacío y no probaría el filtro. Se insertó **por SQL** una
      fila mínima de `consumo_papel` sobre una OP de una sola línea, y se revirtió al terminar. Se
      usó SQL y no la captura real a propósito: capturar dispara el **espejo a los Google Sheets de
      producción**, y lo que había que probar era el listado, no la captura. Datos y usuario de
      prueba borrados al terminar.
    - **Responsive y colapsable, tras probarla el usuario (2026-09-29, mismo día)**: "solo se podría
      ver en PC, dado que si reduzco el tamaño de la ventana el contenido de la tabla no se ajusta",
      más el pedido de poder colapsar para ver solo las cabeceras.
      - **Dos presentaciones de los mismos datos, no dos pantallas.** En `xl` y más, la matriz con
        una columna por talla; abajo de `xl`, tarjetas apiladas con las tallas como texto compacto
        (`S 9 · M 11 · L 2 · XL 5 · 2XL 4`). Una matriz de 15 columnas no entra en un teléfono, y
        forzarla era exactamente el scroll horizontal que el usuario reportó. Mismo criterio que la
        Fase C de F4, que ya había resuelto PC/tablet/teléfono con tarjetas que reflowean.
      - ⚠️ **El corte va en `xl` (1280px) y no en `lg` (1024).** `lg` es viewport, pero el sidebar se
        lleva 248px: a 1024 quedan ~776 útiles y la matriz de 1000px volvería a scrollear. Medido en
        navegador a 1600/1280/1024/820/390 — tabla en los dos primeros, tarjetas en los tres
        últimos, **cero desborde horizontal en los cinco**.
      - **Las órdenes arrancan COLAPSADAS**, mostrando solo las cabeceras. El propósito de la
        pantalla es ver qué hay cargado, y eso lo responden las cabeceras; las líneas son el detalle
        al que se entra. Botones "Expandir todas"/"Colapsar todas", y cada OP alterna con un clic en
        su cabecera. El estado se guarda como el conjunto de **expandidas** (no de colapsadas): así
        el conjunto vacío es el default y las órdenes que lleguen después —otro modo, otro
        filtro— nacen colapsadas sin tener que tocarlo. Cambiar de modo lo limpia.
      - ⚠️ **Bug propio encontrado por los errores de consola de Playwright, no a ojo**: la cabecera
        de la tarjeta era un `<button>` y adentro lleva el código de OP, que también es un botón.
        **Un botón anidado es HTML inválido** y React lo reporta como error de hidratación. La
        versión de tabla no lo tenía porque su contenedor es un `<tr>`. Corregido pasando la
        cabecera a `<div onClick>` y extrayendo el chevron a un `<button>` propio con
        `aria-expanded` — que de paso arregla algo que no estaba: **antes no había forma de expandir
        con teclado**. Verificado: consola limpia en los cinco anchos.
      - *Nota*: los dos árboles se renderizan siempre y se muestra uno por CSS. Es más robusto que
        un hook de media query (no hay parpadeo al redimensionar) y con 67 OP no pesa, pero **los
        selectores de Playwright tienen que filtrar por `:visible`** o agarran el árbol oculto — se
        tropezó con eso al verificar.
      - **Verificado con clic real**: al cargar, 67 filas (solo cabeceras); un clic en una cabecera
        suma sus 3 líneas; "Expandir todas" llega a **318 filas = 67 cabeceras + 251 líneas
        pendientes**, que cuadra contra SQL (las 253 líneas totales menos 2 que ya tienen consumo de
        producción de pruebas anteriores — un "320" esperado de entrada era confusión mía entre
        líneas totales y pendientes); "Colapsar todas" vuelve a 67. El clic en el código de OP sigue
        abriendo su ficha **sin** alternar el colapso (`stopPropagation`). Usuario de prueba borrado
        al terminar.
    - **Anchos de columna, con las 5 tallas combinadas en pantalla (2026-09-29)**. El usuario
      advirtió que las 5 tallas combinadas agregadas a la plantilla (`YS-YM`, `YL-YXL`, `2XS-XS`,
      `S-M`, `L-XL`) **van a aparecer en cuanto haya órdenes que las usen**, y pidió achicar las
      columnas para que quepan sin montarse unos datos sobre otros, aclarando que **las cantidades
      rara vez pasan de 2 dígitos**.
      - **No hizo falta tocar qué columnas se muestran**: son dinámicas desde el principio, así que
        una talla aparece sola apenas una línea la usa. Se comprobó agregando las 5 combinadas a una
        línea real por SQL — el listado pasó de 10 a 15 columnas sin tocar código, y se revirtió.
      - **Medido antes de cambiar nada**, que fue lo que orientó el arreglo: las cuatro primeras
        columnas se llevaban **583px** (Línea 173 · Producto 190 · Impresora 109 · Fecha cliente
        111) con contenido mucho más corto. Lo que las inflaba era el **encabezado**: con
        `table-layout: auto` el navegador reserva lugar para "Fecha cliente" entero aunque abajo
        solo diga `28/05/26`. De ahí que la solución fuera acortar encabezados ("Impr.",
        "F. cliente") y pasar a `table-fixed` con anchos explícitos en una constante `ANCHO`.
      - El `min-w` de la tabla **crece con la cantidad de columnas de talla**
        (`ANCHO_FIJO + tallas.length * 36`) en vez de ser el `1000px` fijo de antes: agregar tallas
        ensancha la tabla en lugar de apretar las que ya estaban.
      - Los nombres combinados se dejan **envolver** (`whitespace-normal`, que vence al
        `whitespace-nowrap` del primitivo `TableHead`) en vez de ensanchar la columna — aunque con
        `text-[10.5px]` terminan entrando en un solo renglón igual.
      - **Verificado con las 15 tallas visibles** a 1600/1440/1280 px: la tabla entra completa en
        los tres (1246/1158/998 px, exactamente el ancho del contenedor), **cero celdas con texto
        cortado y cero encabezados cortados**, y la fila de encabezado sigue midiendo 40px — o sea
        una sola línea, ni `2XS-XS` necesitó envolver. A 1280, cada columna de talla queda en 36px.
        Datos de prueba revertidos (las piezas volvieron a 7,969) y usuario borrado.

  - **El "En blanco" se congela al capturar — hallazgo del usuario, confirmado en datos reales
    (2026-09-29)**. Preguntó qué pasa si una OP ya enviada sigue con el checkbox editable y el
    operario lo prende tarde. **No era hipotético**: en `26OP012625` las líneas `7011852716` y
    `-1` tenían el flag en `true` con `en_blanco_yd = 0.0000`, y `core.auditoria` mostró que el
    último cambio a `true` fue **posterior** a las capturas.
    - **Cómo funciona**: `capturarUna()` calcula `cantidad × factorEnBlanco` **con el flag que la
      línea tenía en ese instante** y lo guarda en `consumo_papel.en_blanco_yd`. Tocar el flag
      después cambia `linea_produccion` y **no toca la fila ya escrita**.
    - ⚠️ **La trampa peor: reenviar NO lo corrige.** La captura es idempotente — las tallas ya
      enviadas se saltean (`yaEstaban`) — así que prender el checkbox y darle "Enviar" otra vez no
      recalcula nada, y quien lo haga cree razonablemente que lo arregló.
    - **Escenarios que sí afecta**: (a) el costeo futuro queda corto en 0.6 yd por pieza; (b) el
      Google Sheet ya escribió la columna L vacía y los Dashboards leen eso; (c) corregirlo exige
      anular y recapturar, y como **las anulaciones no se espejan**, eso deja una fila duplicada en
      la hoja.
    - **Lo que NO afecta: el rollo.** El panel y la merma descuentan **solo `consumoYd`** —
      `enguiamiento_yd` y `en_blanco_yd` se registran pero nunca se restan del rollo. Verificado en
      `costeo-rollos.service.ts` (`_sum: { consumoYd: true }`). Sigue abierta la pregunta de si
      deberían descontarse; si algún día se decide que sí, este olvido pasaría a distorsionar
      también el stock del rollo.
    - **Hoy el daño está acotado** porque F5 (Ordenes de Facturación) no existe: nadie lee
      `en_blanco_yd` salvo el espejo a Sheets.

  - **Los dos arreglos que pidió el usuario (2026-09-29)**. Decidió no corregir los datos —el envío
    de esa OP era de prueba— pero sí el flujo:
    1. **El checkbox se bloquea una vez enviada la línea.** `editarLineaProduccion()` rechaza con
       **409** si la línea ya tiene consumo de PRODUCCIÓN vigente, con un mensaje que explica que
       el valor quedó congelado y que para cambiarlo hay que anular y recapturar. `buscarPorCodigo`
       devuelve ahora `enviada` por línea (mismo criterio, `take: 1` sobre `consumosPapel`) y
       `ordenes-page.tsx` deshabilita el `Checkbox` mostrando "ya enviada". La guarda va en el
       servidor **además** de la pantalla: ocultar el control no es un gate.
    2. **La plantilla de Órdenes gana la columna "En blanco (SI/NO)"**, porque los operarios saben
       antes de imprimir cuáles llevan ese consumo. Acepta `SI/SÍ/S/X/1/TRUE` y `NO/N/0/FALSE`;
       vacía es `false`.
       - ⚠️ **Va DESPUÉS de las columnas de talla y el parser la ubica POR NOMBRE de encabezado, no
         por índice.** Ponerla antes correría `IDX_TALLA_INICIO` y haría que un archivo armado con
         la plantilla vieja cargara cantidades en la talla equivocada, **en silencio** — el modo de
         falla ya advertido en el comentario de `TALLAS_IMPORT_LINEAS`. Y buscarla por nombre la
         deja a salvo de la próxima talla que se agregue, que la correría de lugar.
       - Una celda con texto no interpretable (`tal vez`) es un **error explícito de la fila**, no un
         `false` silencioso — mismo criterio que la validación de fechas del import de Consumo
         Estándar, y especialmente importante acá porque es el dato que después ya no se puede
         corregir.
    - **Verificado de punta a punta**: la plantilla real trae 36 columnas con "En blanco (SI/NO)" en
      la última; un archivo con `SI`/`NO`/vacía/`tal vez` dio `true`/`false`/`false`/error; un
      archivo **sin** la columna (simulando la plantilla vieja) cargó en `false` sin error y **con
      las tallas leídas correctamente** (`M: 5`), que era lo que había que probar; el `aplicar`
      escribió los flags como correspondía. La guarda: línea sin enviar → 200, línea enviada → 409.
      En navegador, las 4 líneas de `26OP012625` salen con el checkbox deshabilitado y "ya enviada",
      y una línea nueva sale editable. Datos y usuario de prueba borrados — la base volvió a 68 OP,
      253 líneas y 7,969 piezas.

  - **El rollo ahora descuenta los TRES conceptos, no solo la impresión (2026-09-30)**. Cierra la
    pregunta que había quedado abierta desde F4: el usuario confirmó que **enguiamiento, papel en
    blanco, consumo de impresión y reposiciones salen todos del rollo montado en ese momento**.
    - **Antes se restaba solo `consumoYd`.** El enguiamiento y el papel en blanco se registraban en
      `consumo_papel` pero nunca se descontaban, así que ese papel —que sí se gasta físicamente—
      terminaba cayendo en la **merma** del desmontaje como si fuera pérdida inexplicada. Con el
      cambio, la merma vuelve a medir solo lo que de verdad no se puede explicar.
    - **Las reposiciones ya se descontaban**, contra lo que parecía: escriben su papel en
      `consumoYd` y la agregación **nunca filtró por `origen`**. Sus filas traen enguiamiento y en
      blanco en 0 (default de la columna), así que sumar los tres campos no las altera — verificado
      contra el montaje 15, que es solo reposiciones y quedó idéntico en 9.0000 yd.
    - **Un solo lugar que tocar**: todo pasa por `consumoPorMontajeIds()` — el panel, el historial y
      el cálculo de merma del desmontaje lo usan, y `historialConsumoRollo()` también. Pasó de
      `_sum: { consumoYd: true }` a sumar los tres campos.
    - ⚠️ **La merma NO se guarda: se calcula en vivo** (`montaje_rollo` no tiene columna de merma,
      verificado contra el schema). O sea que este cambio reescribe también la merma que se muestra
      de montajes **ya cerrados**. Con los 4 montajes de prueba de hoy no importa, pero conviene
      saberlo antes de comparar contra un número anotado de antes.
    - La etiqueta del modal de desmontaje aclara ahora qué incluye el número
      ("impresión + enguiamiento + en blanco + reposiciones"), porque de ahí sale la merma y quien
      desmonta lo está comparando contra una lectura física.
    - **Medido antes y después sobre los datos reales**: montaje 11 pasó de 59.5689 a **64.2096 yd**
      (+4.6407 de enguiamiento), 20 de 0.8264 a 0.9108, 22 de 8.9097 a 9.6693, y 15 sin cambio. La
      API devuelve exactamente esos valores. El papel en blanco suma 0 en todos porque ninguna línea
      tenía el flag al capturar — mismo hallazgo de más arriba.
    - **Pedido en el mismo mensaje y ya construido**: el reporte consolidado, ver el punto
      siguiente.

  - **Alta de `BSNS-AC-8800A` / `BSNS-AC-8800Y` y sus 5 consumos estándar (2026-09-30)**. El usuario
    mandó una tabla de 5 consumos (arm sleeve volleyball adulto y youth, tallas combinadas) y pidió
    verificar si estaban cargados. **No lo estaban, y la causa era que los dos productos no
    existían** — el import deja pendiente cualquier fila cuyo producto no esté en el catálogo.
    - **Descartado antes de crear nada**: no eran un código escrito distinto (buscando `8800`,
      `AC-88` y `ARM SLEEVE` solo aparecen `CP3000`, `CSJ-ARMSLV` y `TI-AS1000`, que son otros
      productos), y **no figuran en ninguna de las fuentes del usuario** — se barrieron los 20+
      `.xlsx` de la carpeta de análisis buscando `BSNS-AC` y `ARM SLEEVE VOLLEYBALL`: cero
      coincidencias. O sea que descripción y cliente salieron solo de la captura.
    - ⚠️ **El bloqueo aparente era falso.** La regla "un producto exige un desarrollo APROBADO"
      parecía obligar a inventar una receta, porque `aprobar()` exige al menos una línea de insumo.
      Pero **solo 4 de los 1,285 desarrollos tienen receta**: los otros 1,281 —incluidos los tres
      arm sleeves que ya existían— quedaron `APROBADO` con **cero líneas** en el backfill de la
      migración de desarrollos. Un producto sin receta y con costo Q0.00 es el estado normal de
      este catálogo, no una anomalía, así que crear estos dos igual **no inventa ningún costo**.
    - Los desarrollos se crearon por la API y se aprobaron **por SQL**, que es la única parte que la
      API no puede expresar sin una receta que no existe. El CHECK `ck_desarrollo_aprobado_en`
      obliga a registrar `aprobado_en`, así que la aprobación quedó fechada y con autor. Los
      productos y los 5 consumos sí se crearon por los endpoints reales (201 en los 7 casos).
    - **Los códigos de desarrollo (`BSNS-AC-8800A-DES`, `BSNS-AC-8800Y-DES`) son un marcador
      trazable, no el número real**, que nadie conoce todavía. Es seguro: la FK
      `productos.desarrollo -> desarrollos.codigo` es **ON UPDATE CASCADE**, así que cuando aparezca
      el número verdadero basta un `UPDATE` sobre `recetas.desarrollos.codigo` y el producto se
      actualiza solo. Talla base elegida por criterio (`S-M` para adulto, `YS-YM` para youth), no
      por dato.
    - **Verificado**: las 5 filas cuadran con la tabla del usuario (17.5 → 0.4861, 18.5 → 0.5139,
      19 → 0.5278, 12.75 → 0.3542, 13.25 → 0.3681 — la columna `yardas` la calcula la base), cliente
      BSN SPORTS, vigentes desde hoy. El invariante `count(productos) = count(v_producto_costo)`
      sigue en pie (1,287 = 1,287). Autoría reasignada a `admin` y usuario desechable borrado.
    - **Pendiente del usuario**: receta y precio de venta de los dos (hoy Q0.00, como los otros
      1,281), y el número real de desarrollo si existe.

  - **F5-1A · El papel en blanco pasa a ser 4 yd POR ORDEN (2026-10-01)**. Planta reportó que el
    consumo en blanco es un monto fijo por orden, no un factor por prenda. Medido antes de tocar
    nada: en `26OP013300` (396 piezas) la regla vieja (`cantidad × 0.6`) habría cargado **237.60 yd
    contra las 4 que corresponden** — 59×, o sea **el 20% de un rollo** de ~1,100 yd en una sola
    orden.
    - **El cambio no es de fórmula, es de modelo.** El "en blanco" dejó de calcularse dentro de la
      captura por talla y pasó a ser **su propia fila** de `consumo_papel` (`origen='EN_BLANCO'`,
      sin línea ni talla). Migración `20261001120000_en_blanco_por_orden` (+ `rollback.sql`):
      columnas `consumo_en_blanco`/`en_blanco_yd` en `orden_produccion`, el CHECK de `origen`
      ampliado, `ck_consumo_papel_origen_regla` reescrito, e índice único parcial
      `(id_orden_produccion) WHERE origen='EN_BLANCO' AND anulado_en IS NULL`.
    - ⚠️ **Eso disuelve el bug del 2026-09-29**, no solo lo parchea. El problema era que el flag
      vivía en la línea y quedaba congelado al capturar: prenderlo después no hacía nada y reenviar
      tampoco lo corregía. Al ser una fila independiente se puede cargar **antes, durante o
      después** de enviar las líneas, cobrarlo dos veces es imposible **a nivel de base**, y
      deshacerlo es anular una fila con autor y motivo. Por eso se eliminó el 409 de "ya enviada":
      dejó de hacer falta.
    - **Dónde se carga**: si la orden no se imprimió todavía, marcarla solo guarda la intención y la
      fila se crea sola en el primer envío, contra el rollo que la imprima. Si ya se imprimió, se
      carga **al rollo que la imprimió** (el del último consumo de producción de esa orden), no al
      que esté montado ahora — así un olvido se corrige sin atribuirle papel a un rollo que nunca
      tocó esa orden.
    - **`consumo_yd` va en 0 y el monto en `en_blanco_yd`**, no al revés: `consumoPorMontajeIds()`
      ya suma los tres conceptos, así que el panel, el historial y la merma la recogen **sin tocar
      una línea de código**.
    - **Las columnas `consumo_en_blanco`/`factor_en_blanco` de `linea_produccion` se eliminaron.**
      Dejarlas sería tener dos fuentes de verdad para el mismo flag, que es exactamente el patrón
      que produjo el bug. El backfill las subió a la orden primero (una orden lleva papel en blanco
      si **cualquiera** de sus líneas lo tenía): 3 órdenes reales migradas.
    - El endpoint vive en **Consumo de Papel y no en Órdenes** (`PATCH
      /costeo/consumo-papel/orden/:codigo/en-blanco`), porque lo que hace es crear o anular consumo.
      Gateado con `costeo.consumo.capturar`; **quitar** un papel en blanco ya cargado exige además
      `costeo.consumo.anular`, resuelto como permiso **opcional** en el controlador (no en
      `@RequirePermissions`, que exige TODOS los que lista). `editarLineaProduccion` y su DTO se
      eliminaron.
    - **Plantilla de Órdenes**: la columna "En blanco (SI/NO)" se sigue leyendo por fila pero se
      guarda en la ORDEN. Si dos filas de la misma OP se contradicen, **ambas quedan con error
      explícito** en vez de elegir una en silencio. El texto del encabezado **no** cambió a
      propósito: el parser lo ubica por nombre, y renombrarlo haría que los archivos ya armados
      perdieran la marca sin avisar.
    - ⚠️ **El espejo a Google Sheets deja de llevar el papel en blanco** (columna L siempre vacía):
      una fila `EN_BLANCO` no tiene talla ni LINE, así que no encaja en las 15 columnas del libro
      legacy. Los Dashboards sub-reportan 4 yd por orden — muchísimo menos error que las 237 que
      recibían antes, pero queda como **decisión pendiente** del usuario.
    - **El reporte de consumo por OP no necesitó cambios**: no filtra por `origen`, así que las
      filas `EN_BLANCO` caen en la rama correcta y suman en su columna.
    - **Verificado** contra una instancia aislada en el puerto 4055 con los ids de Sheets apuntando
      a un libro inexistente (el `.env` local apunta a producción). Sobre `26OP013306`, una de las
      OP de 396 piezas: marcar sin producción → solo intención (`cargado:false`); primera captura →
      fila `EN_BLANCO` de 4.0000 creada sola; segunda captura de la misma OP → **sigue habiendo una
      sola fila**; desmarcar → anulada; volver a marcar ya impresa → cargada al montaje 23, el que
      la imprimió; operario sin `costeo.consumo.anular` → **403** con el mensaje correcto. El rollo
      descontó **4.0000 yd** de papel en blanco, no 237.60. Import con dos filas contradictorias →
      ambas con error; con ambas en SI → la orden queda marcada. En navegador: el checkbox quedó en
      la ficha de la orden, la columna de la tabla de líneas desapareció, marcar/desmarcar refleja
      "4 yd"/"No lleva" sin errores de consola. Todos los datos y usuarios de prueba borrados — la
      base volvió a 68 OP / 253 líneas / 7,969 piezas / 20 consumos.
    - **Lo que NO entra acá**: la vista tabular con selección por impresora, el envío masivo en
      tandas de 300, la exclusividad por impresora (tope, no muro) y el estado del rollo en el
      encabezado. Son 1B-1D, decididos con el usuario pero sin construir.

  - **F5-1B · El papel en blanco es 2-10 yd elegibles, y la vista pasa a tabular (2026-10-05)**.
    Cuatro pedidos del usuario en un mismo mensaje.
    - **El monto deja de ser 4 fijo**: ahora es un ENTERO entre 2 y 10 que el operario elige al
      marcar. Migración `20261005120000_en_blanco_entero_2_a_10` (+ rollback): el CHECK pasa de
      `>= 0` a `BETWEEN 2 AND 10` **más `= trunc()`**. El rango va en la base y no solo en el DTO
      porque es regla de negocio: un POST a mano o una corrección por SQL chocan con el mismo
      límite que el formulario. Verificado intentando violarlo: 1, 11 y 4.5 rechazados; 2, 7 y 10
      aceptados.
    - ⚠️ **Corregir la cantidad de una fila ya cargada ANULA Y RECREA, no edita en el lugar.** Una
      fila de `consumo_papel` es inmutable salvo por su anulación (misma regla que Reposiciones);
      pisarle las yardas dejaría el histórico diciendo que siempre fueron las nuevas. Verificado:
      corregir de 7 a 3 deja la de 7 anulada con el motivo *"Se corrigió el papel en blanco de 7 a
      3 yd"* y la de 3 vigente.
    - **Reporte, según la captura del usuario**: el **Detalle** pierde la columna "En blanco" y el
      monto se muestra en **Consumo**; la fila se identifica como **"En blanco por REPO"** en
      Producto. El **Resumen conserva** su columna. Sale gratis una sola regla sin `if`: como una
      fila PRODUCCION trae `enBlancoYd` en 0 y una EN_BLANCO trae `consumoYd` en 0, el detalle
      muestra **la suma de los dos** y da lo correcto en ambos casos. La etiqueta vive en
      `ETIQUETA_EN_BLANCO`, compartida con el espejo.
    - **El espejo a Sheets vuelve a llevar el papel en blanco**, cerrando la decisión que había
      quedado abierta en 1A: va en su propia fila con `ITEM = "En blanco por REPO"`, el monto en
      **CONSUMO YDS** y la columna EN BLANCO vacía — "tal cual aparece en el reporte", pedido
      textual del usuario. En la captura viaja dentro de `filasSheets` para que el lote mande todo
      en **una** llamada; en el marcado manual se dispara aparte. El armado de la fila está en
      `filaSheetsEnBlanco()`, un solo lugar: duplicarlo sería duplicar el contrato con un libro que
      leen los Dashboards.
    - ⚠️ **Desmarcar o corregir deja una fila huérfana en la hoja**: anular revierte en Postgres,
      pero las anulaciones no se espejan (el legacy solo hace `append`). Es la convención de
      siempre; con el en blanco ahora corregible a propósito va a pasar más seguido.
    - **Vista tabular en Impresión de OPs** (`components/tabla-pendientes.tsx`, reemplaza
      `panel-pendientes.tsx`): agrupada por **impresora → orden**, con casilla de envío por orden,
      "seleccionar todas" por grupo y global, y el control del papel en blanco (casilla + cantidad)
      **en la fila de la ORDEN**.
      - **El control va por orden y no por ítem** porque el valor es de la orden: N controles
        escribiendo lo mismo invitan a poner dos números distintos, que es la contradicción que ya
        hubo que validar en el import. Y **no escondido en el detalle**, porque obligaría a abrir
        orden por orden, justo lo contrario de una vista para trabajar la cola de corrido.
      - La cantidad **solo se habilita con la casilla marcada**: un número editable con la casilla
        apagada hace creer que ya se cargó algo.
      - **`pendientes` ahora agrupa en el servidor** y su tope pasó de 200 a **2500 líneas**: el
        tope es por línea, y con ~3.8 líneas por OP, 500 órdenes son ~1,900 — 200 truncaba la mitad
        de la cola sin ninguna señal. Devuelve `truncado` y la pantalla lo **dice** en vez de
        callarlo.
      - **El contador es de LÍNEAS, no de órdenes**: seleccionar MS 1 (17 órdenes) dice "Enviar
        seleccionadas (53)". Decir "3 órdenes" cuando son 47 líneas confunde al estimar el rollo.
      - **El detalle se trae a demanda** (`components/detalle-orden.tsx`) y reusa `TarjetaLinea` sin
        tocarla. Traerlo con la lista sería pedir miles de tallas que nadie va a mirar; react-query
        lo cachea, así que expandir y colapsar no reconsulta. Dentro de la tabla las tarjetas van
        **sin botón de envío**: ofrecer dos caminos de envío en la misma pantalla es lo que produce
        el "creí que ya lo había mandado".
      - ⚠️ **El detalle va en una fila propia con `colSpan`, pegada a la de su orden.** El primer
        intento lo renderizaba después de la tabla entera para evitar el `colSpan`: con 17 órdenes
        en un grupo, expandir la primera mostraba su detalle a 17 filas de distancia. Encontrado
        mirando la captura, no por un error.
      - **Envío en tandas de 300 líneas** (`LINEAS_POR_TANDA`), con un **solo resumen al final**:
        con ~1,900 líneas son ~7 tandas y siete mensajes serían ilegibles. El tope lo manda el
        espejo (300 líneas ≈ 1,500 filas en la hoja); cuando el espejo se retire puede subir.
      - `GrupoColapsable.titulo` pasó de `string` a `ReactNode` (compatible hacia atrás) para poder
        poner el nombre de la impresora y sus contadores con estilos distintos.
    - **Verificado**: contra una instancia aislada con ids de Sheets falsos, el rango, la
      corrección anular-y-recrear y la forma del reporte (el detalle ya no trae `enBlancoYd`, las
      filas salen como `En blanco por REPO` con el monto en `consumoYd`, el resumen conserva la
      columna y el total cierra). En navegador: 4 grupos de impresora con sus contadores, 66
      órdenes, seleccionar MS 1 → "(53)", el detalle abre bajo su fila con las tarjetas reales,
      marcar el papel en blanco habilita la cantidad y guardarla en 8 queda en la base. **Cero
      desborde horizontal a 1600, 1280, 820 y 390 px** y consola limpia. Datos y usuario de prueba
      revertidos.
    - **Bug de 1B encontrado al revisar lo que el usuario hizo en la pantalla, no por una prueba
      propia** (`core.auditoria`, 2026-10-05): el campo de cantidad guardaba en CADA tecla, así que
      elegir 7 con las flechas disparó **diez PATCH seguidos** (4·2·6·7·8·9·10·9·9·9). Sobre una
      orden sin imprimir solo ensucia la auditoría, pero sobre una **ya impresa** cada paso ANULA Y
      RECREA la fila de consumo, así que dejaría cinco pares anulado/creado para un solo cambio de
      opinión. Corregido: la cantidad se guarda **al salir del campo o con Enter** (estado local
      mientras se escribe, `useEffect` para resincronizar con el servidor), y un valor fuera de
      rango no se manda — vuelve el del servidor en vez de dejar creer que guardó algo. Verificado
      con clic real: la secuencia completa pasó de ~12 PATCH a **3**, y las flechas disparan **0**
      hasta salir del campo. *Lección*: mirar `core.auditoria` después de que el usuario prueba
      algo encuentra defectos que ninguna prueba propia iba a encontrar.

  - **F5-1C · Tope (no muro) al enviar a la impresora de otro operario (2026-10-05)**. Pedido del
    usuario: "regularmente se le asigna a un solo operario de impresión una sola impresora, por lo
    que NO debería otro usuario poder enviar consumos a una impresora que otro esté usando",
    eligiendo explícitamente **el tope sobre el muro**.
    - ⚠️ **No puede ser un bloqueo, y eso descartó mi primer diseño.** Había propuesto resolver la
      pertenencia por quién montó el rollo; el usuario aclaró que un operario puede montar en la
      tarde, retirarse, y otro desmontar en la noche — "debe ser posible esa situación". Un muro
      rompería el cambio de turno, que es operación normal.
    - **La señal es ACTIVIDAD REAL, no una asignación**: no existe "impresora asignada" en el
      modelo, es una costumbre de planta. `ocupacionDeImpresoras()` usa dos fuentes, en orden de
      fuerza: el último `consumo_papel` vigente de esa impresora (alguien está trabajando ahí
      ahora) y, si no hay ninguno en la ventana, quién montó el rollo que sigue puesto. Dos
      consultas con `DISTINCT ON`, no una por máquina. La actividad propia **nunca** ocupa:
      avisarle a alguien que él mismo la está usando lo entrenaría a confirmar sin leer.
    - **Ventana de 8 horas = un turno** (`VENTANA_OCUPACION_MS`), elegida por el usuario entre tres
      opciones. Demasiado corta y el aviso calla a mitad de un turno que sí es de otro; demasiado
      larga y se vuelve rutina que se confirma sin leer, el peor resultado para un tope. El mensaje
      lleva **el "hace cuánto" exacto** para que decida quien está frente a la máquina — con los
      datos reales se vio su valor: MS 2 apareció como "la usa Administrador · envió hace 7 h 14
      min", que un operario lee y entiende que ya no está.
    - **El tope vive en el servidor**, no en la pantalla: `capturarUna()` rechaza con
      `ConflictException` y **respuesta estructurada** (`motivo: 'IMPRESORA_OCUPADA'` más
      `idImpresora`/`impresora`/`usuario`/`desde`) si la impresora no viene en
      `idsImpresoraAjenaConfirmadas`. Es una **lista explícita y no un booleano**: un "sí, mandá
      todo" confirmaría a ciegas máquinas que el operario no vio nombradas. Verificado que
      confirmar una impresora distinta **no** habilita la otra.
    - La ocupación se resuelve **una vez por lote** en `capturarLote()`, no por línea: un envío de
      300 líneas de la misma máquina habría hecho 300 veces la misma consulta.
    - **Migración `20261005140000_consumo_impresora_ocupada_por`** (+ rollback): columna nullable
      `impresora_ocupada_por` con FK `RESTRICT` a `core.usuarios`, CHECK (`<> creado_por` — dos
      iguales no significan nada y ensuciarían cualquier reporte que cuente estos casos) e **índice
      parcial** (los casos marcados son la excepción; es lo que hace barato el reporte futuro).
      Guarda el **usuario** y no un booleano: "lo envié sobre la máquina de Pedro" es la pregunta
      que se va a querer responder. Sin backfill: nadie envió sobre impresora ajena porque la regla
      no existía, así que NULL es el valor correcto para todo el histórico.
      - El registro es lo que **le da dientes al tope**. La alternativa (dejarlo solo en
        `core.auditoria`) se descartó con el usuario por tres costos concretos: ahí `id_usuario` es
        `ON DELETE SET NULL` —borrar un usuario le borra el nombre al histórico, ya pasó con los de
        prueba—, habría que parsear el detalle JSON, y el reporte saldría más caro.
    - **La fila `EN_BLANCO` HEREDA la marca** (`asegurarFilaEnBlanco` ganó el parámetro). Ese papel
      sale del mismo rollo ajeno: sin esto, el total de la prueba habría sido 4.132 yd en vez de
      **9.1320**, o sea el reporte perdía más de la mitad.
    - **El mensaje va en hora de Guatemala, no en ISO.** El primer intento mandaba
      `2026-10-06T05:19:21.316Z`, que para el operario son las 23:19 del día anterior y no le dice
      nada. `desde` viaja además estructurado para que la pantalla diga "hace 12 min".
    - Frontend: aviso ámbar en el encabezado de cada impresora ("La usa Ana · envió hace 9 min"), y
      **el tope se resuelve desde el resumen del envío**, no con un diálogo previo: si el servidor
      frena líneas, el aviso agrupa **por máquina** (no por línea: repetir "Ana usa la MS 1"
      cincuenta veces no agrega nada) y ofrece **"Confirmar y enviar igual (N línea(s))"**, que
      reenvía SOLO las frenadas. Se eligió así sobre un pre-diálogo porque no estorba el camino
      normal y funciona aunque `pendientes` no conozca esa impresora — el servidor es el que sabe.
    - **Decisión del usuario: NO se extiende a Reposiciones.** El operario de reposiciones no está
      usando la impresora, pide papel para reponer; avisarle que "otro la está usando" sería ruido.
    - **Verificado** contra la instancia aislada (ids de Sheets falsos) con dos usuarios
      desechables, uno ocupando y otro enviando encima: el CHECK, la FK y el RESTRICT rechazando lo
      que deben (23514 / 23503 / 23001), Beto ve la ocupación y Ana no la ve sobre sí misma, 409 sin
      confirmar, envío correcto confirmando, y las filas marcadas en la base con el usuario justo.
      **Con clic real en navegador**: el aviso en el encabezado, el botón de confirmar, y tras
      confirmar "1 línea(s) enviada(s)" con la fila registrada a nombre de quien la tomó. Cero
      desborde a 1600/1280/820/390 px y consola limpia. Datos y usuarios de prueba borrados.

  - **F5-1D · Estado del rollo en el encabezado y estimado de lo seleccionado (2026-10-05)**.
    - **El estado del rollo lo devuelve `pendientes()`, NO el `panel()` de Gestión de Rollos.**
      Medido antes de decidirlo: de los 7 roles que ven Impresión de OPs, **ANALISTA_COSTOS no
      tiene `costeo.rollo.ver`**, así que pedirlo desde el navegador le habría dado 403 y un
      encabezado vacío. Es la misma lección del reporte de consumo.
    - Pero **no se recalcula**: `estadoDeRollosPorImpresora()` nuevo en `costeo-rollos.service.ts`
      (inyectado vía `CosteoRollosModule`, que ya se exportaba) reusa `consumoPorMontajeIds()`, la
      fuente del panel, del historial y de la merma. Verificado que da **exactamente lo mismo** que
      el panel en las tres impresoras con rollo (1074.9433 / 1099.0892 / 1100.0000) — ese contraste
      es el que delataría una segunda fuente de verdad.
    - **El estimado por orden se calcula en el servidor** (convención #1) con las mismas fórmulas
      de la captura y el estándar vigente hoy: estándar × cantidad + enguiamiento + el papel en
      blanco **que todavía no se cobró** (si ya tiene su fila, sumarlo haría creer que el rollo
      rinde menos). Los estándares de toda la cola se resuelven en **una** consulta, igual que en
      `buscarPorCodigo` — con ~2,500 líneas, una por línea sería inviable.
      - **Prueba dura, la que importa**: capturar `26OP012954` bajó el rollo **195.9366 yd** contra
        un estimado de **195.9365**. O sea el número predice lo que de verdad se descuenta,
        incluido el papel en blanco.
      - Una orden con tallas sin estándar muestra **"falta estándar"** y no un estimado parcial:
        ese número haría creer que el rollo alcanza. Son además las tallas que impiden enviarla.
    - **El aviso de "no alcanza" es aviso, no bloqueo** (el usuario: "no se da mucho... debe ser
      registrado y el valor negativo en rojo"). Con todo MS 1 seleccionado dice "1,929.97 yd de
      1,074.94 — no alcanza para todo el lote (faltan 855.03 yd). Se puede enviar igual; el rollo va
      a quedar en negativo y eso queda registrado". El restante negativo **no se arrastra al rollo
      siguiente**: es la medición de cuánto rindió de más o de menos ese rollo respecto de lo que
      declaraba el fabricante, que era justamente lo que se quería deducir.
    - La suma es **por grupo** y no global: el rollo es de esa máquina, sumar la selección de las
      otras daría un contraste sin sentido.
    - ⚠️ **"Sin rollo montado" y "rollo sin yardas declaradas" dicen cosas distintas.** Un primer
      texto mostraba el segundo en los dos casos, lo que mandaba a buscar un dato del rollo cuando
      el problema era que no hay rollo. Encontrado verificando MS 6, que es el caso real.
    - **Verificado en navegador** con los 4 grupos reales: el papel y las yardas con % en cada
      encabezado, MS 6 con "Sin rollo montado", la columna Estimado con los valores del backend, y
      el contraste en los cuatro casos (no alcanza ×2, alcanza, sin rollo). Cero desborde a 1600,
      1280, 820 y 390 px; consola limpia. Datos y usuario de prueba borrados.
    - **Las 12 yd por montaje y las 4 yd por interrupción quedan CERRADAS, y con eso se cierra el
      bloque F5-1 — pero porque YA ESTÁN REGISTRADAS, no porque se decidiera dejarlas fuera**
      (aclaración del usuario tras consultarlo en planta, 2026-10-05). Es una distinción que
      importa, porque lo contrario llevaría a diagnosticar mal la merma:
      1. **Las 12 yd del arranque ya vienen prorrateadas dentro del consumo estándar de cada
         prenda.** El operario las mencionó como "lo que se desperdicia al montar el rollo", que
         suena a consumo no contabilizado, pero contablemente ya estaban tomadas en cuenta al
         armar el estándar. O sea que modelarlas aparte (`origen='MONTAJE'`) las habría cobrado
         **dos veces**.
      2. **Las interrupciones SON el papel en blanco.** Las "4 yd" eran un aproximado que el
         operario dio de memoria; por eso el monto quedó configurable entre 2 y 10 en F5-1B, que
         es justamente lo que hacía falta: no siempre es el mismo.
      - **Consecuencia, y es buena**: la merma del desmontaje vuelve a medir **solo lo
        inexplicado**, sin arranques ni interrupciones legítimos adentro. Y el estimado de 1D es
        completo, no optimista: el arranque viaja dentro del estándar y el papel en blanco se suma
        aparte cuando falta cobrarlo.
      - ⚠️ **Una versión anterior de esta nota decía lo contrario** —que esas yardas caían en la
        merma y que el estimado era optimista—. Era incorrecto: se escribió antes de que el usuario
        confirmara el prorrateo. Si un análisis futuro encuentra esa afirmación en algún lado, está
        equivocada.
      - El **reporte de conciliación** (`rollo = Σ OP + arranques + interrupciones + merma`) pierde
        su motivo por lo mismo: no hay conceptos sueltos que conciliar, ya están todos dentro del
        consumo registrado.

  - **El desmontaje deja de pedir la lectura del rollo, y la merma se retira (2026-10-06)**. El
    usuario preguntó si no convenía que el valor se registrara solo, sin intervención. Mi primera
    respuesta fue que no —"es el único dato físico del sistema"—, **y estaba mal calibrada**: al
    preguntarle cómo se mide el rollo en planta, confirmó que **se estima a ojo por el diámetro**,
    sin instrumento. Eso cambia todo: pedir un número de cuatro decimales (`1031.7904`) sobre una
    estimación visual es falsa precisión, y la merma que salía de su diferencia medía, en buena
    parte, el pulso de quien estimaba.
    - **`yardasFinales` salió del DTO**: lo calcula el servidor como `iniciales − consumo
      histórico`, el mismo "Restante" del panel. Verificado inyectando `yardasFinales: 5` en el
      cuerpo: el servidor lo **ignoró** y guardó 1000. El `whitelist` del ValidationPipe descarta
      lo que el DTO no declara, así que el cliente ya no puede decidir un dato de inventario.
    - **Se sigue GUARDANDO aunque sea derivable**, y no es redundancia: congela cuánto quedaba en
      *ese* momento. Si después se carga consumo con fecha retroactiva contra ese montaje,
      recalcularlo daría otro número y el hecho histórico se perdería. Queda `null` si el rollo no
      trae `yardas_iniciales` — null dice "no se sabe" mejor que un 0 inventado.
    - **`merma` y `yardasUsadasFisicas` se quitaron de `detalleMontaje()`**, no solo de la
      pantalla. Con las yardas finales derivadas del propio cálculo, los términos se cancelan y la
      merma da **cero por construcción**: no medía nada, y un campo que siempre vale 0 termina en
      un reporte creyendo que significa algo. El modal muestra ahora "Queda en el rollo · es lo que
      se va a registrar" en su lugar.
    - **Qué se perdió, dicho explícito**: ya no se puede detectar a nivel de rollo que falten
      consumos por cargar, ni estimar en agregado si los rollos vienen con más o menos yardas de
      las que declara el fabricante. Era una medición ruidosa —se promediaba sobre muchos rollos—
      pero era la única. **Revertirlo es barato**: devolver `yardasFinales` al DTO y recuperar las
      dos líneas de cálculo, que quedaron documentadas en el servicio. La columna nunca se borró.
    - Verificado con curl (el valor inyectado ignorado, doble desmontaje 409, estado inválido 400,
      cuerpo vacío 400) y **con clic real en el navegador**: el modal sin campo numérico, sin la
      palabra "Merma", y el desmontaje completo en un clic guardando 1000.00 yd. Cero desborde a
      1500/820/390 px y consola limpia. Factura, rollo, montaje y usuario de prueba borrados.
    - **Dos cosas que se revisaron y NO hizo falta tocar**: dejar el campo vacío adrede ya era
      imposible (la pantalla cortaba y el DTO exigía el campo, 400), y declarar *menos* yardas de
      las reales **sube** la merma en vez de bajarla, así que nunca fue la vía para esconder
      desperdicio — el riesgo estaba en el sentido contrario. El usuario decidió **no** separar el
      papel descartado por daño de la merma inexplicada por ahora.

  - **Bitácora de usuarios — CONSTRUIDA (2026-10-09)**. Analizada y decidida el 2026-10-07, hecha
    hoy. Lo que pidió el usuario, en tres puntos, y cómo quedó cada uno.
    - **1. El username como TEXTO**, no como referencia. Su criterio textual: *"si el usuario se
      retira de la empresa, ya no me interesa, pero sí me interesa saber qué hizo"*. Es lo
      **contrario** de `montaje_rollo.desmontado_por` (FK `RESTRICT`), y acá es correcto porque la
      auditoría no protege integridad: solo narra. Migración
      `20261009160000_auditoria_usuario_texto` (+ rollback): columna `usuario_nombre` + backfill.
      La FK se conserva —sirve mientras el usuario exista—; el texto es lo que sobrevive.
      - **Verificado con la prueba que importa**: se creó un registro, se borró el usuario, y
        `id_usuario` quedó en NULL mientras `usuario_nombre` siguió diciendo `qa_bitacora`.
      - Backfill en local: **273 recuperados, 0 pendientes**, 145 irrecuperables (usuarios de
        prueba ya borrados). En producción solo 3 registros habían perdido su autor.
    - **2. Asignable por rol**: `plataforma.auditoria.ver` ya existía y la pantalla de Roles permite
      dárselo a quien sea sin tocar código. No hizo falta nada nuevo.
    - **3. Lenguaje natural, no un volcado de tabla.** `narrador.ts` traduce entidad+acción+datos a
      una frase. Resultado real sobre los datos: *"admin montó un rollo en la MS 1 · rollo
      777-10-3"*, *"admin sacó de circulación los rollos 2 al 3 de la factura Prue01"*.
    - ⚠️ **La IP no se estaba capturando: 0 de 418 registros.** Las columnas `ip_origen` y
      `user_agent` existían desde F1 y **nadie las llenaba**. El usuario las pidió explícitamente
      ("la ip o algo que identifique la computadora"), así que se agregó:
      - `common/contexto-peticion.ts` — `AsyncLocalStorage` con IP, user agent, username y empresa.
        **Por qué y no un parámetro más**: hay **45 llamadas** a `registrar()` en 12 servicios y
        ninguna tiene acceso al request; agregarlo como parámetro obligaba a tocar los 45 y
        bastaba olvidar uno para que ese registro quedara sin IP en silencio.
      - `ContextoUsuarioInterceptor` copia el username y la empresa **del JWT**. Va en un
        interceptor y no en el middleware porque los middlewares corren ANTES de los guards: ahí
        todavía no hay usuario. Y no se resuelve con una consulta porque `capturarLote` registra
        una entrada **por línea**: un envío de 300 haría 300 consultas para el mismo nombre.
      - ⚠️ **`trust proxy` a `'loopback'`, no a `true`.** Nginx manda `X-Real-IP` pero la app no le
        creía, así que `req.ip` habría sido la del proxy. Con `true`, cualquiera que llegue directo
        al puerto de la API desde la red podría mandar un `X-Forwarded-For` inventado y **falsear
        quién hizo la acción**. Con `loopback` solo se honra si viene de Nginx, que corre en el
        mismo host.
      - Los **418 registros históricos nunca van a tener IP**: ese dato no existía.
    - ⚠️ **Segundo hallazgo: solo 29 de 418 registros tenían empresa.** Nada más
      `usuario_empresa_rol` la pasaba. Al hacer que el controlador filtrara por la empresa del
      token —lo correcto para multi-tenant— **la bitácora pasó a mostrar 22 registros en vez de
      411**. Corregido en dos frentes: los nuevos la llevan (sale del mismo contexto), y el filtro
      incluye los `NULL` históricos con un comentario que dice por qué. Con el tiempo esa rama deja
      de hacer falta.
    - ⚠️ **`id_entidad` NO es uniformemente la clave de `entidad`**, medido sobre las 45 llamadas:
      `costeo.rollo_papel` guarda el id de la FACTURA; `costeo.consumo_papel` a veces el consumo y
      a veces la línea; `consumo_estandar` y `linea_produccion` a veces el literal `'import'`;
      `insumos`/`productos`/`desarrollos` a veces una lista de CÓDIGOS; `usuario_empresa_rol` a
      veces `idUsuario-idEmpresa-idRol`; y `roles`/`core.roles` son la misma tabla con dos nombres.
      Por eso el narrador **nunca asume que el id resuelva**: si no resuelve, muestra lo que hay.
      Inventar un código sería peor que un número.
    - **"A parcial", como se acordó**: se resuelven a código legible las 13 entidades cuyo id es
      una clave confiable, **en lote por tipo** (una consulta por tipo presente en la página, no
      una por fila). Además se resuelven ids que viven DENTRO del JSON (`idRolloPapel`,
      `idImpresora` de un montaje), sin lo cual la entrada más frecuente diría "montó un rollo" sin
      decir cuál ni dónde.
    - **El "de X a Y" solo existe en 17 de 221 UPDATE**: el resto guarda el JSON `null` como estado
      anterior. Cuando no hay "antes", se muestra el valor nuevo a secas, que es lo único que de
      verdad se sabe.
    - `listar()` reemplaza al anterior (devolvía el id y no el nombre, filtraba solo por empresa y
      entidad, tope fijo de 50 sin paginación, ninguna pantalla lo usaba): ahora filtra por
      **usuario, rango de fechas, entidad y acción**, con paginación. Las fechas se anclan a
      **UTC-6**, mismo criterio que el reporte de consumo, con límite superior exclusivo sobre el
      día siguiente.
    - **Pantalla** `/bitacora`, en el desplegable del avatar junto a Usuarios y Roles — donde la
      nota de esa sesión ya anticipaba que iría. Abre con los **últimos 7 días**. Del user agent se
      muestra sistema y navegador ("Windows · Chrome"), con la cadena completa en el `title`.
    - **Verificado**: narración sobre los 411 registros reales, **0 sin traducir** de 25 revisados;
      filtros medidos (usuario=admin 263 · accion=UPDATE 221 · entidad=montaje 45 · un día 22) y
      fecha mal formada → 400. En navegador: el ítem aparece en el menú, 121 acciones en 7 días,
      filtrar por usuario baja a 63, cero desborde a 1500/820/390 px y consola limpia. Datos y
      usuarios de prueba borrados.
    - **Lo que queda abierto**: normalizar los nombres de entidad (que todos lleven schema) — hoy
      el narrador acepta las dos formas, que era la opción que no toca datos históricos.

  - **Plantilla de Órdenes: fuera Enguiamiento e Imagen, y el parser deja de leer por posición
    (2026-10-07)**. Tres dudas del usuario probando la carga
    real, las tres verificadas contra el código y los datos antes de responder:
    1. **La línea de producto lleva SOLO el nombre, sin el cliente** (que ya va en su columna). Los
       valores reales son `Basketball`, `Jersey` y `Short`. El modelo guarda el par
       `(cliente, nombre)`, así que escribir `BSN Basketball` deja la fila pendiente. La confusión
       venía del legacy, donde el campo CLIENTE traía los dos pegados — justamente lo que motivó
       modelarlo como catálogo aparte.
    2. **El enguiamiento SÍ lo calcula el servidor** (`cantidad × factorEnguiamiento` al capturar
       el consumo). El valor de la plantilla **no alimentaba ningún cálculo**: su único uso era un
       aviso de contraste en Impresión de OPs. Y ese contraste vale poco, medido: el enguiamiento
       que Diseño teclea **es la misma fórmula redondeada a un decimal** (desviación media 0.02 yd
       sobre 1,128 filas reales), contra un umbral de 0.15 — o sea que compara el cálculo consigo
       mismo y prácticamente nunca salta.
    3. **`imagen` no la mostraba ninguna pantalla** (solo existía en el tipo, con un comentario que
       dice que se omite a propósito) y venía **vacía en las 253 líneas reales**. Entró en F3 por
       "no perder los campos que el `copiarDatos()` legacy descartaba", pero nadie la va a llenar a
       mano en un Excel.
    - La plantilla pasa de **36 a 34 columnas**. Las columnas siguen en la base —
      `enguiamiento_yd` toma su default 0 e `imagen` queda null— para cuando exista el módulo de
      Producción; lo que se quitó es la obligación de teclearlas.
    - ⚠️ **El riesgo real no era quitar las columnas sino el parser.** Leía TODO por índice fijo y
      las tallas desde `IDX_TALLA_INICIO = 18`, así que quitar dos columnas del medio corre todas
      las siguientes: un archivo armado con la plantilla anterior habría cargado las cantidades en
      **la talla equivocada, sin ningún error** — el modo de falla que ya estaba advertido en el
      comentario de `TALLAS_IMPORT_LINEAS`, y que esta vez iba a ocurrir de verdad.
      - Corregido: `resolverColumnas()` ubica **todas** las columnas por NOMBRE de encabezado
        (`ALIAS_COLUMNAS`, normalizado sin tildes), incluidas las tallas una por una. Los nombres
        viejos quedan como alias, así que las dos plantillas conviven: la vieja trae columnas de
        más que simplemente se ignoran.
      - **Verificado con los dos formatos en paralelo**: el archivo nuevo y el viejo (con
        Enguiamiento, Imagen y "Línea de producto") cargan **ambos** `M:7 · XL:3`. Sin esto el
        viejo habría cargado esas cantidades corridas dos tallas.
      - De paso, un archivo sin la fila de encabezado esperada ahora da **400 nombrando qué
        columnas faltan** —con el nombre legible, no el normalizado— en vez de leer filas vacías.
    - **Dos hojas de referencia nuevas** en la plantilla, mismo patrón que "Tipos de papel" del
      import de rollos: **Clientes** (código + nombre, 100 filas) y **Líneas de producto**. Esta
      última lleva el **cliente además del nombre** a propósito: el valor válido depende del
      cliente, así que una lista suelta de nombres dejaría elegir una que no existe para ése. Si no
      hay ninguna dada de alta, la hoja lo dice en vez de salir vacía.
    - ⚠️ **"Línea de producto" se renombró a "Deporte" y se REVIRTIÓ el mismo día.** Queda
      anotado porque el error de criterio es reutilizable: al renombrarlo verifiqué los *valores*
      del catálogo (y advertí que `Jersey` quedaba forzado) pero **no verifiqué si ya existía algo
      llamado "deporte"** en el sistema. Existía: `recetas.deportes`, con 9 deportes reales
      (Football, Basketball, Soccer, Baseball, Volleyball, Compression, Track, Training, Lacrosse).
      El usuario lo encontró al abrir la plantilla nueva.
      - **Son dos cosas distintas y ambas tienen razón de ser.** `costeo.linea_producto` es la
        agrupación comercial **por cliente** heredada del legacy (de ahí `Jersey` y `Short`), y
        `costeo.plantilla_insumo` cuelga de ella para F5. `recetas.deportes` es el catálogo global
        que valida `recetas.productos.deporte` vía `deporteEsValido()`.
      - **Dónde vive el deporte, decidido con el usuario**: en el PRODUCTO. Una camiseta de
        basketball lo es sin importar qué cliente la pida, así que una estadística por deporte sale
        de `linea_produccion → producto → deporte` **sin capturar nada nuevo en la OP**. Capturarlo
        también en la orden habría creado dos fuentes que se contradicen — y la de la OP es la peor
        de las dos: no tiene catálogo cerrado (acepta cualquier texto) y está partida por cliente,
        así que `Volleyball` y `Voleibol` serían deportes distintos para siempre.
      - ⚠️ **El corte por deporte NO se puede usar todavía**: el campo está en **4 de 1,287
        productos** (todos "Football") y en **0 de los 13** que usan las OP cargadas. El modelo está
        bien; lo que falta es llenarlo. Pendiente, con el usuario al tanto.
      - **El parser acepta los cuatro nombres** (`Línea de producto (nombre, opcional)`, el alias
        corto, y los dos con "Deporte" que existieron ese rato), así que cualquier archivo ya
        armado carga igual. Verificado con los tres encabezados sobre las mismas cantidades.
    - **Verificado con curl y en navegador**: plantilla de 34 columnas con 3 hojas, los tres
      encabezados viejos ausentes; preview y aplicar con la plantilla nueva (deporte válido pasa,
      uno inexistente queda pendiente con el mensaje que indica dónde darlo de alta) y lo escrito
      en la base con `enguiamiento_yd = 0`, `imagen = null` y las tallas correctas. En navegador el
      modal dice "Deportes"/"Deporte" y no queda ningún "Líneas de producto" en pantalla, consola
      limpia. Datos y usuarios de prueba borrados — la base volvió a 68 OP / 253 líneas / 7,969
      piezas.

  - **Cierre de sesión por inactividad, configurable por usuario y por rol (2026-10-07)**. El
    usuario preguntó en cuánto tiempo se cierra la sesión si deja la computadora, y la respuesta
    honesta era **que no se cierra nunca**. Lo construido es el cierre por inactividad; el **tope
    duro de 13 horas** quedó explícitamente **para después**, por decisión suya tras ver el costo de
    cada parte.
    - ⚠️ **Lo que había NO era un cierre de sesión, y confundirlos llevaba al arreglo equivocado.**
      El access token dura 15 minutos, pero `apiFetch` lo **renueva solo** con el refresh token de
      30 días en cuanto recibe un 401. O sea que una pantalla abierta se mantenía viva
      indefinidamente, y una abandonada con una pantalla que refresca sola (Impresión de OPs tiene
      `refetchInterval: 30_000`) **se renovaba para siempre sin que nadie la tocara**. Acortar el
      TTL del token no cerraba nada: solo renovaba más seguido.
    - **La actividad se mide por el teclado y el mouse, no por tráfico de red**
      (`mousedown · mousemove · keydown · touchstart · scroll · wheel`). Es la distinción que hace
      que esto funcione: contar las peticiones habría dejado vivas justamente las pantallas que se
      auto-refrescan, que es el caso que se quería cerrar.
    - **Cadena de resolución, de más específico a más general**: lo del **usuario** manda sobre lo
      del **rol**; con varios roles gana el **más corto**; si nadie opina, **15 minutos**. Se
      resuelve con `!= null` y no con `||`, porque **0 significa "nunca cerrar"** y un `||` lo
      habría tratado como "sin valor" — el bug clásico de este tipo de cadena.
    - Migración `20261007200000_inactividad_por_usuario_y_rol` (+ `rollback.sql`): columna
      `minutos_inactividad` **nullable** en `core.roles` y `core.usuarios`, con
      `CHECK (IS NULL OR BETWEEN 0 AND 1440)`. NULL y 0 dicen cosas distintas a propósito: NULL es
      "mirá el nivel siguiente", 0 es "nunca cerrar". El rango va en la base y no solo en el DTO,
      mismo criterio que el 2-10 del papel en blanco.
    - **El valor viaja en los claims del JWT**, así que el navegador no necesita pedirlo aparte y
      no hay una petición extra por sesión. La contracara: **cambiarlo le aplica al usuario en su
      próximo login**, no al instante.
      - ⚠️ `emitirSesion()` arma los claims a mano en **3 lugares** (login, selección de empresa,
        refresh). El campo nuevo se declaró **obligatorio y no opcional** justamente para que el
        compilador señalara los tres; con un `?` habría compilado perfecto dejando dos caminos
        emitiendo tokens sin el dato, y el síntoma sería "a veces no cierra".
    - **Aviso antes de cerrar, con un botón para seguir.** El aviso dura `min(60s, 20% del límite)`
      — **el primer intento usaba 60s fijos y con un límite de 1 minuto el banner quedaba visible
      todo el tiempo**, encontrado en la prueba de navegador, no por el typecheck. El reloj es un
      `setInterval` de 1 segundo y no un `setTimeout` largo: una laptop suspendida retrasa el
      timeout y despertaría con la sesión todavía abierta.
    - La última actividad se comparte entre pestañas por `localStorage`, con try/catch: tocar una
      pestaña mantiene vivas las demás, que es lo que espera cualquiera con el ERP abierto en dos
      lados.
    - **Dónde se edita**: en el usuario, dentro de su modal de `/usuarios`; en el rol, en `/roles`.
      - ⚠️ **El tiempo del rol NO marca el rol como `personalizado`**, a diferencia de sus permisos.
        Esa bandera existe para que el seed deje de reconciliar **permisos**, y encenderla por un
        cambio de tiempo de sesión le congelaría los permisos en el próximo despliegue sin que nadie
        lo haya pedido. Por lo mismo **ADMIN sí se edita acá** aunque no se editen sus permisos: el
        tiempo de inactividad no es algo que el seed garantice.
      - Los campos se manejan como **texto y no como número** en los dos formularios: vacío ("usar
        el del nivel siguiente") es distinto de 0 ("nunca cerrar"), y un `number` pierde esa
        diferencia.
    - ⚠️ **Bug propio, atrapado por el guard de arranque y no por mí**: al insertar el método nuevo
      en el controller quedó **entre** el `@RequirePermissions` existente y `@Patch('roles/:id/
      permisos')`, o sea le robó el decorador al método de abajo. `verificarRutasGateadas()` abortó
      el arranque nombrando exactamente `PATCH /roles/:id/permisos`. Es precisamente el modo de
      falla para el que se escribió ese guard: sin él, ese endpoint habría quedado abierto a
      cualquier autenticado sin ningún síntoma.
    - **Verificado**: el CHECK rechazando −5, 1500 y 4.5 por SQL directo; la cadena completa con 5
      logins reales (`15` por default · `60` solo del rol · `5` con dos roles · `3` del usuario
      sobre el rol · `0` que no cae al rol); el endpoint del rol en 9 casos (45/0/null OK, −5/1441/
      4.5 → 400, rol inexistente → 404, sin permiso → 403, ADMIN → 200) más que `personalizado`
      quedó en `false` y la auditoría registró el antes/después. En navegador: el aviso salió a los
      ~145s de un límite de 3 min con "33s" en el contador (exactamente `180 − min(60, 36)`),
      "Seguir conectado" lo escondió sin perder la sesión, y con un límite de 1 min la sesión sí
      llegó al login. La pantalla de Roles guarda, vacía y valida fuera de rango; el campo del
      modal de Usuarios persiste y vuelve a vacío. Cero desborde a 1440/820/390 px y consola
      limpia. Usuarios y roles de prueba borrados.
    - **Lo que falta, y por qué no está**: el **tope duro** necesita un instante de "cuándo empezó
      la sesión" que **no se renueve** en cada refresh — hoy no existe ningún campo así, y la
      rotación del refresh token borra cualquier rastro del original. Es trabajo aparte, no un
      ajuste del límite de arriba.

  - **Montar ya no cierra el montaje anterior en silencio: hay que desmontar primero
    (2026-10-09)**. Lo encontró el usuario al revisar el manual del operador.
    - **El agujero no estaba donde parecía**, y la distinción importa porque cambia el arreglo.
      Reproducidos los dos escenarios:
      | Escenario | Antes |
      |---|---|
      | El **mismo rollo** en otra impresora | **Ya se bloqueaba**: `409 — El rollo está en estado MONTADO` |
      | **Otro rollo** en la **misma** impresora | **Pasaba en silencio** |
    - En el segundo caso el montaje anterior se cerraba solo, dejando `desmontado_por` y
      `yardas_finales` en NULL y el rollo en `EN_BODEGA` — o sea **sin que nadie dijera si se
      agotó, si se descartó o si le quedaba papel**, que es justamente lo que el desmontaje
      registra. El estado del rollo quedaba inventado por el sistema.
    - ⚠️ **El auto-cierre no era una regla de negocio.** Venía de `PROMPT_CLAUDE_CODE.md §6.0`,
      pero existía para no chocar contra el `EXCLUDE USING gist` de `montaje_rollo`, que **ya**
      impedía dos montajes solapados en la misma impresora. Rechazar es más simple y deja el
      registro completo.
    - `montar()` ahora tira **409 con respuesta estructurada** (`motivo: 'IMPRESORA_CON_ROLLO'`
      más `impresora`, `rollo` e `idMontajeRollo`), nombrando el rollo que hay que desmontar.
      Estructurado y no por el texto, mismo criterio que `SIN_ROLLO_MONTADO` y
      `OP_EN_OTRA_EMPRESA`.
    - **Frontend**: el paso 1 de Montaje mostraba "Con rollo"/"Libre" **pero dejaba elegir
      cualquiera**, y recién fallaba al confirmar. Ahora la ocupada queda **deshabilitada** y
      muestra el código del rollo que la bloquea. El aviso del paso 2, que decía *"al confirmar se
      cierra automáticamente ese montaje"*, decía justo lo contrario de lo que ahora pasa.
    - De paso, `codigo-rollo.ts` nuevo: el formato `<factura>-<total>-<secuencia>` estaba repetido
      **en 5 lugares** del frontend y tiene que coincidir con la vista `costeo.v_rollo_codigo`, que
      es lo que viaja a los Google Sheets como NRollo. Ahora vive en un solo lado.
    - ⚠️ **Consecuencia en planta, no solo en el código**: si un rollo se acabó y alguien ya lo
      sacó de la máquina, quien monte el siguiente tiene que ir primero a desmontar el viejo y
      decir en qué estado quedó. Es un clic más, y es exactamente el registro que se perdía.
    - **Los montajes ya cerrados en silencio se quedan como están** — no hay forma de reconstruir
      en qué estado quedó cada rollo e inventarlo sería peor. Quedan identificables por
      `desmontado_en IS NOT NULL AND desmontado_por IS NULL`.
    - ⚠️ **Corrección de una medición propia**: primero reporté que esto "ya había pasado 2 veces"
      en los datos. Es **1** (montaje id 28). El segundo lo había creado **mi propia prueba** unos
      segundos antes de contar, dentro del mismo script. *Lección*: un script que modifica datos y
      después mide el histórico se cuenta a sí mismo; hay que tomar la medición **antes** de tocar
      nada, o excluir lo propio explícitamente.
    - **Verificado**: antes del cambio, montar otro rollo en la misma impresora daba 201 y dejaba
      el montaje anterior cerrado sin autor ni yardas. Después: **409** con el código del rollo que
      bloquea, el montaje anterior **sigue abierto** y el rollo en `MONTADO`; desmontando como
      corresponde (`AGOTADO`) y montando el otro, 200 y 201, con el montaje viejo **sí** con autor.
      En navegador, de 14 impresoras las 4 ocupadas quedaron deshabilitadas mostrando su rollo
      (`MS 1 · CON ROLLO · 777-10-3`) y **ninguna ocupada quedó clickeable**. Cero desborde a
      1500/820/390 px y consola limpia. Datos y usuarios de prueba borrados.

  - **La línea de producto pasa a ser un catálogo GLOBAL (2026-10-09)**. El usuario preguntó por
    qué el modal pedía cliente **y** línea, en vez de solo la línea para cualquier cliente. Al
    revisarlo, **tenía razón y el motivo original era más débil de lo que parecía**.
    - **Por qué estaba por cliente**: en el legacy el campo `CLIENTE` traía los dos pegados
      (`BSN Jersey`, `BSN Short` — ANEXO_A §2.3). Al separarlos, la línea quedó colgando del
      cliente **porque así venía en el origen**, no porque se hubiera verificado que lo necesitara.
    - **Lo que mostraron los datos antes de decidir**: `plantilla_insumo` —la tabla de F5 que iba a
      atar insumos a cada línea, y que era *la* justificación del desglose por cliente— tiene
      **0 filas**; y solo **1 de 68 OP** usaba el campo. En producción, **0 líneas y 0 OP**. O sea
      que el desglose no compraba nada concreto y migrar salía casi gratis.
    - **El argumento que decidió**: `Jersey` y `Short` son **tipos de prenda**, no algo de BSN. Por
      cliente, con 100 clientes habría 100 "Jersey" y una estadística por línea tendría que agrupar
      por texto entre clientes. Es **el mismo problema del `deporte`**, que ya se había resuelto
      dejándolo en el PRODUCTO para que `Volleyball` y `Voleibol` no fueran dos cosas distintas.
      El usuario confirmó que la quiere justamente para estadísticas por línea.
    - Migración `20261009140000_linea_producto_global` (+ rollback): quita `id_cliente` y su FK, y
      cambia `UNIQUE (id_cliente, nombre)` por `UNIQUE (nombre)`. Lleva una **guarda que aborta** si
      hubiera nombres repetidos entre clientes — en ese caso habría que fusionarlos y repuntar
      `orden_produccion.id_linea_producto` antes, y dejarlo a medias sería peor.
      - ⚠️ **El rollback NO puede reconstruir a qué cliente pertenecía cada línea**: devuelve la
        columna vacía y nullable. Ese dato se saca del respaldo previo al despliegue o no se saca.
    - **`plantilla_insumo.id_linea_producto` NO se tocó.** Si en F5 resulta que un mismo tipo de
      prenda lleva insumos distintos según el cliente, **el cliente va ahí** —donde ocurre la
      variación— y no en el catálogo de líneas, que se mantiene único.
    - **Propiedad que hizo segura la migración de código**: quitar el campo del modelo rompió la
      compilación en **11 puntos**, todos en `costeo-ordenes.service.ts`, así que el compilador
      obligó a visitar cada uno (mismo efecto que el `@@unique` en la separación por empresa). El
      mapa del import pasó de `${idCliente}::${nombre}` a solo el nombre, y el mensaje de error de
      la fila dejó de hablar del cliente.
    - La hoja de referencia "Líneas de producto" de la plantilla pasó de 3 columnas (código de
      cliente, cliente, línea) a **una sola**. El modal perdió el `<Select>` de cliente y la columna
      Cliente de su tabla, y gana una línea que lo explica: *"Son tipos de prenda y sirven para
      cualquier cliente"*.
    - `GET /costeo/ordenes/clientes` **queda sin consumidor en el frontend** (lo usaba solo ese
      modal). Se dejó el endpoint: es una lectura de catálogo gateada y probablemente sirva para
      filtros más adelante.
    - **Verificado con curl y en navegador**: el listado ya no trae `cliente` ni `idCliente`; alta
      sin cliente 201, duplicada 409, nombre en blanco 400, y mandar `idCliente` igual lo descarta
      el `whitelist` y crea bien; **el import resuelve `Jersey` —creada cuando era de BSN— usando
      cualquier cliente**, que es justo lo que antes fallaba; la hoja de la plantilla trae una sola
      columna. En navegador: **0 comboboxes** en el modal, única etiqueta "Nombre de la línea", el
      alta funciona, y **ya no pide el catálogo de clientes** (medido interceptando la petición).
      Cero desborde a 1500/820/390 px y consola limpia. Datos y usuario de prueba borrados.
    - *Nota de método*: una aserción de la prueba en navegador dio "queda el selector de Cliente:
      SÍ" — era un **falso positivo de mi selector**: `text=Cliente` busca por subcadena sin
      distinguir mayúsculas y matcheó mi propia frase explicativa. Se verificó bien buscando el
      control (`[role="combobox"]`), no el texto.

  - **Rollos que ya se gastaron FUERA del ERP: estado `CONSUMIDO_FUERA` (2026-10-09)**. Escenario
    real del usuario: una factura de 40 rollos cuyos **primeros 20 se consumieron en el WebApp
    legacy de Google Sheets**, antes de que existiera Costeo. Si se registran los 40, esos 20
    quedan montables por error aunque físicamente ya no existan; si se registran solo 20, el
    código sale `X-20-1`…`X-20-20` en vez de `X-40-21`…`X-40-40`.
    - **El hallazgo que simplificó todo: el modelo YA lo permitía.** El código del rollo es
      `numero_factura || '-' || total_rollos || '-' || secuencia`, y las únicas restricciones son
      `secuencia > 0` y `UNIQUE (factura, secuencia)`. **Nada exige que la secuencia empiece en 1
      ni que sea contigua**, y `total_rollos` es independiente de cuántas filas existan. Lo único
      que lo bloqueaba era el código del ingreso (`secuencia: i + 1` y `secuencia: ++secuencia`).
    - **Decisión del usuario, que resultó mejor que mi primera propuesta.** Yo había propuesto que
      el ingreso aceptara "primer rollo" y se registraran solo 20. Él aclaró que **los primeros 20
      sí están registrados en el legacy**, y eligió registrar los 40 y marcar los que ya no
      existen. Es superior: la factura conserva sus 40 rollos y su costo completo, que es lo que
      un día va a querer conciliar F5 contra la factura del proveedor.
    - ⚠️ **Un estado NUEVO y no `AGOTADO`.** Un rollo AGOTADO en este sistema tiene su consumo
      registrado acá; éste no. Mezclarlos haría que un reporte de "yardas compradas contra
      consumidas" los contara como una **merma gigante que nunca ocurrió**. El estado propio los
      deja excluibles. **Pendiente para F5: cualquier reporte de consumo debe excluir
      `CONSUMIDO_FUERA`.**
    - ⚠️ **Un estado y no una columna `activo`.** `rollosDisponibles()` filtra `EN_BODEGA` y
      `montar()` lo **revalida con un 409** (verificado antes de diseñar: no es solo un filtro de
      lista), así que un valor nuevo queda fuera de los dos **sin tocar esa lógica**. Un booleano
      aparte además permitiría el estado contradictorio "EN_BODEGA pero inactivo".
    - Migración `20261009120000_rollo_consumido_fuera` (+ rollback): amplía el CHECK de `estado` y
      agrega `consumido_fuera_motivo`/`_por`/`_en`, con un CHECK que los exige **juntos y solo**
      con ese estado, y FK `RESTRICT` hacia `core.usuarios` (mismo criterio que
      `montaje_rollo.desmontado_por`: el rastro sobrevive al borrado del usuario). El rollback pasa
      los marcados a `DESCARTADO` **antes** de restaurar el CHECK viejo, o el ALTER fallaría.
    - **`PATCH /costeo/rollos/marcar-consumido-fuera` va por RANGO**, no de a uno: el caso real son
      bloques seguidos y marcar 20 rollos uno por uno serían 20 clics. Es **reversible** con el
      mismo permiso (los devuelve a `EN_BODEGA`), e idempotente: re-marcar devuelve
      `afectados: 0, sinCambio: 20` en vez de fallar.
    - **Dos rechazos que importan**: un rollo `MONTADO` ahora, y un rollo **con historial de
      montaje en este ERP aunque ya esté desmontado** — si se montó acá, su consumo sí está
      registrado acá y el estado sería mentira.
    - **Permiso nuevo `costeo.rollo.marcar_consumido_fuera`**, pedido explícito del usuario ("que
      pueda hacerlo solo un administrador"). Vive en `PERMISOS_COSTEO`, así que lo reciben **solo
      ADMIN y ADMIN_IT_COSTEO** — BODEGUERO tiene `costeo.rollo.ingresar` y **no** alcanza, que era
      justamente el punto. Asignable a otro rol desde `/roles` sin tocar código.
    - **El motivo es obligatorio**, en el DTO y en la base. Dentro de un año, "se consumieron en el
      Google Sheets antes de arrancar el ERP" explica lo que de otro modo parece un error de carga.
    - La tarjeta del frontend va en "Corregir ingreso" pero **fuera del gate de `editable`**: una
      factura con un rollo ya montado no se puede corregir, pero sus rollos que nunca se usaron sí
      se pueden marcar. El servidor rechaza uno por uno los que tengan historial.
    - **Verificado**: el CHECK probado a propósito en sus 6 casos (sin motivo, motivo en blanco,
      motivo sin el estado y estado inventado → rechazados; el caso bueno y los 4 estados de
      siempre → aceptados). El endpoint con usuarios desechables: BODEGUERO **403**, sin motivo
      400, marcar 1-20 deja 20 montables, **montar uno marcado pasando el id directo → 409**,
      re-marcar 0/20, revertir 1-5, rango invertido 400, fuera de la factura 404, factura
      inexistente 404, rollo montado 409, y **rollo desmontado con historial 409**. Contra la API,
      los disponibles quedaron en las secuencias **21..40** con códigos `QA-UI-40-40-21`..`-40`.
      En navegador: ADMIN ve el control y BODEGUERO no, el botón se habilita solo con motivo, cero
      desborde a 1600/1280/820/390 px y consola limpia. Toda la data de prueba borrada.
    - *Nota de método*: una aserción de la prueba en navegador ("en Montaje no se ofrece ninguna")
      era un defecto de mi selector —esa pestaña pide elegir impresora antes de listar—, no del
      código. Se verificó aparte contra la API, que devuelve los 20 correctos.

  - **Vuelve el envío por línea, y la selección pasa a ser por línea (2026-10-08)**. El usuario
    notó que el botón "Enviar" de cada tarjeta había desaparecido y preguntó si fue adrede.
    - **Sí fue adrede, pero la decisión fue MÍA y no se la consulté.** Al construir la vista
      tabular de F5-1B lo apagué (`puedeCapturar={false}` en `detalle-orden.tsx`) razonando que
      "dos caminos de envío en la misma pantalla producen el «creí que ya lo había mandado»". El
      usuario había pedido la vista tabular con selección por orden; apagar el envío por línea fue
      una interpretación mía. Su caso real lo desmiente: *"a veces un solo ítem es muy grande que
      se manda solo"*.
    - **La pregunta que hizo al devolverlo, respondida con una prueba y no con código leído**: si
      mando un ítem solo y después selecciono la orden entera, ¿qué pasa? **Nada malo**, y está
      protegido en tres capas independientes, verificadas sobre `26OP012954`:
      1. `pendientes()` filtra por `consumosPapel: { none: { origen: 'PRODUCCION', anuladoEn:
         null } }`, así que la línea enviada **sale de la cola** y la orden pasa a mostrar las que
         quedan.
      2. `capturarUna()` saltea las tallas ya registradas y las reporta en `yaEstaban`.
      3. `ux_consumo_papel_produccion_natural` — UNIQUE `(id_linea_produccion, id_talla)` para
         consumo vigente — lo prohíbe en la base. El papel en blanco tiene el suyo, por orden.
      Medido: enviar 1 de 2 dejó la OP con 1 pendiente; reenviar las 2 dio `enviadas=1
      yaEstaban=1`, y en la base quedaron 2 filas para 2 combinaciones línea+talla distintas.
    - ⚠️ **Al devolver el botón introduje un defecto y el usuario lo encontró en minutos**: la
      casilla de cada tarjeta volvió a renderizarse (`TarjetaLinea` la muestra cuando
      `puedeCapturar && linea.enviable`) pero con `onSeleccionar={() => {}}` — **marcable y
      muerta**. Su reporte fue exacto: *"esa OP tiene 8 ítems, y puedo mandar los 8 o uno por
      uno... si quiero mandar 6, debo hacer 6 clics"*.
    - **La causa de fondo era el modelo de selección**: la tabla guardaba `Set<string>` de códigos
      de OP, así que la casilla de la línea no tenía dónde escribir. Ahora es **`Set<number>` de
      ids de línea**, que es lo que de todos modos se manda al servidor. La casilla de la ORDEN
      pasó a ser un atajo tri-estado: marca o desmarca todas sus líneas y queda en
      `indeterminate` si van algunas.
    - **Las líneas bloqueadas (sin estándar) no se pueden marcar** desde la casilla de la orden ni
      desde la del grupo: marcarlas solo generaría fallas en el resumen.
    - ⚠️ **El contraste contra el rollo exigió un cambio de backend, no bastaba el frontend.**
      `pendientes()` devolvía el estimado **por orden**, así que con selección parcial habría que
      prorratear — y las líneas no pesan parejo: en una OP real conviven una de 4.13 yd y otra de
      38.39. Se agregó `lineasDetalle: {idLineaProduccion, estimadoYd, bloqueada}[]` y
      `enBlancoPendienteYd` aparte, porque el papel en blanco es de la orden y se suma **una vez**
      si va cualquiera de sus líneas, no una vez por línea.
    - **Verificado**: invariante sobre las 66 órdenes reales — la suma de `lineasDetalle` más
      `enBlancoPendienteYd` da **exactamente** el `estimadoYd` de la orden en las 66, cero
      desvíos, y `lineasDetalle` cubre los mismos ids que `idsLineaProduccion`. En navegador,
      sobre `26OP012587` (8 líneas): marcar 2 sueltas deja el contador en 2 y la casilla de la OP
      en `indeterminate`; un clic en la casilla de la OP lleva a 8 y `checked`; otro clic vuelve a
      0 y `unchecked`. Cero desborde a 1600/1280/820/390 px y consola limpia.
    - **Hallazgo incidental**: la primera prueba de envío falló con *"Administrador viene usando la
      MS 1 (último envío 5:19 p. m.)"* — el tope de impresora ajena de F5-1C funcionando sobre un
      usuario de prueba distinto del que venía trabajando. Hubo que confirmar la impresora para
      seguir, que es el comportamiento diseñado.

  - **Los 39 errores de un import real, y por qué el marcador de desarrollo valió la pena
    (2026-10-08)**. El usuario cargó una plantilla de 239 filas y 39 quedaron en error. Resultaron
    ser **tres problemas distintos**, no uno:
    | Causa | Filas |
    |---|---|
    | Desarrollo no coincide (`BSNS-AC-8800A` / `8800Y`) | 30 |
    | Producto no existe en recetas | 9 |
    - **El de desarrollo estaba previsto desde el 2026-09-30**: esos dos productos se crearon con un
      marcador trazable (`BSNS-AC-8800A-DES`) porque nadie sabía el número real, y la nota de
      entonces decía que bastaría un UPDATE gracias al `ON UPDATE CASCADE` de
      `productos.desarrollo → desarrollos.codigo`. **Funcionó exactamente así**: dos UPDATE y el
      producto siguió solo. El error no era un bug — era el aviso de que el dato que faltaba
      apareció.
    - Los números reales son `2500003078` (adulto) y `250003078Y` (youth). **Verifiqué que el
      segundo no fuera un typo antes de aplicarlo**: los 1,287 códigos de desarrollo tienen
      exactamente 10 caracteres —891 solo dígitos y 396 con una letra al final (`140001275A`)— así
      que el youth lleva un cero menos de relleno porque la `Y` ocupa un lugar. Mi sospecha inicial
      de dígito faltante era infundada.
    - ⚠️ **Hallazgo que evitó una segunda vuelta: 17 de las 30 filas del desarrollo traían 0
      piezas.** La validación del desarrollo corre **antes** que la de cantidades, así que estaba
      tapando el otro error; al renombrar, esas 17 pasaron a fallar con "Sin cantidad en ninguna
      talla reconocida" (`26OP030945` ×9, `26OP030967` ×7, `26OP030961` ×1). Se descartó que fuera
      un problema de tallas: las 5 que usan los arm sleeves (`2XS-XS`, `S-M`, `L-XL`, `YS-YM`,
      `YL-YXL`) están en la plantilla desde el 2026-09-22. **Decisión del usuario: las corrige a
      mano tras verificar las órdenes de compra.**
    - **Dos productos nuevos creados** en local y producción, con los datos que aportó el usuario:
      `BSNS-SC-0001M` → `220002790A` y `BSNS-SC-0001Y` → `220002790Y`, los dos con patrón
      `DPM-220001-BS`, talla base L, BSN SPORTS, sin receta y Q0.00 — igual que su hermano
      `BSNS-SC-0001W`, que ya existía con el desarrollo `220002788A` que la misma captura confirma.
      **Deporte queda vacío** como los 9 de la familia `BSNS-SC-*`; llenarlo es un UPDATE cuando se
      decida completar ese campo.
    - **Decisión del usuario: `BSNS-SC-0002M` NO se da de alta** — lo considera un error del
      planificador. Sus 2 filas quedan en error a propósito.
    - ⚠️ **Tropiezo propio**: el primer INSERT en producción incluía `creado_por` en
      `recetas.productos`, columna que **no existe** en esa tabla (sí en `desarrollos`). En local no
      se detectó porque ahí los productos se crearon por la API, no por SQL. El `ON_ERROR_STOP`
      dentro de la transacción abortó todo y producción quedó intacta (verificado: seguía en 1,287
      productos). *Lección*: tenía la lista de columnas de `information_schema` a la vista en la
      misma sesión y no la miré antes de escribir el INSERT.
    - Todo el SQL de producción resuelve cliente y talla **por código y nombre, nunca por id** —
      misma regla que el despliegue del 2026-09-30, donde `2XS-XS` era 440 en local y 298 en
      producción.
    - **Verificado**: respaldos previos de `recetas` en el servidor
      (`recetas-antes-renombre-desarrollo-20261008-130617.sql` y
      `recetas-antes-sc0001-20261008-151843.sql`); tras aplicar, los dos ambientes dan
      `productos = v_producto_costo = 1289` y cero marcadores `-DES`. Contra el import real: los
      arm sleeves con cantidad dan OK y sin cantidad dan el error que estaba tapado; los dos
      productos nuevos cargan con y sin desarrollo en la celda; `BSNS-SC-0002M` sigue rechazado,
      como se decidió.

  - **El Item de la línea lo genera el servidor, y arranca en 1 (2026-10-08)**. El usuario cargó
    una plantilla con la columna "Línea de producto" vacía y le dio error. **La columna C no era el
    problema** —es opcional de verdad— sino la **G, "Código de línea"**, que es otra cosa:
    obligatoria y única. Las dos se leen como "línea", así que confundirlas era lo esperable.
    - **Medido antes de decidir nada**, contra las 253 líneas reales: el Item **siempre** deriva de
      la orden de compra (62 iguales a la OC, 191 con sufijo `-N`, **0 excepciones**), así que la
      regla de formación que describió el usuario es exacta. **Pero el correlativo tenía huecos en
      6 de 67 órdenes de compra (9%)**: `0,2,3,4,5` · `2,3` · `2,4` · `2,3,4,5,6,7` · `2,3,4` ·
      `1,2,3,4,5,6,7`.
    - Mi primera recomendación fue **no** generarlo, leyendo esos huecos como el número de línea de
      la orden de compra del cliente. **El usuario corrigió esa lectura**: son error humano de
      captura. Tiene respaldo — ya estaba confirmado que **1 orden de compra = 1 orden de
      producción** (verificado otra vez: 0 OC repartidas en varias OP), así que si todas las líneas
      de la OC caen en la misma OP, un hueco no debería existir.
    - **La columna salió de la plantilla** (34 → 33 columnas). El Item lo arma el servidor como
      `<orden de compra>-<n>`, con **n de 1 a N** en el orden de las filas. **Nunca 0**: el formato
      viejo usaba la OC pelada como correlativo 0 y seguía en `-2`.
    - **Las 253 líneas ya cargadas NO se renumeraron** (decisión del usuario: ese formato es el que
      ya viajó a los Google Sheets que leen los Dashboards, y allá no se puede corregir). O sea que
      **las dos convenciones conviven**, y `correlativoDeItem()` entiende las dos a propósito.
    - ⚠️ **Por eso la numeración continúa desde el mayor correlativo existente, no desde 1.** Hoy se
      pueden agregar líneas a una OP ya cargada; reiniciar en 1 chocaría contra el
      `UNIQUE (id_empresa, codigo_line)`. Verificado sobre la OP real con hueco: `7011685109-UA`
      tiene `UA · -2 · -3 · -4 · -5` y la línea nueva sale **`-6`**.
    - **La Orden de compra pasa a ser obligatoria** — el Item se deriva de ella. No rompe nada: 0 de
      68 OP la tenían vacía.
    - **Guarda nueva**: si dos OP del mismo archivo comparten orden de compra, la segunda queda con
      error. Hoy no pasa (0 casos), pero al dejar de teclearse el Item nada más lo impediría.
    - **Las filas con error no consumen correlativo.** Si lo consumieran dejarían exactamente los
      huecos que este cambio vino a eliminar. Por eso `FilaPreviewLinea.codigoLine` pasó a
      `string | null`, y el preview muestra el Item que va a quedar.
    - El `aplicar` lo **regenera dentro de la transacción** en vez de confiar en lo que vuelve del
      navegador (convención #1), leyendo los existentes ahí mismo para que dos imports simultáneos
      no calculen el mismo correlativo.
    - ⚠️ **Consecuencia a tener presente: el orden de las filas del Excel pasó a ser un dato.** Antes
      el Item venía escrito y reordenar no cambiaba nada; ahora el orden *es* el Item.
    - **Un archivo viejo que todavía traiga la columna carga igual y su valor se ignora en
      silencio** — el usuario eligió eso sobre un aviso.
    - **"Item" es ahora el nombre del concepto en las pantallas** (ficha de OP, tabla de órdenes,
      reporte en pantalla y PDF). **La columna LINE de los Google Sheets NO se tocó**: ese
      encabezado lo fija el libro legacy que leen los Dashboards.
    - **Verificado con curl y en navegador**: plantilla de 33 columnas sin "Código de línea"; 3
      líneas de una OP → `-1 -2 -3`, aplicadas y confirmadas en la base; 2 líneas más a la misma OP
      → continúa en `-4 -5`; orden de compra vacía → error; dos OP con la misma OC → la segunda con
      error; **fila inválida en el medio → las válidas quedan `-1` y `-2`, sin hueco**; archivo
      viejo con Items escritos a mano → se ignoran y se generan; y sobre la OP real de formato
      viejo, `-6`. En navegador el encabezado dice "Item", no queda ningún "Línea" suelto, y cero
      desborde a 1600/820/390 px con consola limpia. Datos y usuarios de prueba borrados — la base
      volvió a 68 OP / 253 líneas / 7,969 piezas.

  - **Hoja "Consolidado" en el Excel del reporte (2026-10-06)**. Pedido del usuario: las dos hojas
    de detalle tienen columnas distintas (una habla de LINE/Producto/Talla y la otra de No.
    repo/Departamento/Defecto), así que juntarlas exigía copiar y pegar cada vez.
    - Cuarta hoja, **segunda en el orden** (después de Resumen), con **una fila por registro** y 18
      columnas: cada concepto en la suya y vacía donde no aplica, en vez de mezclar "LINE / No.
      repo" en una sola — una columna con dos significados no se puede agrupar ni filtrar.
    - La columna **Tipo** (`Impresión` / `En blanco` / `Reposición`) es lo que la vuelve útil: con
      ella sale cualquier corte en una tabla dinámica. El tipo de las filas de papel en blanco se
      deriva de `ETIQUETA_EN_BLANCO`, que ya viaja dentro del detalle de impresión desde F5-1B.
    - ⚠️ **Sin fila TOTAL a propósito.** Una fila de totales dentro del rango se cuela en cualquier
      tabla dinámica o filtro; el total ya vive en "Resumen", que es la hoja de lectura. Lleva en
      cambio **fila congelada y autofiltro** ya aplicados.
    - Las filas van ordenadas por fecha, mezclando tipos: leerla como línea de tiempo es lo que
      permite agrupar después. La tela va en su columna y **no suma al papel**, misma regla que el
      resto del reporte.
    - **Verificado generando el Excel real y leyéndolo de vuelta**: 23 filas = 17 de impresión + 6
      de reposiciones, repartidas en 16 Impresión / 1 En blanco / 6 Reposición, y la suma del
      consolidado da **87.7897 yd de papel y 7.4500 de tela**, exactamente los totales del reporte.
      Las otras tres hojas quedaron intactas.

  - **Reporte consolidado de consumo por OP, exportable a Excel y PDF (2026-09-30)**. Pedido junto
    con el descuento de los tres conceptos: *"Luego habrá que consolidar cuál fue el consumo de todo
    lo relacionado con una OP"*. Módulo nuevo `apps/api/src/modules/costeo-reportes/` +
    `apps/web/src/features/costeo-reportes/`, ruta `/costeo/reportes`, ítem de sidebar gateado con
    `costeo.dashboard.ver` (existía desde F1 sin gatear nada y su audiencia —Admin, Analista,
    Gerencia, Supervisor— es exactamente la del reporte; **no hizo falta permiso nuevo**).
    - **Alcance elegido por el usuario**, no inferido: varias OP con filtros (no una sola OP),
      resumen arriba y detalle abajo, y **yardas ahora, dinero cuando exista F5**.
    - Hasta ahora nadie sumaba por orden: Gestión de Rollos mira el rollo y Impresión de OPs mira la
      línea. Filtros de rango de fechas, cliente e impresora, aplicados **al presionar "Ver"** y no
      en cada tecla — con campos de fecha, recargar por tecla dispara consultas contra rangos a
      medio escribir.
    - **La tela va en columna propia y NO suma al total de papel**: es otro material y no sale del
      rollo. Sumarla daría un número sin significado físico.
    - **Las reposiciones se consultan aparte del consumo, no en la misma query**: una reposición de
      solo tela **no crea ninguna fila de `consumo_papel`**, así que leyendo solo esa tabla
      desaparecería del reporte.
    - **Las opciones de los selectores las devuelve el propio reporte**, no los catálogos de otros
      módulos. Verificado que hacía falta: de los 5 roles con `costeo.dashboard.ver`,
      ANALISTA_COSTOS no tiene `costeo.rollo.ver` y GERENCIA_COSTEO no tiene `costeo.orden.importar`,
      así que armar los selectores con `/costeo/rollos/impresoras` y `/costeo/ordenes/clientes` les
      habría dado **403 y un filtro vacío a dos de los cinco**. Salen del rango de fechas y **antes**
      de aplicar cliente/impresora, para que elegir uno no borre los demás de la lista (verificado en
      navegador: con UNDER ARMOUR puesto, el selector sigue ofreciendo BSN SPORTS).
    - Los filtros se interpretan en un helper del **controlador**, compartido por las dos rutas
      (datos y Excel): si una leyera las fechas distinto que la otra, el Excel no coincidiría con lo
      que se ve en pantalla. El PDF sale del diálogo del navegador vía **iframe oculto**
      (convención #9), sin librería de PDF en el servidor.
    - ⚠️ **Bug propio grave encontrado en la verificación en navegador, no con curl**: el estado
      vacío mostraba *"entre 31/12/2025 y 30/1/2026"* para un rango pedido del 1 al 31 de enero. El
      corrimiento de display delató un problema **de datos**: `new Date('2026-09-30')` es medianoche
      **UTC**, o sea las 18:00 del 29 en Guatemala, y el rango era `{gte: desde, lte: hasta}`. O sea
      que el rango arrancaba 6 horas antes de tiempo y —mucho peor— **se comía casi todo el último
      día**, así que un cierre de mes dejaba fuera lo impreso la tarde del último día sin ningún
      síntoma.
      - **Medido sobre las filas reales, no razonado**: pedir el día 29/09 solo devolvía **0 de 9**
        filas (las 9 están a las 23:58 UTC = 17:58 de Guatemala), y pedir del 01 al 29/09 devolvía
        **7 de 16**. Es el modo de falla peor posible para un reporte: número plausible, más chico
        de lo que corresponde, sin error.
      - Corregido anclando los días a **UTC-6** (Guatemala es fijo y **sin horario de verano**, así
        que el desfase es constante y un día calendario se puede anclar exacto) y haciendo el límite
        superior el inicio del día **siguiente**, con comparación **exclusiva** (`lt`, no `lte`) —
        así abarca el día pedido entero sin depender de la precisión del timestamp. Queda anotado en
        el código que si alguna vez volviera el DST hay que rehacerlo con una librería de zonas.
      - Los filtros se devuelven ahora como **texto `yyyy-mm-dd`** y no como `Date`. Un `Date`
        obliga al frontend a re-derivar el día calendario, que es justo de donde salía el
        corrimiento; el nombre del archivo Excel usa los mismos textos, porque `hastaExclusivo`
        pondría una fecha que el usuario nunca eligió. En pantalla y en el PDF conviven **dos
        formateadores a propósito**: `fecha()` para instantes reales (cuándo se imprimió, en hora de
        Guatemala) y `dia()` para los días calendario elegidos en los filtros, que se reordenan tal
        cual sin pasar por `Date`.
    - **El código del ítem de sidebar es `RS` y no el `RC` obvio**: con el panel colapsado esas dos
      letras son lo único que se ve, y `RC` ya es Recetas (`app/modulos.ts`) — dos ítems del mismo
      sidebar habrían quedado indistinguibles. `RP`, el otro candidato, es el tile "Reportes" del
      roadmap. Verificado con el panel colapsado: `IN RC CR OP RE IO CE RS`, sin duplicados.
    - **Verificado con curl y con clic real** (usuario desechable con ADMIN, borrado al terminar):
      el resumen de 3 OP cierra contra el total —67.3550 impresión + 5.4847 enguiamiento + 0 en
      blanco + 10.9500 reposiciones = **83.7897 yd**, más 7.4500 de tela aparte—, y ese total es
      **exactamente la suma de lo descontado de todos los rollos** (64.2096 + 9.0000 + 0.9108 +
      9.6693), que es el invariante que une este reporte con Gestión de Rollos. Filtro por cliente:
      BSN SPORTS da 73.2096 = 83.7897 − 10.5801 de UNDER ARMOUR. Excel con 3 hojas y fila TOTAL en
      negrita, cuyo contenido se leyó de vuelta y coincide celda por celda con la pantalla; PDF con
      sus 3 tablas y el subtítulo con los días correctos. Rango invertido y fechas mal formadas dan
      400 y la pantalla los muestra sin romperse; sin datos, los botones de exportar quedan
      deshabilitados. Cero desborde horizontal y consola limpia a 1600, 1280, 820 y 390 px.
    - **Los dos 401 que aparecen en consola al arrancar son `POST /auth/refresh` previos al login**
      —el refresh silencioso al montar la app, sin cookie todavía—, no de este módulo: después de
      entrar, el reporte no genera ninguno.

  - **Logo por empresa, y el espejo a Sheets cortado para Digitalpro (2026-09-30)**. Dos pedidos del
    usuario en el mismo mensaje, unidos por el mismo principio: con dos empresas conviviendo, lo de
    una no puede aparecer —ni escribirse— como si fuera de la otra. Migración
    `20260930120000_empresa_logo_y_espejo_sheets` (+ `rollback.sql`), dos columnas en
    `core.empresas`.
    - **`logo` se guarda como data URI, no como ruta.** No es capricho: los documentos se imprimen
      en un iframe oculto con su propio HTML, donde una ruta relativa depende del base de Vite y del
      prefijo de Nginx. Un data URI no depende de nada.
      - ⚠️ **Bug preexistente que esto destapó**: los tres documentos traían
        `<img src="/logo.png">`, que da **404** —el frontend se sirve bajo `/erp`—, y el
        `onerror="this.style.display='none'"` que lo acompañaba lo ocultaba en silencio. Medido:
        `/logo.png` → 404, `/erp/logo.png` → 200. O sea que **el logo no se vio nunca** en ninguna
        cotización, resumen ni requisición, aunque una nota anterior lo daba por corregido al copiar
        el archivo a `public/`. `apps/web/public/logo.png` quedó sin uso.
      - Viaja en la sesión (`EmpresaDisponible.logo`), ~19 KB por empresa. Se eligió eso sobre un
        endpoint aparte porque un `<img>` dentro del iframe de impresión no puede mandar el token.
      - `app/marca-empresa.ts` centraliza el hook y el bloque HTML del encabezado, así que los
        cuatro consumidores no repiten el `<img>`. La caja tiene tope de **alto y de ancho** con
        `object-fit: contain`: los dos logos tienen proporciones muy distintas (digiTEXSA ~5.8:1,
        digitalPRO ~2:1) y fijar solo una dimensión desborda uno o agranda el otro.
      - **Sin logo cargado cae al nombre en texto**, nunca al logo de la otra empresa — verificado
        en navegador con Digitalpro, que todavía no tiene archivo.
      - `apps/api/scripts/cargar-logo-empresa.mjs <CODIGO> <archivo>` carga uno nuevo. Cargar el de
        Digitalpro es `... CASTA logo.png`, **sin desplegar** — mismo criterio que `color_marca`.
        Tiene tope de 200 KB porque el archivo viaja en cada login y cada refresh.
      - **Los documentos impresos llevan la RAZÓN SOCIAL, no el nombre comercial.** La Requisición
        de Bodega decía `DIGITAL TEXTIL, S. A.` fijo en el código; hacerlo dinámico con
        `nombreComercial` lo habría degradado a `DIGITEXSA` mientras se lo arreglaba para
        Digitalpro. Por eso `EmpresaDisponible` ganó `razonSocial`.
    - **`espeja_sheets`, con DEFAULT `false`.** El usuario pidió que lo enviado desde Impresión de
      OPs en Digitalpro se guarde solo en PostgreSQL. Hasta ahora el espejo corría para cualquier
      empresa, así que el consumo de Digitalpro habría caído en los libros de Digitexsa y los
      Dashboards lo habrían contado como propio.
      - El default es `false` **a propósito**: el modo de falla de equivocarse acá no es perder una
        fila, es contaminar libros de producción con datos de otra empresa, y limpiarlos es a mano.
      - **Se aplicó también a Reposiciones**, que el usuario no nombró: escribe a los MISMOS libros,
        así que dejarlo abierto habría filtrado por la otra puerta lo que se cerraba por la primera.
    - ⚠️ **Cómo se verificó el corte sin tocar los libros reales**: el `.env` local apunta a los
      libros de producción, así que una captura de prueba con Digitexsa habría escrito ahí de
      verdad. Se levantó una **instancia aislada de la API en el puerto 4055** con
      `GOOGLE_SHEETS_ID_*` apuntando a un id inexistente, y se capturó en las dos empresas sobre
      datos desechables. Resultado medido en el log: **Digitalpro cero intentos de escritura**;
      **Digitexsa exactamente uno**, fallando contra el id falso
      (`Requested entity was not found`) — o sea que el espejo sigue vivo donde corresponde. Las dos
      capturas devolvieron `enviadas: 1`, confirmando de paso que el espejo nunca bloquea el
      guardado. Datos de prueba y usuarios desechables borrados; la base volvió a 68 OP / 253 líneas
      / 7,969 piezas.
    - **Verificado en navegador**: logo en el sidebar (150x26 px), en el PDF del reporte (190x33) y
      en la Requisición de Bodega (174x30), con `DIGITAL TEXTIL, S.A.` como encabezado; al cambiar a
      Digitalpro el sidebar cae al texto sin heredar el logo ajeno. Consola limpia.
      - *Nota de método*: `page.goto()` a una ruta interna **vuelve a pedir la selección de empresa**
        cuando el usuario tiene más de una — el access token vive solo en memoria y la recarga lo
        pierde. No es un bug: hay que navegar con clics. Y el iframe de impresión **se autodestruye
        al segundo**, así que hay que inspeccionarlo antes de ese plazo.
    - **Los dos logos ya están cargados** (`DIGITEXSA` 18 KB, `CASTA` 59 KB). El de digitalPRO lo
      cargó el usuario desde `C:\Users\PETER\Pictures\Logos\LOGO DIGITAL PRO.png`.
      - ⚠️ **Bug del script, encontrado por el usuario al correrlo**: fallaba con
        `SASL: client password must be a string`. La causa era que el script **no cargaba el
        `.env`** — yo lo había probado con `node --env-file=.env` desde `apps/api`, y él lo corrió
        desde la raíz, donde `DATABASE_URL` no está en el entorno; sin ella `PrismaPg` conecta sin
        contraseña y el error no menciona el `.env` por ningún lado. Corregido con
        `process.loadEnvFile()` resolviendo `apps/api/.env` **relativo al propio script**, así que
        ahora corre desde cualquier directorio.
    - **Tamaño de la caja del logo, medido con los dos reales** (digiTEXSA 983x169 ≈ 5.8:1;
      digitalPRO 1260x587 ≈ 2.15:1). La primera caja (38px de alto) dejaba a digitalPRO en
      **82x38 px con su bajada "your source for sublimation" ilegible**, al lado de un digiTEXSA de
      190x33. El tope de alto se subió para que el logo cuadrado alcance un tamaño comparable —
      para el apaisado sigue mandando el ancho, así que no cambia. Valores finales, verificados en
      navegador: sidebar `max-h 38 / max-w 150` (150x26 y 82x38), reporte `48 / 200` (200x34 y
      103x48), requisición `44 / 170` (170x29 y 94x44).
      - *Lección*: con logos de proporciones muy distintas, una caja que solo limita una dimensión
        hace que uno se vea bien y el otro diminuto. Hay que mirarlos juntos antes de fijar valores.
    - **El 404 de `GET /costeo/reposiciones/siguiente-numero` que aparece en consola al cambiar de
      empresa no es un bug**: es la respuesta correcta de "esa OP no es de esta empresa" (con el
      mensaje que nombra la otra). Verificado con curl: 200 en Digitexsa, 404 en Digitalpro.

  - **F4 — Fase D (espejo a Google Sheets) completada, 2026-09-21.** Cierra F4. Cada envío de
    consumo escribe además en la hoja **"Datos"** del libro `ConsumosFinal DIGITEXSAMig`, que es lo
    que alimenta los Dashboards de Data Studio. *Aclaración que hizo falta*: el espejo no tiene nada
    que ver con `01_erp` — los Sheets alimentan Data Studio, no la app legacy, así que apagar
    `01_erp` no lo vuelve innecesario.
    - **El mapeo se verificó contra la hoja real, no solo contra el `Código.gs`.** Las 15 columnas
      coinciden exactamente con `copiarDatos()`: `FECHA · LINE · OP · REPO · CLIENTE · IMPRESORA ·
      ITEM · TIPO DE PAPEL · TALLA · CANT · ENGUIAMIENTO · EN BLANCO · CONSUMO YDS · OBSERVACION ·
      NRollo`. **Una fila por TALLA**, no por línea.
    - **Una diferencia encontrada al leer la hoja real**: la columna N se llama `OBSERVACION`, pero
      el legacy siempre mandaba `""` ahí. El ERP sí tiene ese dato (la observación de la captura),
      así que ahora se manda. La columna L sigue yendo **vacía** —no `0`— cuando la línea no lleva
      papel en blanco, igual que el legacy, para no cambiarle el tipo de dato a una columna que los
      Dashboards ya leen.
    - **`agregarFilas()` nuevo en `GoogleSheetsService`**, una sola llamada para todo el lote.
      Importa de verdad: un envío de 50 líneas de 6 tallas son 300 filas, y de a una serían 300
      llamadas contra la cuota de Google. `agregarFila()` quedó como atajo, así que Reposiciones no
      cambió. Verificado en el log: un envío de 4 líneas produjo **una** llamada de 13 filas.
    - **Solo se espejan las tallas que de verdad se crearon.** Las ya enviadas se saltean antes de
      insertar, y mandarlas igual duplicaría filas en la hoja (el legacy también descarta duplicados).
      Verificado: reenviar una línea ya enviada devuelve `yaEstaban` y **no agrega ninguna fila**.
    - **Nunca bloquea el guardado**, misma regla que Reposiciones: se dispara con `void`, después de
      que la transacción de Postgres cerró, y `GoogleSheetsService` no lanza. **Probado de verdad**,
      no solo por diseño: apuntando a una pestaña inexistente, el envío devolvió 201 con sus 5
      tallas guardadas en Postgres y el error quedó solo en el log
      (`Unable to parse range: ...`).
    - **Las anulaciones no se reflejan**, igual que en Reposiciones: el legacy solo hace `append` y
      nunca borra ni marca filas.
    - **Diferencias deliberadas contra el legacy**: el NRollo va resuelto de verdad
      (`fn_rollo_en` → formato de `v_rollo_codigo`, ej. `0777-10-8`) en vez de la heurística que se
      queda en `"Buscando..."`; y **no se borra nada del origen** — el legacy borraba las filas ya
      procesadas de `DatosOrigen`, acá el origen es la base y la línea solo se marca con
      `procesada_en` (corrección #3 de §6.2).
    - **Cómo se verificó sin ensuciar el libro real**: el service account **no puede crear libros
      nuevos** (403), así que se creó una **pestaña temporal** `QA_FaseD_borrar` en el mismo libro,
      se apuntó el espejo ahí, se corrieron los envíos reales por la API, se leyeron las filas de
      vuelta columna por columna y se borró la pestaña al terminar. La hoja `Datos` nunca se tocó.
      Los consumos de prueba se borraron de Postgres y la base volvió a 252 líneas sin enviar.
    - ⚠️ **La Forma 2 legacy SIGUE EN USO.** Al leer la hoja real aparecieron filas escritas el
      **19/09/2026** (dos días antes de construir esto), con OP `26OP027980` y superiores — o sea
      producción corriente, mientras el ERP tiene cargadas las 68 OP de demo (`26OP0103xx`). Eso
      significa que **a partir de ahora hay dos escritores sobre la misma hoja**: si una OP se
      procesa en los dos lados, los Dashboards la cuentan dos veces. No es un problema del código —
      es una decisión operativa que hay que tomar antes de usar esto en producción: Diseño tiene que
      dejar de usar la Forma 2 para las OP que se manejen en el ERP. Pendiente de confirmar con el
      usuario.

  - **Una factura puede traer varios artículos: la factura de papel pasa a ser POR TIPO DE PAPEL
    (2026-10-11)**. Luis cargó una factura con una cantidad de rollos de un papel y, al querer
    cargar **la misma factura con otro papel**, el sistema no lo dejó — el `UNIQUE` estaba sobre
    `numero_factura` sola. El apaño con el que siguieron trabajando fue agregarle `-2` al número.
    - ⚠️ **El apaño no era cosmético: rompía la correspondencia con la etiqueta física.** El código
      del rollo es `<numero_factura>-<total_rollos>-<secuencia>` (vista `costeo.v_rollo_codigo`, y
      es lo que viaja a los Google Sheets como NRollo), así que esos rollos quedaron como
      `140525599-2-20-1` cuando la etiqueta dice factura `140525599`, rollo 1 de 20.
    - **Lo que cambió es el modelo, no una restricción**: una fila de `costeo.factura_papel` ya no
      es la factura entera sino el **ARTÍCULO** — lleva su `id_tipo_papel`, su propio `total_rollos`
      y sus secuencias **desde 1**. El usuario lo confirmó así: *"cada artículo inicia en 1"*, y los
      rollos ya están etiquetados.
    - Migración `20261011120000_factura_por_tipo_papel` (+ `rollback.sql`): columna
      `id_tipo_papel` en `factura_papel` (backfill desde sus rollos, con dos **guards que abortan**
      si alguna factura tuviera más de un tipo o ninguno), `UNIQUE (numero_factura)` →
      `UNIQUE (numero_factura, id_tipo_papel)` —más permisivo, no puede invalidar nada ya
      cargado— y el deshago del apaño: `140525599-2` y `427445698-2` recuperan su número real.
      **No hizo falta renumerar ningún rollo**: sus secuencias ya eran 1..20, así que el código
      pasó a coincidir con la etiqueta solo.
    - **El invariante "el papel del rollo es el de su artículo" lo garantiza la base**, con una
      **FK compuesta** `(id_factura_papel, id_tipo_papel)` → `factura_papel` — mismo recurso que
      `(id_orden_produccion, id_empresa)` en la separación por empresa, y como ahí, el UNIQUE
      redundante del destino existe solo porque Postgres lo exige para apuntarle una FK.
      - **El `ON UPDATE CASCADE` es deliberado y corrigió mi propia expectativa**: probando las
        restricciones esperaba que cambiarle el tipo a la factura sin tocar sus rollos fuera
        rechazado, y fue **aceptado** — el cascade re-tipó los 10 rollos en el mismo UPDATE. Está
        bien que así sea: es justo lo que necesita corregir un ingreso mal capturado. Verificado
        que quedan consistentes y que chocar con otro artículo de la misma factura sí se rechaza.
    - **Defecto latente que esto destapó, en el import** (código ya committeado desde el
      2026-09-02): agrupaba **solo por número de factura**, así que una plantilla con 48 rollos de
      un papel y 20 de otro creaba UNA factura con `total_rollos = 68` y secuencias corridas 1..68
      — los 20 del segundo artículo quedaban como `-68-49`..`-68-68`, sin ninguna relación con su
      etiqueta. Nunca se había notado porque hasta ahora el UNIQUE impedía llegar a ese caso por
      la pantalla. Ahora agrupa por `(número, tipo)`.
    - **Qué cambió en cada punto de entrada**:
      - `POST /ingreso` acepta el número repetido si el tipo difiere y rechaza con 409 el mismo
        par, con un mensaje que **dice qué hacer** ("cargalo eligiendo su propio tipo de papel").
        La pantalla de Ingreso lo explica antes de que pase.
      - `GET /costeo/rollos/facturas/:numero` devuelve **todos** los artículos (`{facturas: [...]}`),
        no el primero: devolver uno solo haría editar un artículo creyendo editar el otro. "Corregir
        ingreso" muestra un selector cuando hay más de uno y **no abre ningún formulario** hasta
        elegir.
      - El tipo de papel de "Corregir ingreso" subió de **cada rollo** a la factura: con el modelo
        nuevo todos los rollos del artículo son del mismo papel, así que N selectores idénticos
        solo invitaban a dejarlos inconsistentes. Las yardas y el costo siguen siendo por rollo.
      - El preview del import distingue "ya está cargada **con ese papel**" de "ya está cargada", y
        marca como error el mismo `(factura, tipo)` repetido dentro del archivo **aunque las
        cantidades difieran** (son el mismo artículo cargado dos veces). La fecha sigue validándose
        por **número**, no por artículo: la factura tiene una sola fecha.
    - **La bitácora habría quedado ambigua y se corrigió de paso**: tres artículos de la misma
      factura se narraban los tres como "factura de papel QA-F-901". Ahora la etiqueta lleva el
      papel (`QA-F-901 · DIGITAL PROTECT 100`), y la auditoría guarda el **nombre** del tipo y no su
      id — además de ser legible, un nombre es la foto del momento y sobrevive a que lo renombren.
    - ⚠️ **Queda una ambigüedad posible, por fidelidad a la realidad y no por descuido**: dos
      artículos de la misma factura con **la misma cantidad** de rollos dan códigos idénticos
      (`X-20-1` dos veces). Hoy no pasa (48/20 y 54/20), y si pasara, las etiquetas físicas
      también serían ambiguas — inventarle un desambiguador al ERP lo separaría de lo que dice la
      etiqueta, que es lo que este cambio vino a arreglar. El usuario descartó el otro caso:
      *"hasta el momento ha sido siempre un tipo de papel distinto"*.
    - **Verificado** con usuario desechable ADMIN (creado y borrado en la misma sesión): mismo
      número + mismo tipo → 409; mismo número + otro tipo → 201 con secuencias desde 1; búsqueda
      devolviendo los 3 artículos de un número; edición cambiando el tipo del artículo (los 2
      rollos re-tipados) y chocando con un hermano (409); tipo inexistente 400; número inexistente
      404. Import real contra la plantilla descargada: las 7 reglas del preview una por una
      —incluidas **dos filas de la misma factura con papeles distintos, ambas OK**—, y los rechazos
      server-side del `aplicar` (par repetido 400, par ya cargado 409, dos fechas 400, sin escribir
      nada). En la base, los 7 artículos de prueba numerados 1..n cada uno y **cero rollos con un
      tipo distinto al de su artículo**. En navegador a 1500/820/390 px: el selector con los 3
      artículos, un solo selector de papel para 2 bloques de rollo, cero desborde y consola limpia
      (los dos 401 son el `auth/refresh` previo al login, ya documentado). Datos y usuario de
      prueba borrados — la base volvió a sus 4 facturas y 73 rollos.
    - *Pendiente del usuario*: quedan en local 2 usuarios de prueba de una sesión del 2026-08-31
      (`qa_admin`, `qa_cotiz`, sin registros de auditoría). No se tocaron porque no son de esta
      sesión.

### Despliegue del 2026-10-11 (`b327756`) — FALLÓ en la migración, corregido

El deploy de "una factura puede traer varios artículos" se detuvo en
`migrate deploy` con **23505**: `427445698-2 → 427445698` chocaba contra
`factura_papel_numero_factura_key`, porque la migración renombraba las facturas
del apaño **antes** de cambiar el UNIQUE por el compuesto.

- ⚠️ **En local nunca se disparó porque ahí no hay facturas con "-2"**: ese UPDATE
  era un no-op, así que los tres guards y las pruebas de restricciones corrieron
  sobre datos que no ejercían el caso. **La lección es sobre la forma de los
  datos, no sobre el SQL**: una migración que además corrige datos hay que
  probarla contra la forma del ambiente donde va a correr. Se probó después en
  una **base desechable** con el esqueleto viejo y las 4 facturas reales — ahí el
  arreglo se ve funcionar, y es la prueba que faltaba.
- **El fallo fue ATÓMICO**: no quedó ni la columna, ni los constraints, ni el
  renombre a medias — Prisma envolvió la migración en una transacción
  (verificado objeto por objeto antes de tocar nada). La nota del `42P10` de
  septiembre, donde el DDL **sí** había quedado aplicado, describe un caso real,
  así que **no se puede generalizar en ninguno de los dos sentidos**: hay que
  mirar qué quedó antes de reintentar.
- **Producción no quedó rota en ningún momento.** El script se detuvo antes del
  build y del `pm2 restart`, así que `dist/` y PM2 siguieron con el build
  anterior y el ingreso de facturas nunca dejó de funcionar. Es el "estado
  seguro" que ya describía la nota del `prisma generate`, esta vez con la
  migración revertida en lugar de aplicada.
- Recuperación: `prisma migrate resolve --rolled-back` (sin SQL de limpieza,
  porque no había nada aplicado), arreglo del orden, y reintento. Respaldo previo
  en `~/backups/costeo-antes-factura-por-tipo-20261011-225635.sql`.
- ⚠️ **En local la migración ya estaba aplicada, así que editarla desalineó su
  checksum — y NO se revirtió.** El guard del propio `rollback.sql` lo frenó con
  el motivo correcto: el usuario ya había probado la funcionalidad ahí (cargó la
  factura `123` con dos tipos de papel), y volver al schema viejo exigía destruir
  esa prueba. Se verificó objeto por objeto que el schema de local es **idéntico
  al estado final del archivo corregido** —la corrección cambia el orden, no el
  resultado— y se realineó el checksum en `_prisma_migrations`. Es la excepción a
  "nunca se edita una migración ya aplicada", y vale solo porque el estado final
  es demostrablemente el mismo y la migración **no había aplicado en producción**.
- **Producción ya tenía 7 facturas, no las 4 medidas al diseñar**: Luis cargó tres
  más (`17714844`, `255107`, `3154397594`), cada una con un solo tipo de papel.
  Los 187 rollos siguen todos `EN_BODEGA` con **0 montajes y 0 consumos**, así que
  el renombre no arrastra nada.

  - **Bodega se puede revisar sola: historial de ingresos, montaje buscable e inventario
    imprimible (2026-10-12)**. Tres pedidos del usuario en un mensaje, con un hilo común: el
    bodeguero cargaba rollos y después **no tenía dónde ver lo que había cargado**.
    1. **Historial de ingresos, en la misma pestaña que el formulario**
       (`components/historial-ingresos.tsx` + `GET /costeo/rollos/ingresos`). Agrupado por
       **número de factura**, con los artículos adentro: desde que una fila de `factura_papel`
       es el artículo (número + tipo de papel), una factura del proveedor puede tener varios, y
       verlos juntos es lo que permite contrastarla contra el papel que llegó. Cada artículo
       trae el **desglose de estados de sus rollos** (`{EN_BODEGA: 5, MONTADO: 1}`), que es la
       otra mitad de la pregunta: no solo "qué cargué" sino "qué queda de lo que cargué".
       - Gateado con `costeo.rollo.ingresar` y **no** con `.ver`: es para quien carga, y es el
         mismo permiso que ya le deja crearlo. Verificado: OPERADOR_IMPRESION recibe **403**.
       - Va en la misma pestaña a propósito. La pregunta "¿ya cargué esta factura?" aparece justo
         después de cargarla; mandar a otra pantalla para responderla es lo que hacía que nadie
         la respondiera.
       - El `editable` se resuelve con **una** consulta de montajes para todos los rollos de la
         página. De a una factura serían N consultas.
    2. **Montaje buscable y agrupado por tipo de papel.** El usuario: *"cuando montan un rollo se
       despliega todos los rollos y es un poco difícil estar buscando entre tantos"*. Con 74
       rollos en bodega en local (187 en producción) la grilla plana obliga a barrer la pantalla.
       Ahora hay buscador (código, factura o tipo) y secciones colapsables, con el **papel
       recomendado para esa impresora primero y abierto** — el backend ya lo ordenaba así desde
       F2, lo que faltaba era agrupar. **Sin cambios de backend.**
       - La búsqueda se limpia al cambiar de impresora: un filtro olvidado haría parecer que la
         máquina nueva no tiene rollos.
    3. **Inventario de rollos, con informe imprimible** (`components/tab-inventario.tsx`,
       `features/costeo-rollos/imprimir.ts`, `GET /costeo/rollos/inventario`). Pestaña nueva en
       Gestión de Rollos.
       - **Gateado con `costeo.rollo.ver`, no con `costeo.dashboard.ver`**: quien hace el conteo
         es BODEGUERO, que no tiene el de tableros. Misma lección que el estado del rollo en
         Impresión de OPs — pedirlo del endpoint equivocado le habría dado 403 justo al rol que
         lo necesita.
       - ⚠️ **La valorización en dinero va aparte, detrás de `costeo.dashboard.ver_financiero`**,
         resuelto en el controlador como permiso **opcional** (`@RequirePermissions` exige TODOS
         los que lista). Contar papel no necesita saber cuánto costó, y mostrárselo a los
         operarios de planta sería una divulgación que hoy no tienen en ninguna pantalla. Sin el
         permiso, `incluyeCostos:false` y **todo** el dinero viene `null`, incluido el
         `costoUnitario` por rollo — verificado en navegador con un BODEGUERO real: cero "Q" en
         la página y en el impreso, que además se subtitula "sin valorización". Dárselo a
         bodegueros es un checkbox en `/roles`, sin tocar código.
       - **El consumo NO se recalcula**: sale de `consumoPorMontajeIds()`, la misma fuente del
         panel, del historial y del estimado de Impresión de OPs. Una segunda fuente de verdad
         habría divergido justo en el informe que se usa para auditar.
       - **El balance es el invariante que lo vuelve auditable**: comprado − consumido = lo que
         todavía existe, repartido entre bodega e impresoras. Medido sobre los datos reales:
         91,033.40 − (80,690.01 + 4,399.09 + 1,208 + 2,131.79 + 2,416) = **188.51 = consumidas**,
         exacto.
       - **Los NULL no se tratan como 0.** Los rollos sin yardas declaradas no suman en ningún
         total y se informa cuántos son; la valorización cubre solo los que traen costo y lo dice
         (en local **72 de 74** rollos en bodega no tienen costo, así que el total es un piso, no
         el valor del inventario). Un 0 inventado ahí sería un número creíble y falso.
       - **El impreso es una hoja de conteo de verdad**, no un volcado: agrupada por tipo de
         papel para recorrer la bodega, con casilla ✓, columnas en blanco para anotar lo contado
         y las observaciones, y firmas de "Contado por / Revisado por / Fecha" al pie (mismo
         espíritu que la Requisición de Bodega). `soloConteo` imprime **solo** esa hoja: es lo que
         se lleva a caminar la bodega, el resto ahí sería papel de más.
       - **Métricas de auditoría, elegidas por lo que de verdad se puede medir**: rollos
         **empezados** que siguen en bodega (hay que gastarlos primero y son los que el conteo
         pasa por alto, porque no parecen un rollo nuevo), **antigüedad** del papel por tramos
         desde la fecha de la factura (no desde que se tecleó: una carga histórica debe mostrar su
         edad real), **montajes abiertos** hace más de 15 días, y **papel usado que nadie
         registró** = rollos declarados AGOTADO con yardas todavía en libros.
         - ⚠️ Esa última **no es merma** —esa medición se retiró el 2026-10-06, cuando las yardas
           finales pasaron a derivarse del propio cálculo y la merma quedó en cero por
           construcción—: es consumo sin registrar, casi siempre órdenes impresas que no se
           enviaron desde Impresión de OPs. Con los datos reales encontró 1 rollo con 1,208 yd.
         - El papel **consumido fuera del ERP** va en su propio apartado, separado de todo lo
           demás: su consumo no está acá, así que mezclarlo con los agotados lo haría ver como
           papel perdido.
    - **Dos duplicaciones cerradas de paso, porque esto habría sido la cuarta copia de cada una**:
      `imprimirHTML()` estaba idéntica en Cotizaciones, Reposiciones y el Reporte de consumo → ahora
      en `apps/web/src/lib/imprimir.ts`; y el anclaje de días a UTC-6 estaba en la bitácora y en el
      reporte de consumo → ahora en `apps/api/src/common/dia-guatemala.ts`. Lo segundo importa más
      que el ahorro de líneas: son interpretaciones del "mismo día" que **no pueden divergir**, o
      dos pantallas dan números distintos para la misma pregunta.
    - **Comentario obsoleto corregido**: el bloque del import de rollos seguía diciendo que las
      filas de una misma factura "se agrupan en un solo `factura_papel` con los rollos numerados
      corridos" — justo el defecto que se corrigió el 2026-10-11.
    - **Verificado**: los dos endpoints con curl (historial agrupando la factura `123` que el
      usuario había cargado con dos papeles, 403 para un rol sin `ingresar`, inventario con y sin
      permiso financiero); y en navegador a **1500/820/390 px** con dos roles distintos — cero
      desborde horizontal, consola limpia (los dos 401 son el `auth/refresh` previo al login, ya
      documentado), 4 grupos de papel en Montaje con el recomendado abierto y el resto colapsado,
      la búsqueda filtrando a 1 rollo por código y a 11 por tipo, y el impreso con sus 74 casillas
      de conteo y las 3 firmas. Datos de prueba borrados — la base volvió a 83 rollos / 6 facturas
      / 15 montajes.
      - *Nota de método*: una primera medición dio "0 grupos de papel" y resultó ser **una carrera
        de mi propia prueba** —conté los grupos antes de que llegara la consulta de rollos
        disponibles—, no un fallo del agrupado. Se repitió esperando el encabezado del grupo. Con
        react-query hay que esperar un elemento que **dependa de los datos**, no el contenedor.

  - **Re-subir la misma plantilla de Órdenes ya no duplica la orden (2026-10-13)**. Kevin subió
    una plantilla de 16 filas **tres veces** por descuido y entró entera las tres veces: 48 líneas
    y **382 piezas fantasma esperando en la cola de impresión**, 230 de ellas en una sola OP.
    - ⚠️ **Por qué se permitió, y es una regresión mía del 2026-10-08.** Hasta ese día el Item
      venía **tecleado en la plantilla**, así que `UNIQUE (id_empresa, codigo_line)` rechazaba la
      segunda carga: la protección contra re-subir el archivo era un **efecto secundario** de que
      el Item lo pusiera el cliente. Al pasarlo a generarse en el servidor
      (`<orden de compra>-<n>`, continuando desde el último) para eliminar los huecos del 9% de
      las OC, una re-subida pasó a generar `-4 -5 -6` y ya no choca con nada. El comentario de ese
      cambio incluso **dice** que los Item existentes se usan "para saber por dónde sigue la
      numeración, no para marcar duplicados" — pero no se reemplazó la protección por ninguna
      otra. El usuario lo notó solo porque **los correlativos de la columna D seguían subiendo**.
    - **Fue el único import con ese hueco**, verificado uno por uno: rollos rechaza
      `(factura, tipo de papel)` ya cargada, consumo estándar **reemplaza** en vez de duplicar,
      desarrollos marca `yaCargada` por línea, e insumos/productos van por unicidad de `codigo`.
      Lo que distinguía a Órdenes es que su protección dependía de una llave **que venía del
      cliente** y después se quitó.
    - ⚠️ **El discriminador NO puede ser "hay dos líneas iguales", y medirlo evitó romper la
      operación.** El usuario planteó que lo que distingue dos filas parecidas es el `Producto
      (código)` — y **es cierto en general**: la firma incluye el producto, y es lo que separa dos
      líneas con las mismas tallas pero producto distinto. Pero en las filas **6/7 y 15/16 de
      Excel** de la plantilla de Kevin (la 2ª/3ª y la 11ª/12ª de datos — la plantilla tiene 4 filas
      de preámbulo, y confundir las dos numeraciones ya causó un malentendido en la sesión) el
      producto es **el mismo**: verificadas las 33 columnas una por una, son idénticas en todas.
      Un tercer caso muestra por qué las tallas también van en la firma: las filas 9 y 11 de Excel
      son el mismo producto en la misma OP pero con cantidades distintas, así que son dos líneas
      legítimas y distintas. Y eso no es un error de quien armó el archivo sino **la norma**, medido
      sobre producción: **197 grupos de líneas idénticas en 89 OP, 499 líneas, 275 ya impresas** —
      incluido un grupo de **10 idénticas, las 10 impresas**. Nadie imprime 10 veces lo mismo por
      accidente: cada línea es un renglón del pedido del cliente, así que la misma prenda pedida 3
      veces entra como 3 líneas y no como una con cantidad 3.
      - **Consecuencia concreta**: la regla estricta —marcar como duplicada cualquier fila
        repetida *dentro del archivo*— habría **rechazado 302 líneas legítimas en 89 órdenes**.
      - Por eso se compara contra **lo que ya está en la base**, y por **multiplicidad**: si el
        archivo trae 2 iguales y la base ya tiene 2, las 2 son duplicadas; si la base tiene 1,
        solo 1 lo es. Así **se sigue pudiendo agregar ítems nuevos a una OP ya cargada**, que es un
        caso legítimo y frecuente.
      - La firma es `(OP, producto, conjunto exacto de talla→cantidad)`, con las tallas por
        **nombre** (es lo que trae el archivo) y ordenadas, para que el orden de las columnas no
        la cambie.
    - **La guarda va en el preview Y dentro de la transacción del `aplicar`**, no solo en el
      preview: su salida pasa por el navegador y vuelve. Eso es lo que de verdad cierra el caso,
      porque cubre el camino por el que más fácil se repite el accidente — **un segundo clic en
      "Aplicar" sobre el diálogo ya abierto**, cuyo preview se corrió cuando todavía no estaba
      cargada y por lo tanto venía sin error.
    - **Distinguir el accidente de las gemelas legítimas exigió medir por TANDA, no por firma.**
      La auditoría sobre toda la base mostró firmas repetidas también en las cargas del 11/38 y
      12:53 — pero ahí `primera = ultima`, o sea se crearon en el **mismo instante**: son gemelas
      dentro de un archivo. Las del accidente abarcan **tres instantes** separados por 40 s.
      Agrupando por firma **y contando instantes distintos**, el resultado fue tajante: **solo
      esas 6 OP estaban afectadas**, nada más en producción.
    - **Limpieza**: las 32 líneas sobrantes tenían **0 consumos** —los 23 que ya había capturado
      `santiago` cayeron todos sobre las 16 de la primera tanda— así que el borrado fue limpio.
      Hecho por ids explícitos (2099-2130) y no por agregación, en una transacción con guardas que
      abortaban si alguna tenía consumo, era de otra OP, o no eran exactamente 32. `piezas` volvió
      de 573 a **191**, que es lo que suma el archivo. Respaldo previo en
      `~/backups/costeo-antes-quitar-duplicados-20261013-152153.sql`.
    - **Verificado**: subiendo el mismo archivo contra una base que ya lo tiene, el preview marca
      las **16 de 16** con su motivo y el diálogo deja el botón en **"Aplicar (0)" deshabilitado**;
      el `aplicar` con las 16 "limpiadas" a mano (simulando el doble clic y el POST armado) da
      **400** nombrando las OP; una mezcla de 15 repetidas + 1 nueva también da 400; y **un ítem
      genuinamente nuevo sobre una OP ya cargada entra normal (201)**, tomando el Item `-4`. Cero
      desborde a 1500 y 390 px, consola limpia. Datos y usuario de prueba borrados.

  - **Una reposición ya no deja la impresora "ocupada" (2026-10-14)**. Santiago se topó con el
    tope de impresora ajena en **4 de las 5** impresoras con trabajo pendiente, todas marcadas
    como en uso por Gabriela, que **ya se había retirado de su turno**.
    - **Lo primero fue descartar la migración legacy de la noche anterior**, que era el sospechoso
      obvio: ⚠️ la consulta de ocupación filtra por **`creado_en`, no por `fecha`**, y las 33,631
      filas migradas tienen `creado_en` del momento de la carga. Durante 8 horas sí se vieron como
      actividad recientísima — pero para cuando apareció el reporte ya habían pasado 14, así que
      **0 filas migradas estaban en la ventana**. Medido, no supuesto.
    - **La causa real**: `ocupacionDeImpresoras()` consultaba `costeo.consumo_papel` **sin filtrar
      por `origen`**. Una reposición también escribe ahí y también lleva impresora, pero quien la
      crea **no está usando la máquina**. El usuario lo formuló mejor que yo: *"reposiciones solo
      registra en qué impresora se hizo la reposición, no que realmente haya usado esa impresora…
      debería descontar el papel de esa impresora y liberar la impresora, dado que solo es registro
      no uso"*. Gabriela es operaria de Reposiciones: sus **156 filas de `consumo_papel` son todas
      `origen='REPOSICION'`, cero de producción**.
    - **Es el otro sentido de una decisión que ya estaba tomada en F5-1C**, donde se dejó a
      Reposiciones fuera del tope con ese mismo argumento. Se implementó que no se **bloqueen**,
      pero no que tampoco **generen** la señal. Media decisión implementada se ve igual que una
      decisión completa hasta que la otra mitad hace daño.
    - **Quedan separadas las dos preguntas que leen la misma tabla**, y conviene no volver a
      mezclarlas: *¿cuánto papel salió de este rollo?* las cuenta todas (`consumoPorMontajeIds()`
      no filtra `origen`, y **no se tocó**: la reposición sigue descontando sus yardas);
      *¿quién está en esta máquina?* cuenta solo producción.
    - **El aviso del envío masivo ahora dice hace cuánto.** El backend ya mandaba el `desde` y el
      encabezado de cada impresora ya lo mostraba, pero `capturarLote` lo descartaba al armar la
      falla por línea, así que el banner rojo decía **quién pero no cuándo** — justo el dato que
      deja juzgar si el otro ya se retiró. El helper `hace()` se sacó de `tabla-pendientes` a su
      propio módulo para que las dos pantallas usen el mismo.
    - ⚠️ **Una hipótesis intermedia mía era incorrecta y conviene no reciclarla**: llegué a medir
      que "4 de 6 relevos entre operarios caen dentro de la ventana de 8 h" y propuse angostarla.
      Esos relevos eran **reposiciones contaminando la señal**, no relevos reales. Con el filtro
      puesto la ventana no hace falta tocarla; si vuelve a aparecer en relevos de verdad, se mide
      de nuevo con datos limpios.
    - *Nota de nomenclatura*: el rol se llama **Operador Reposiciones** en pantalla pero su
      `codigo` interno sigue siendo `OPERADOR_TRANSFERENCIA` (se renombró sin tocar el código a
      propósito, para no dejar huérfanas las asignaciones). Citar el código interno al hablar de
      personas confunde — el usuario lo corrigió en esta sesión.
    - **Verificado** reproduciendo el escenario en local en los dos sentidos: con una reposición
      ajena de hace 10 min la impresora queda **libre**, y la prueba de control —una captura de
      producción ajena de hace 12 min— la **sigue marcando ocupada** con su usuario y su `desde`,
      así que el tope no se rompió. En producción tras desplegar: las 5 impresoras de Gabriela
      libres y MP 7 todavía ocupada por Santiago, que es lo correcto. Usuarios de prueba borrados.

  - **La sesión se caía cada 15 minutos en producción: `COOKIE_SECURE=false` no se respetaba
    (2026-10-14)**. Reportado como "estando usando el ERP se le reinicia la sesión y pierde el
    formulario". El usuario descartó inactividad por su cuenta —pasaba antes de esa
    implementación y con la operaria trabajando—, y tenía razón.
    - ⚠️ **La causa es un clásico de Zod con variables de entorno**: el schema declaraba
      `COOKIE_SECURE: z.coerce.boolean()`, y `coerce` aplica `Boolean(valor)`. En JavaScript
      **`Boolean('false')` es `true`**, porque cualquier string no vacío lo es. O sea que el
      `.env` de producción decía `false` —lo que este archivo exige desde el primer despliegue—
      **y el sistema leía `true`**. Lo difícil de ver era justamente eso: el `.env` estaba bien.
    - **Consecuencia medida, no deducida**: la cookie salía marcada `Secure` sobre un servidor
      HTTP sin SSL, y el navegador **no la guardaba** — contadas con Playwright, **0 cookies**
      tras un login exitoso. Sin cookie, `POST /auth/refresh` siempre da 401, así que la sesión
      **no podía sobrevivir al vencimiento del access token (15 min)**. Le pasaba *porque* estaba
      activa: es la siguiente petición la que descubre que el token venció.
    - ⚠️ **Invisible en local**, y eso explica que durara: los navegadores tratan `localhost`
      como contexto seguro y ahí **sí** aceptan cookies `Secure` por HTTP. Además local no
      define `COOKIE_SECURE` y corre en `development`, así que nunca tomaba la rama mala.
    - **Corregido** con un parser explícito (`booleanoDeEntorno`: acepta `true/false/1/0`, con
      trim y sin distinguir mayúsculas). Un valor que no sea uno de esos **aborta el arranque**
      en vez de valer `true` en silencio — el mismo criterio que el guard de rutas sin gatear.
    - **Verificado en producción tras desplegar**, las tres cosas que antes daban mal: el
      `Set-Cookie` ya no lleva `Secure`, el navegador **sí** guarda la cookie, y recargar la
      página —que pierde el token en memoria y obliga a renovar— dispara **1 refresh exitoso y
      mantiene la sesión sin pedir contraseña**.
    - ⚠️ **Tras el despliegue todos tuvieron que volver a entrar**: nadie tenía cookie guardada.

  - **Y la carrera de refresh que salió buscando lo anterior (2026-10-14)**. `apiFetch` pedía un
    refresh por CADA 401, sin deduplicar. El backend **rota** el refresh en cada uso y trata la
    reutilización de uno ya rotado como robo de token, **revocando todas las sesiones**. Una
    pantalla con varias consultas en paralelo (Reposiciones hace 6) recibe varios 401 a la vez:
    el primero rotaba la cookie y los demás llegaban con la vieja. Reproducido contra la API —
    6 refresh simultáneos: **2 pasaban y 4 devolvían "Sesión inválida"**.
    - **Por qué aterrizaría en Inicio sin pedir contraseña**, que era lo desconcertante del
      reporte: el refresh perdedor deja el estado vacío y `RutaProtegida` navega a `/login`; un
      instante después el ganador aplica su sesión, `RutaPublica` ve al usuario autenticado y lo
      rebota de `/login` a `/`. La pantalla de login nunca se alcanza a ver.
    - Corregido con un `Promise` compartido: los 401 simultáneos esperan al MISMO refresh.
      Medido en navegador con 8 endpoints devolviendo 401 de golpe: **8 refresh antes, 1 por
      tanda después** (comparación hecha revirtiendo el arreglo y repitiendo la prueba).
    - ⚠️ **Este arreglo NO era la causa de lo reportado**, aunque lo parecía: sin cookie, todos
      los refresh fallan de entrada y la carrera ni siquiera ocurre. Es real y hacía falta, pero
      recién pasa a importar ahora que el refresh de verdad funciona. Queda anotado para que
      nadie lo lea como "ya estaba resuelto antes".

### Despliegue del 2026-09-30 (`920cf14`) — ejecutado por SSH

`920cf14` (reporte de consumo por OP, listado de órdenes, marca por empresa y corte del espejo a
Sheets) desplegado en `192.168.2.13`, junto con `39b32b1` que venía sin pushear.

- **Claude tiene SSH sin contraseña como `erpadmin`**, así que el despliegue se hizo solo. `sudo`
  sigue pidiendo contraseña — irrelevante acá porque esta release no toca Nginx.
- Respaldo previo de `core` (`~/backups/core-antes-logo-20260930-151534.sql`, 48K) porque la
  migración altera `core.empresas`. La migración toca **solo `core`**, que es de `digitexsa_erp`,
  así que `migrate deploy` con la `DATABASE_URL` de la app alcanzó — no hizo falta partirla por
  dueños como en agosto.
- `bash scripts/deploy.sh` corrió los 6 pasos hasta "Listo". La API reinició con **116 rutas**
  (antes 113: las 2 del reporte más el listado de órdenes), todas declarando su acceso.
- **El logo de Digitalpro NO viaja en el código** (el de Digitexsa sí, embebido en la migración):
  se subió el archivo por `scp` a `/tmp` y se cargó con `cargar-logo-empresa.mjs CASTA`, borrando
  el temporal después.
- **Los arm sleeves se replicaron por SQL, resolviendo todo por nombre y código, nunca por id.**
  Eso no es prolijidad: las tallas tienen **ids distintos en cada ambiente** (`2XS-XS` es 440 en
  local y **298** en producción), así que copiar los ids habría cargado los consumos contra la
  talla equivocada, en silencio. Se hizo en una transacción con `ON_ERROR_STOP=1`.
- **Paridad verificada lado a lado**: `productos=1287 | vista=1287 | estandar=2990 | tallas=158 |
  logos=2` en los dos ambientes. Desde afuera: `/` redirige 302 a `/erp/`, el frontend da 200 y la
  API 401 sin token.
- **No hizo falta correr el seed**: esta release no agregó permisos (el reporte usa
  `costeo.dashboard.ver`, que existía desde F1). Sí hay que **cerrar sesión y volver a entrar**
  para ver los logos, porque viajan en los datos de la sesión.

### Despliegue del 2026-10-08 (`530a3ca`) — cierre por inactividad

Desplegado por SSH en `192.168.2.13`. Respaldo previo de `core`
(`~/backups/core-antes-inactividad-20261008-072710.sql`, 128K) porque la migración altera
`core.roles` y `core.usuarios`.

- La migración toca **solo `core`**, que es de `digitexsa_erp`, así que `migrate deploy` con la
  `DATABASE_URL` de la app alcanzó — no hizo falta partirla por dueños como en agosto.
- `bash scripts/deploy.sh` corrió los 6 pasos hasta "Listo". La API reinició con **117 rutas**
  (antes 116: la de `PATCH /roles/:id/inactividad`), todas declarando su acceso, sin errores.
- **No hizo falta correr el seed**: la release no agrega permisos y `seed.ts` no cambió.
- **Verificado en la base de producción**: las dos columnas `minutos_inactividad` (integer,
  nullable) y los dos CHECK existen; rechazan un typo de 1500 y un −5, y aceptan 0 y 15. Los
  **0 roles y 0 usuarios con valor propio** confirman que todo el mundo arranca con el default
  de 15 min, que es lo esperado.
- **Verificado desde fuera**: `/` redirige 302 a `/erp/`, el frontend da 200, la API 401 sin
  token, y `PATCH /roles/:id/inactividad` da **401 y no 404** (o sea existe y está gateada).
  `index.html` sigue con `no-cache` y los assets con `immutable`.
- **Verificado que lo desplegado es de verdad el código nuevo**, no solo que el commit está: el
  bundle servido trae `ultimaActividad` y el texto "Seguir conectado", y el `dist` de la API trae
  `MINUTOS_INACTIVIDAD_DEFAULT = 15` con sus 2 usos de `resolverMinutosInactividad`.
- ⚠️ **Esta vez NO es obligatorio que todos cierren sesión**, a diferencia del despliegue del
  2026-08-31. Los tokens ya emitidos no traen el claim nuevo, pero `auth-context.tsx` lo lee con
  `?? 15`, así que una sesión abierta durante el despliegue cae al default en vez de romperse.
  Quien quiera estrenar un tiempo distinto del default sí tiene que volver a entrar.

## Desarrollo, dueño de la receta (refactor mayor del 2026-08-26/27)
Hasta ahora la receta (BOM) colgaba del **Producto** (`recetas.producto_insumos`) y `desarrollo` era
apenas una columna de texto libre en `recetas.productos`. Eso invertía el proceso real de la
fábrica: primero se crea un **Desarrollo** (el prototipo, con todos sus insumos), se costea, se
aprueba, y recién entonces se convierte en un Producto vendible. El usuario lo planteó así: *"una vez
creado un desarrollo y autorizado podemos asignarlo a un producto… el desarrollo será el prototipo
para una producción en masa"*. Plan completo en `C:\Users\PETER\.claude\plans\serene-popping-lemur.md`.

- **Decisiones tomadas con el usuario**: el desarrollo es dueño **permanente** de la receta (antes y
  después de aprobar); estados `BORRADOR` → `APROBADO` (dos, sin revisión intermedia); la **mano de
  obra se muda al desarrollo** (`minutosMo`/`costoMoMinuto`); Desarrollo ↔ Producto es **1:1**;
  la pantalla es una **pestaña nueva en Gestión de datos**; asignar desarrollo a un producto es
  **obligatorio y solo si está aprobado**; el desarrollo registra su **talla base**; `EDITOR` y
  `ADMIN` pueden aprobar.
- **⚠️ Sin llave foránea `productos.desarrollo → desarrollos.codigo`, a propósito.** Un agente de
  planificación afirmó que `01_erp` solo *leía* esa columna; verificándolo a mano contra
  `01_erp/app.js` resultó que también la **escribe** como texto libre en 4 lugares (alta de producto
  1195, edición 1232, y sus dos imports masivos 1380 y 1900). La confirmación del usuario ("ya no
  usamos `01_erp` para recetas") cubría la *edición de recetas*, que es otra pantalla. Poner la FK
  habría roto esos 4 endpoints con `23503`. La integridad la impone el backend nuevo
  (`exigirDesarrolloAsignable()`). **La FK se agregó el 2026-08-31** al apagar `01_erp` — ver
  "Baja de `01_erp`" más abajo. Documentado con comentario en el schema para que nadie lo "arregle" sin
  conocer el motivo.
- **Migración** `20260826120000_desarrollos_duenos_de_receta` (+ su `rollback.sql`), escrita a mano
  como siempre y aplicada con `migrate deploy`: crea `recetas.desarrollos` y
  `recetas.desarrollo_insumos`, backfillea **1,285 desarrollos** (uno por cada `productos.desarrollo`
  distinto, todos `APROBADO`, con `id_talla_base` resuelto por `LEFT JOIN` contra `recetas.tallas` —
  los 1,285 resuelven) y copia **47 de las 49** líneas de `producto_insumos` (las otras 2 son de
  `TEST-BULK-01`, que tiene receta pero no desarrollo), con un bloque `DO $$` que aborta si
  `copiadas + huérfanas ≠ origen`.
  - `desarrollo_insumos` usa `UNIQUE ... NULLS NOT DISTINCT (id_desarrollo, id_insumo, id_area)`,
    que **corrige de origen** un bug latente heredado de `producto_insumos`: ahí, con `NULLS
    DISTINCT`, se puede insertar dos veces el mismo insumo sin área y el `ON CONFLICT` nunca dispara.
  - **Dos vistas en vez de una**: `v_desarrollo_costo` (fuente única del costo de un prototipo) y
    `v_producto_costo` redefinida encima con `CREATE OR REPLACE` — mismas 6 columnas, mismo orden y
    mismos tipos, que es lo que mantiene a `01_erp` leyendo sin romperse. **Invariante que no se
    puede romper**: `v_producto_costo` debe devolver exactamente una fila por producto, incluidos
    los que no tienen desarrollo, porque `productos.service.ts` hace `JOIN` (no `LEFT JOIN`) contra
    ella — un producto que perdiera su fila desaparecería del catálogo sin ningún error visible. Por
    eso el `FROM` sigue siendo `recetas.productos` con `LEFT JOIN`s.
  - `recetas.producto_insumos` **no se toca**: queda congelada como respaldo, como red de seguridad
    para `01_erp` y como lo que hace posible el rollback.
- **Backend**: módulo nuevo `apps/api/src/modules/recetas-desarrollos/` (`desarrollos.service.ts` —
  listar/obtener/crear/editar/aprobar/reabrir + los 4 métodos de BOM re-parentados desde
  `productos.service.ts`; `desarrollos-import.service.ts` — plantilla/preview/aplicar). Reglas de
  negocio server-side: aprobar exige al menos una línea de insumo; **reabrir** se rechaza (409) si su
  producto está activo; el costo se lee siempre de `v_desarrollo_costo`, nunca se suma en el cliente.
  En `recetas-productos`, `crear()` y `editar()` exigen un desarrollo que exista, esté `APROBADO`,
  activo y libre; los 4 métodos de BOM y sus rutas se eliminaron.
- **Bug latente corregido de paso**: `editar()` usaba `EditarProductoDto = PartialType(...)` con
  `desarrollo: dto.desarrollo?.trim() || null`, así que un `PATCH` parcial que **omitiera** el campo
  lo ponía en `NULL` — ya venía desasignando el desarrollo (y el cliente, el patrón, la talla y el
  deporte) en silencio. Ahora solo se escribe lo que de verdad vino.
- **Import masivo**: el flujo combinado "Productos + Receta" quedó fuera de servicio (escribía el BOM
  en la tabla congelada) y se reemplazó por **"Importar desarrollos"** — hoja "Desarrollos"
  (código·descripción·cliente·talla base·minutos MO·costo MO/min·notas) + hoja "Insumos"
  (desarrollo·insumo·consumo·área) + hoja "Referencias". Mismo preámbulo de 4 filas que el resto
  (`FILA_INICIO_DATOS = 5`). El import de **altas de productos** sigue existiendo: su columna
  Desarrollo se resuelve contra `recetas.desarrollos` y una fila con desarrollo inexistente, inactivo
  o sin aprobar queda pendiente con error explícito. Las columnas "Minutos MO"/"Costo MO/min" de esa
  plantilla se conservaron (para que los archivos ya armados sigan cargando) pero se rotularon
  **(ignorado)** y ya no se escriben.
- **Hueco real cerrado**: `altas()` (el "aplicar" del import de productos) confiaba en las filas que
  mandaba el cliente — el preview corre en el frontend y no obliga a nada, así que un POST directo
  podía crear productos apuntando a desarrollos inexistentes o sin aprobar. Ahora revalida
  server-side contra el catálogo y usa el código canónico del catálogo al insertar, no el del Excel
  (una diferencia de mayúsculas ya no crea un desarrollo "distinto").
- **Permisos**: `recetas.desarrollos.crear` / `.editar` / `.aprobar`, nuevos, a `EDITOR` y `ADMIN`.
  `recetas.recetas.editar` **se conserva** (no se retiró como decía el plan original): sigue gateando
  las líneas de receta, que ahora viven en el desarrollo — el nombre por fin es literal. Lectura vía
  `recetas.catalogo.ver`, sin permiso nuevo. Los guards de `/catalogo` (`App.tsx`) y del botón
  "Gestión de datos" (`cotizacion-page.tsx`) se ampliaron para incluir los permisos de desarrollo.
- **Frontend**: `catalogo-page.tsx` pasa a 4 pestañas en el orden real del proceso — Precios de
  insumos · Insumos · **Desarrollos** · Productos. Nuevos `components/tab-desarrollos.tsx`,
  `modal-desarrollo.tsx`, `modal-receta-desarrollo.tsx` (el editor de BOM, con columnas C.Prom /
  C.Total, subtotal por categoría y costo unitario al pie — lo que el usuario pidió: "insumos por
  categoría para determinar el costo") y `modal-import-desarrollos.tsx`. Eliminados `modal-receta.tsx`
  y `modal-import-recetas.tsx`. En Productos: se fue el botón "Receta", entró una columna Desarrollo
  clickeable que abre la receta **en solo lectura**, y el campo Desarrollo de `modal-producto.tsx`
  dejó de ser texto libre — ahora es un `AutocompleteBuscador` limitado a aprobados y libres, y es
  obligatorio; los inputs de mano de obra se fueron (viven en el desarrollo).
- **Bug de invalidación corregido**: el editor de receta viejo invalidaba solo `['catalogo','receta',
  id]`, nunca `['catalogo','productos']`, así que la columna Costo quedaba con el valor viejo. El
  editor nuevo invalida receta + desarrollos + productos.
- **Verificación**: typecheck y lint limpios en ambos paquetes. **Paridad exacta de costos confirmada
  post-migración** contra la línea base de los 4 productos reales (BSN-FB01N 128.9588, BSN-FB02NB
  47.0583, BSN-YFB02NB 44.7118, BSN-FB01ESPN 98.8343 — idénticos), más el invariante
  `count(productos) = count(v_producto_costo)` = 1,287. Probado end-to-end con curl usando dos
  usuarios de prueba desechables (ADMIN y BODEGUERO, creados y borrados en la misma sesión):
  plantilla (200), preview que arranca en la fila 5 y marca los 6 casos de error (código duplicado,
  cliente inexistente, insumo repetido para el mismo desarrollo+área, consumo negativo, desarrollo
  inexistente, insumo inexistente), aplicar solo las válidas, re-import detectando los ya existentes,
  costo del desarrollo verificado a mano contra SQL, aprobar sin insumos (400) → aprobar (201),
  crear producto sin desarrollo / con BORRADOR / con inexistente / con uno ya tomado (los 4
  rechazados) → con el aprobado (OK), receta y mano de obra del producto heredadas del desarrollo,
  reabrir con producto activo (rechazo) → desactivar → reabrir (OK), altas masivas con desarrollo sin
  aprobar y sin desarrollo (ambas rechazadas), import de líneas hacia un desarrollo ya existente,
  403 en las 4 rutas con un rol sin permiso, 401 sin token, y una cotización completa de punta a
  punta (total 1,289.588 = 128.9588 × 10, snapshot de 11 líneas armado desde el desarrollo; las
  cotizaciones viejas siguen devolviendo `fuente: 'snapshot'` y la más antigua sigue resolviendo por
  el fallback `receta_actual`). Toda la data de prueba borrada al terminar — la base volvió a
  1,287 productos / 1,287 filas de vista / 1,285 desarrollos / 47 líneas de BOM.
  **Verificado en navegador** en la sesión del 2026-08-31, cuando Playwright pasó a estar disponible (ver más abajo). Queda una
  pasada manual del usuario por las 4 pestañas antes de darlo por cerrado.
- **Playwright ya está disponible (2026-08-31)** — `playwright` es devDependency de la raíz y los
  navegadores ya estaban en cache (`~/AppData/Local/ms-playwright`). Las notas de fases anteriores
  que dicen "no verificado en navegador, Playwright no disponible" son de sesiones previas: hoy sí
  se puede verificar visualmente, y conviene hacerlo antes de dar por cerrada cualquier pantalla.
- **Cuatro hallazgos de UI del usuario sobre la pestaña Desarrollos/Productos, corregidos y
  verificados en navegador**:
  1. **Tablas más anchas que la ventana**: `table-fixed` con anchos en rem sumaba ~1,424px, más que
     una ventana normal con el sidebar abierto, y las columnas de la derecha quedaban fuera de vista
     sin que el scroll horizontal fuera evidente. Pasadas a **porcentajes** (`w-[8%]`…) con
     `min-w-[860px]`: la tabla siempre entra y el texto crece hacia abajo. De paso se encontraron dos
     defectos no reportados: el badge de Estado se solapaba con el botón Editar, y los nombres de
     cliente de una sola palabra (`DALLASWEAR/WAITRESSVILLE`) se desbordaban pisando columnas
     vecinas — `whitespace-normal` no parte palabras, hacía falta `break-words`.
  2. **Filtros**: Productos ganó Cliente/Deporte/Talla (+ "Limpiar filtros") y Desarrollos ganó
     Cliente. Las opciones se derivan de las filas ya cargadas, no de endpoints nuevos.
  3. **Buscador de insumos de la receta**: devolvía `[]` con el texto vacío, así que al enfocarlo no
     se veía más que el placeholder y había que adivinar un código. Ahora lista el catálogo desde el
     foco, con filtro por Categoría y mostrando costo/unidad por opción.
  4. **Botón "Colapsar panel" invisible en páginas largas**: el `<nav>` crecía con el alto del
     contenido, así que `mt-auto` lo empujaba al final. El sidebar pasó a `sticky top-0 h-svh
     overflow-y-auto`.
- **`AutocompleteBuscador` ahora se renderiza en un portal — y el primer intento fue un bug propio.**
  La lista era hija `absolute` del input, así que la recortaba cualquier ancestro con overflow (el
  `DialogContent` tiene `overflow-y-auto`; un `Card` de shadcn trae `overflow-hidden`). Un primer
  arreglo agregó un prop `haciaArriba`, que solo movía el recorte de abajo hacia arriba. La solución
  real fue `createPortal` al `body` con `position: fixed`, midiendo el espacio disponible para elegir
  lado y alto. **Pero eso introdujo un bug peor, encontrado por code review y confirmado con
  Playwright**: un Dialog modal de Radix pone `pointer-events: none` en el `body` y solo lo reactiva
  dentro del `DialogContent`, así que la lista se veía pero **no se podía clickear**, y el clic
  contaba como interacción externa y **cerraba el modal**. Corregido con `pointerEvents: 'auto'` en
  la lista y `stopPropagation` del `pointerdown`. Verificado con clic real en los 4 consumidores
  (receta del desarrollo, alta de producto, consumo estándar, cotización).
- **Tres bugs más encontrados por code review y corregidos**:
  1. `tab-productos.tsx:invalidar()` no invalidaba `['catalogo','desarrollos']`, así que tras asignar
     un desarrollo el selector de "aprobados y libres" seguía ofreciéndolo y el alta siguiente era
     rechazada por el servidor.
  2. `modal-import-desarrollos.tsx`: `reiniciar()` hacía `setMensaje(null)` en el mismo lote que el
     mensaje de éxito; React los agrupa y ganaba el `null`, así que la confirmación del import nunca
     se veía. `reiniciar(limpiarMensaje = true)` ahora lo conserva tras aplicar.
  3. `desarrollos.service.ts:editar()` permitía desactivar un desarrollo cuyo producto seguía activo,
     mientras que `reabrir()` sí lo impedía — dejaba un producto vendible costeado desde un prototipo
     retirado y no reasignable. Ahora aplica la misma regla (409).
- **Import de desarrollos: línea repetida ya no tira 500.** `aplicar()` insertaba con un `create()`
  pelado y el preview solo detectaba insumos repetidos *dentro del archivo*, nunca contra los que el
  desarrollo ya tenía: el `UNIQUE ... NULLS NOT DISTINCT` lo rechazaba y abortaba la transacción
  entera. Ahora el preview marca `yaCargada` (visible en la tabla como "Actualiza el consumo
  existente") y `aplicar()` actualiza el consumo en vez de insertar, devolviendo
  `{creados, lineasCreadas, lineasActualizadas}`. No se usa `upsert()` de Prisma porque su clave
  compuesta no matchea filas con `id_area` NULL, que es el caso más común.
- **Editar la receta de un desarrollo aprobado con producto activo SÍ está permitido** (pregunta del
  usuario tras probarlo). Es la decisión 1 del plan: el desarrollo es dueño permanente de la receta.
  La restricción de "desactivá el producto primero" aplica solo a **Reabrir**, que cambia el estado a
  BORRADOR. Editar la receta es una operación normal de negocio; bloquearla obligaría a sacar el
  producto del catálogo para corregir un consumo. Las salvaguardas son el banner del modal (nombra el
  producto afectado), la inmutabilidad de las cotizaciones ya guardadas y la auditoría por línea.
- **Estado real de los datos**: hay **0 desarrollos aprobados y libres** — los 1,285 ya están tomados
  por un producto, así que "Nuevo producto" no tiene nada que ofrecer hasta crear un desarrollo
  nuevo. Solo **4 de los 1,285** tienen receta; el resto quedó en Q0.00 porque el backfill salió de
  `productos.desarrollo` y esos nunca tuvieron receta en el sistema viejo.
- **Los 2 hallazgos de code review que habían quedado pendientes, ya cerrados**:
  1. `costeo-estandar.service.ts:aplicarImportar()` confiaba en los ids del cliente. El controlador
     tipaba el cuerpo con `FilaPreviewConsumoEstandar`, una **interfaz** — TypeScript la borra al
     compilar, así que el `ValidationPipe` global no validaba nada. Y el servicio usaba
     `corrigeId`/`reemplazaId`/`idProducto`/`idTalla`/`error` tal como venían, aunque el preview
     corre en el servidor pero su resultado viaja al navegador y vuelve. Eso permitía dos cosas: con
     un preview viejo se editaba en silencio una versión que ya no era la vigente (o reventaba con un
     500 del EXCLUDE), y con un POST armado a mano se podían pisar las pulgadas de cualquier consumo,
     incluso de otro producto. Corregido con un DTO de verdad
     (`dto/aplicar-importar.dto.ts`, clase con decoradores, y solo los campos que el servidor usa) +
     re-resolución completa server-side: producto y talla por código contra catálogos frescos, fechas
     revalidadas, detección de producto+talla repetidos dentro del archivo, y `resolverReemplazo()`
     corriendo **dentro** de la transacción (ganó un parámetro `tx` opcional; antes leía por fuera y
     podía ver un estado distinto del que iba a escribir). Verificado con curl: alta normal, el
     ataque con `corrigeId` + producto falso rechazado, pulgadas negativas frenadas por el
     `ValidationPipe`, repetidos en el mismo archivo rechazados, y la corrección del mismo día
     dejando una sola fila. El frontend no cambió: manda los campos extra del preview y el
     `whitelist: true` los descarta.
  2. El `COALESCE(..., 0)` de `v_producto_costo` **se eliminó** al apagar `01_erp` — ver "Baja de
     `01_erp`" más abajo. Con la FK, un desarrollo inexistente ya no es representable.
- **Pendiente de decisión del usuario**: `TEST-PROD-01` y `TEST-BULK-01` son los únicos 2 productos
  sin desarrollo, así que su costo quedó en 0 (`TEST-BULK-01` tenía Q4.85). `CLAUDE.md` los marca
  como "no tocar sin confirmar" — habría que borrarlos o darles un desarrollo. Ningún producto real
  quedó huérfano.

## Baja de `01_erp` (el ERP legacy) — 2026-08-31

`01_erp` quedó **fuera de servicio**, adelantando el corte que el roadmap ponía en Fase 5. El
usuario lo confirmó tras verificar tres cosas:

- **Es estrictamente un subconjunto**: sus ~40 endpoints son todos de Recetas (insumos, productos,
  recetas, cotizaciones, tipo de cambio y catálogos de referencia). Cada uno tiene equivalente en el
  ERP nuevo desde que se completó la Fase 2.
- **No tiene autenticación.** Cero: sus dependencias son `express` y `pg`, sin JWT, sesiones ni
  login. Era una app sin ninguna autenticación, en la red interna, escribiendo sobre las mismas
  tablas que el ERP nuevo protege con RBAC — un camino de escritura que no se podía cerrar desde el
  ERP nuevo mientras siguiera encendida. Este resultó ser el argumento más fuerte para no esperar.
- **Nunca tuvo usuarios reales** (confirmado por el usuario: "eran pruebas y nadie lo usa"). El
  roadmap ataba el corte a "todos los módulos completos", premisa que solo tenía sentido si el
  legacy cubría algo que el ERP nuevo todavía no.

**Lo que NO se toca**: el schema `recetas` y sus datos siguen intactos, y
`recetas.fn_siguiente_folio()` se queda — el ERP nuevo la usa para el folio de las cotizaciones.
"Eliminar `01_erp`" es apagar la app y borrar su repositorio, no la base.

### Migración `20260831120000_fk_desarrollo_y_baja_de_legacy` (+ su `rollback.sql`)

Cierra las tres cosas que habían quedado a medias solo por el acoplamiento con el legacy:

1. **FK real `productos.desarrollo -> desarrollos.codigo`**, con `NOT NULL`, `ON UPDATE CASCADE` y
   `ON DELETE RESTRICT`. Antes era imposible porque `01_erp` escribía esa columna como texto libre en
   4 endpoints y la FK los habría roto con `23503`. Precondición verificada antes de aplicar: 1,285
   productos, 0 con desarrollo NULL, 0 apuntando a un código inexistente.
2. **`v_producto_costo` sin `COALESCE`**, con `JOIN` en vez de `LEFT JOIN`. Con la FK todo producto
   resuelve a exactamente un desarrollo, así que el invariante de una fila por producto (el que
   `productos.service.ts` necesita para su `JOIN`) se conserva sin inventar un 0. **Esto cierra de
   raíz el hallazgo de code review del Q0 silencioso**: un desarrollo inexistente hacía que el
   producto apareciera en el catálogo con Costo Q0.00 sin ninguna señal, y ese costo se propagaba a
   las cotizaciones nuevas como margen del 100%. Ahora la base lo rechaza.
3. **`DROP TABLE recetas.producto_insumos`** — congelada desde el refactor de desarrollos, existía
   solo como red de seguridad para el legacy. El `rollback.sql` la recrea vacía y deja comentada la
   consulta para repoblarla desde `desarrollo_insumos` si hiciera falta.

Verificado tras aplicar: 1,285 productos = 1,285 filas de vista, los 4 costos reales idénticos
(128.9588 / 47.0583 / 44.7118 / 98.8343), y la FK rechazando tanto un desarrollo inexistente como el
borrado de un desarrollo que tiene producto. Respaldo `pg_dump --schema=recetas` tomado antes.

### Cambios de código que habilitó

- **Prisma**: se eliminó el modelo `ProductoInsumo` y sus relaciones inversas;
  `Producto.desarrollo` pasó a `String` (no `String?`) con una `@relation` real hacia
  `Desarrollo.codigo`, más la inversa `Desarrollo.productos`. Prisma la modela como lista porque la
  FK apunta a un campo `@unique` que no es la PK; la unicidad (el 1:1) la garantiza la base.
- `productos.editar()` ahora escribe el desarrollo con `desarrolloRef: { connect: { codigo } }` —
  con la relación, Prisma ya no acepta el escalar en un `update`.
- `Producto.minutosMo` / `costoMoMinuto` quedan como columnas **muertas**: nada las lee ni las
  escribe desde el apagado del legacy. Se pueden borrar en una migración aparte cuando convenga.

### Pendiente en el servidor (NO ejecutado por Claude) — **CERRADO el 2026-08-31, ver más abajo**

*Sección histórica, previa al corte: se ejecutó entera (despliegue, validación y `pm2 delete erpapp`).
Lo único que no se hizo, por decisión del usuario, es borrar nada de `01_erp`: ni el repositorio ni la
carpeta del servidor se tocan. Se conserva por el contexto de cómo se hizo el corte.*

El trabajo de código está hecho y commiteado, pero **el corte en producción sigue pendiente** y debe
hacerse en este orden:

1. `git push` y desplegar el ERP nuevo con este refactor — producción todavía corre la versión
   anterior. **Antes: `pg_dump --schema=recetas` en el servidor** (la migración cambia una vista que
   el legacy lee en vivo).
2. Validar Recetas completo desde el ERP nuevo en producción.
3. Recién entonces: `pm2 delete erpapp`, repuntar Nginx (hoy `/` es un catch-all hacia `:3000`;
   puede pasar a servir el ERP nuevo directamente) y borrar el repositorio de `01_erp`.

Mientras el paso 3 no ocurra, `01_erp` sigue encendido y la FK **lo va a romper** en sus 4 endpoints
de alta/edición de productos. Eso es aceptable y esperado — nadie lo usa — pero conviene saberlo
para no diagnosticarlo como un bug nuevo.

### Despliegue a producción y apagado del legacy — 2026-08-31 (ejecutado)

Los tres commits (`98a62cd`, `f5e8bf7`, `9d74088`) se desplegaron en `192.168.2.13` y **`01_erp`
quedó apagado**. Estado final verificado: PM2 corre solo `digitexsa-api` y `biosac-rrhh`, el puerto
3000 no responde, la raíz `/` redirige 302 a `/erp/`, y la API contesta 401 (viva y gateada).

**Producción estaba mucho más atrás de lo que suponíamos**: 4 productos contra los 1,285 de local
(todos los imports del usuario vivían solo en su máquina), sin la tabla `desarrollos`, y con el
checkout 6 commits atrás. Antes de mover nada se comprobó que **local era un superconjunto limpio**:
los 4 productos idénticos (mismos ids, códigos y desarrollos) y las 6 cotizaciones de producción
exactamente iguales a las 6 primeras de local (mismos folios, fechas y totales).

**Se descartó el volcado completo del schema.** Hay **13 FKs desde `costeo` hacia `recetas`**
(`consumo_estandar`, `linea_produccion`, `consumo_papel`, `reposicion`, `orden_produccion`…);
reemplazar `recetas` de un saque las habría arrastrado. Se copiaron **solo los datos faltantes**, con
`pg_dump --data-only --inserts --on-conflict-do-nothing`, en el orden que exige la FK nueva:
clientes → insumos → **desarrollos** → productos → líneas de receta, más `setval` de cada secuencia
al final. Resultado: 1 → 99 clientes, 24 → 25 insumos, 4 → 1,285 desarrollos y productos, con
`count(productos) = count(v_producto_costo) = 1,285` y los costos de los 4 reales idénticos antes y
después de migrar.

#### ⚠️ Los dos schemas tenían dueños distintos y ninguno es superusuario — **ya NO es así (2026-10-28)**

*Esto describe el despliegue del 2026-08-31. Hoy `digitexsa_erp` es dueño de todo `erpdb` y `erpadmin` no
posee nada (ver "Estado real del servidor"), así que esta partición por dueño ya no hace falta.*

`recetas` era de `erpadmin`; `core` y `costeo` son de `digitexsa_erp`. **Ninguno de los dos roles es
miembro del otro ni superusuario**, así que `prisma migrate deploy` no puede aplicar nada que cruce
schemas, y ni siquiera puede aplicar lo suyo con un solo rol. De las 5 migraciones pendientes:

- `20260812210311` y `20260818180000` (solo `costeo`) → `psql` con la `DATABASE_URL` de la app.
- `20260826120000` y `20260831120000` (solo `recetas`) → `psql -U erpadmin`.
- **`20260820120000` toca AMBOS** → hubo que **partirla en dos** y correr cada mitad con su dueño
  (`ALTER TABLE costeo.linea_produccion DROP COLUMN desarrollo` por un lado, el `CREATE UNIQUE INDEX`
  sobre `recetas.productos` por el otro).

Después, `prisma migrate resolve --applied` de las 5, y `migrate status` confirmó
*"Database schema is up to date"*. `20260812210311` ya estaba aplicada a medias de antes (las columnas
existían pero Prisma no lo sabía) — se verificó columna por columna antes de marcarla, no se asumió.

#### ⚠️ Dos tropiezos que dejaron la app rota "en silencio"

Ambos son cosas que en local ya estaban hechas de sesiones anteriores y que no se anticipó replicar.
Los dos se manifestaron igual: la pantalla cargaba pero **sin datos y sin ningún mensaje de error**.

1. **Grants de Postgres sobre los objetos nuevos.** La migración se aplicó como `erpadmin`, así que
   `recetas.desarrollos`, `recetas.desarrollo_insumos` y la vista `v_desarrollo_costo` nacieron
   siendo suyos. La app corre como `digitexsa_erp`, y los grants de este servidor cubrían solo las
   tablas que existían al momento del primer despliegue. La API tiraba `42501 permission denied for
   table desarrollos` en cada consulta del catálogo. Corregido con los `GRANT` correspondientes **más
   `ALTER DEFAULT PRIVILEGES FOR ROLE erpadmin IN SCHEMA recetas`**, para que la próxima tabla que
   cree una migración ya nazca accesible y esto no se repita.
2. **El seed nunca se había corrido en producción.** Los permisos `recetas.desarrollos.crear/editar/
   aprobar` existían en el código pero no en esa base, así que en la pestaña Desarrollos solo se veía
   el botón "Receta" (el único sin gate) y faltaban "Editar" y "Aprobar/Reabrir". Antes de correr el
   seed se verificó que el upsert del admin usa `update: {}` — **no toca la contraseña** de un admin
   existente, solo lo crea si falta — y se respaldó `core`, porque `upsertRolConPermisos` también
   *quita* permisos fuera de su lista. Resultado: ningún rol perdió nada (ADMIN 39→42, EDITOR 11→14,
   ANALISTA_COSTOS 13→14, GERENCIA_COSTEO 16→17) y el seed completó de paso los catálogos de Costeo,
   que tampoco estaban. **Tras esto hay que cerrar sesión y volver a entrar**: el JWT lleva los
   permisos en sus claims y el token viejo sigue sin ellos.

**Lección para el próximo despliegue**: además de `migrate deploy`, verificar siempre (a) que los
objetos nuevos tengan grants para `digitexsa_erp`, y (b) correr el seed si la release agregó permisos.
Ninguna de las dos cosas falla ruidosamente.

#### Decisiones conservadoras tomadas en la copia de datos

- **No se pisaron los precios de insumos de producción**: el `ON CONFLICT DO NOTHING` dejó intactos
  los 24 insumos que ya existían y solo agregó el que faltaba. Por eso los costos de producción
  difieren de los de local (BSN-FB01N: Q70.86 allá, Q128.96 acá) — son precios distintos, no un
  error. Sincronizarlos es un paso aparte, si se decide. **Ya resuelto el 2026-09-22** — ver
  "Costos de los 4 productos reales" más arriba: la diferencia era un precio desactualizado en
  producción más una línea de receta basura en local, y los dos lados ya dan lo mismo.
- **Las recetas de los 4 productos reales son las de producción**, no las de local: sus 46 líneas ya
  existían con ids que colisionaron, así que las locales se saltaron. Es lo correcto, son
  consistentes con los precios de allá. Verificado: 10+11+11+14 = 46 líneas, cero duplicados.
- Los otros 1,281 productos entraron **sin receta** (Q0.00). Es esperado: nunca la tuvieron.
- Las cotizaciones de prueba de local (7-10, 12) **no** se copiaron. Producción conserva sus 6.

**Respaldos en el servidor** (`~/backups/`): `recetas-antes-fk-20260831-145041.sql` y
`core-antes-seed-20260831-154332.sql`.

**Nginx**: el catch-all `location / { proxy_pass :3000 }` se reemplazó por `return 302 /erp/`, con
backup previo en `/etc/nginx/sites-available/erpapp.bak-2026-08-31`.

**Pendiente**: borrar el repositorio de `01_erp` en GitHub (es del usuario, va con su cuenta). El
checkout local en `C:\Users\PETER\Documents\Jmox\01_erp` puede quedar un tiempo como respaldo frío.

## Convenciones heredadas de `recetas` (aplican a TODO el ERP, no solo a ese módulo)
`recetas` (Fase 2, ya migrado y committeado) es el módulo de referencia — cualquier módulo nuevo
debería parecerse a su estructura y respetar las mismas reglas:
1. **Cálculos y totales siempre en el servidor**; nunca confiar en datos que mande el cliente.
2. Costos nativos en GTQ; precio de venta nativo en USD. Conversión solo en presentación
   (`convertirMonto` vs `convertirPrecioVenta` en `packages/shared-utils` — son distintas a
   propósito, no intercambiables). % costo/margen siempre comparado en USD.
3. Histórico inmutable vía snapshot cuando aplique (ej. cotizaciones): al guardar, congelar una
   copia completa, no referencias vivas. Editar catálogos es "hacia adelante"; nunca altera
   registros históricos ya guardados.
4. Nunca borrado físico salvo excepciones explícitas ya aprobadas (ej. líneas de receta
   individuales) — el resto usa `activo=false`.
5. Un schema de Postgres por dominio/bounded context (nunca todo en `public`), introspectado con
   `prisma db pull`, no escrito a mano.
6. Rutas API bajo `/erp/api/<dominio>/...`, con permisos `<dominio>.<recurso>.<accion>` — ver
   tabla de roles en `apps/api/prisma/seed.ts` para el patrón (Cotizador/Editor/Admin como
   ejemplo de granularidad ver/crear/editar/desactivar/importar).
7. Patrón **preview → aplicar** para cualquier import masivo desde Excel: endpoint de preview de
   solo lectura (valida y marca errores por fila) + endpoint de aplicar transaccional
   (`prisma.$transaction`), reutilizando `apps/web/src/components/shared/import-preview-dialog.tsx`
   en el frontend.
8. Modales/diálogos: usar shadcn `Dialog` — **cuidado con `Card` de shadcn**, que trae
   `overflow-hidden` por defecto (para redondear bordes); si un `Card` contiene un elemento con
   contenido flotante (autocompletar, tooltip, dropdown posicionado `absolute`), hay que
   sobreescribir con `className="overflow-visible"` en ese `Card` puntual o el contenido flotante
   queda recortado visualmente aunque exista en el DOM (bug real ya encontrado y corregido en la
   pantalla de cotización).
9. Impresión vía iframe oculto (`imprimirHTML()`, ver `features/recetas/imprimir.ts`), nunca
   `window.open`.

## Convenciones de nombrado
Igual que `01_erp`: tablas/columnas Postgres en snake_case, PKs `id_tabla`, FKs
`id_tabla_referenciada`. En TypeScript: camelCase para variables/funciones/campos de modelos
Prisma (mapeados con `@map`/`@@map` desde snake_case), UPPER_SNAKE para constantes, rutas API en
minúscula plural.

## Gotchas ya resueltos (no perder tiempo re-descubriéndolos)
- **Prisma 7**: sin driver adapter (`@prisma/adapter-pg`) el `PrismaClient` no conecta — no es
  suficiente con poner `url` en el schema como en Prisma 6.
- **Postgres 18+ en Docker**: el volumen debe montarse en `/var/lib/postgresql` (no
  `/var/lib/postgresql/data`), o el contenedor entra en crash-loop.
- **Puerto de Postgres local**: 5433, no 5432 (esta máquina ya tiene un Postgres nativo ahí). Si
  algo falla con "autenticación fallida" en local, verificar que no se esté conectando al
  Postgres nativo por error.
- **Vite `base`**: debe ser `/erp` (sin slash final). Con slash final, el dev server devuelve 404
  en la ruta raíz sin slash, y React Router normaliza ahí — 404 después de cada login.
- **`shadcn add <componente>`**: escribe los archivos en una carpeta literal `@/` en vez de
  resolver el alias — hay que mover manualmente a `src/components/ui/` después de cada uso, y
  puede hacer falta `pnpm add radix-ui` a mano si el componente usa un primitivo nuevo.
- **Componentes shadcn con variantes Tailwind rotas**: `tabs.tsx`, `dialog.tsx`, `select.tsx` y
  `checkbox.tsx` traían clases como `data-active:`, `data-open:`, `data-horizontal:` que nunca
  coinciden con lo que Radix realmente expone (`data-state="active|open|..."`,
  `data-orientation="horizontal|vertical"`, par clave=valor). Ya corregidas a
  `data-[state=active]:`, `data-[orientation=horizontal]:`, etc. Si agregas un componente shadcn
  nuevo, revisar que no tenga el mismo problema (buscar `data-` seguido de una palabra sin
  corchetes, sin ser un atributo booleano real de Radix como `data-disabled`/`data-placeholder`).
- **Ancho de `DialogContent` no se deja sobreescribir**: el default traía `sm:max-w-sm`, y un
  `className="max-w-2xl"` pasado por un consumidor NO lo vencía (twMerge no considera
  conflictivas dos utilidades `max-w-*` si una lleva prefijo de variante y la otra no — ganaba la
  responsive por orden de cascada). Ya corregido quitando el prefijo `sm:` del default.
- **`ImportPreviewDialog`** (`components/shared/import-preview-dialog.tsx`) y `AutocompleteBuscador`
  (`components/shared/autocomplete-buscador.tsx`) son genéricos y reutilizables — antes de crear
  un buscador o un flujo de import nuevo, revisar si estos ya sirven.

## Roadmap de fases
- **Fase 0** — scaffold del monorepo. ✅ completada.
- **Fase 1** — Core/Plataforma (empresas, usuarios, roles/permisos, login JWT, monedas/tasas,
  auditoría). ✅ completada.
- **Fase 2** — migración completa de `recetas` (backend NestJS + frontend cotización/gestión de
  datos). ✅ completada y committeada (commits en el historial de este repo). `01_erp` sigue
  intacto y en producción durante toda esta fase — no hubo corte de tráfico.
- **Fase 3** — Inventario → Compras → Ventas/Contabilidad (nota: Guatemala requiere
  certificación **FEL** vía un Certificador autorizado para facturación legalmente válida —
  decisión de negocio pendiente, diseñar tolerante a asincronía con BullMQ/Redis). **Siguiente
  fase a iniciar.**
- **Fase 4** — RRHH, Producción, Reportes.
- **Fase 5** — ~~corte final del legacy~~ **adelantado y ejecutado el 2026-08-31**, ver abajo. Lo
  que queda de esta fase es el cierre formal del proyecto, no el apagado de `01_erp`.

## Flujo de trabajo
- Cambios pequeños y verificables; probar en local (curl + Playwright para UI) antes de dar por
  terminado. Para pantallas nuevas, verificar visualmente en navegador, no solo con
  lint/typecheck/build.
- Mensajes de commit **siempre en español correcto, con tildes**.
- Pedir confirmación antes de cambios grandes o destructivos (migraciones, borrados, tocar
  `01_erp`, desplegar a producción).
- No inventar requisitos: si algo es ambiguo, preguntar.
