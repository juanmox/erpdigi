# Guía de prueba: receta por talla (solo en local)

Para probar la propuesta de `docs/06-PLAN-RECETA-POR-TALLA.md` en pantalla y con plantillas. Unos 20 minutos.

## Antes de empezar

- ERP local: <http://localhost:5173/erp>. Usuario `prueba.receta` (la clave se entrega aparte).
- ⚠️ **Todo envío de impresión o reposición, hacelo en DigitalPRO.** En local, Digitexsa escribe en los libros
  reales de Google Sheets; DigitalPRO no escribe en ninguno. Las recetas son las mismas en las dos empresas.
- Para dejar los ejemplos como nuevos (con la API corriendo), desde `apps/api`:

  ```
  node scripts/datos-prueba-receta-talla.mjs --clave=LA_CLAVE
  ```

  `--limpiar` solo los borra. El script se niega a correr si la base no es local.

## Los ejemplos

| Desarrollo | Para ver |
|---|---|
| `PRUEBA-RT-A-DES` | El caso completo: papel, telas, etiquetas por talla y Consumo Estándar en 6 tallas |
| `PRUEBA-RT-B-DES` | Una variante casi sin Consumo Estándar, para copiar tallas de A |
| `PRUEBA-RT-C-DES` | Receta sin papel de rollo: no deja liberar |
| `PRUEBA-RT-D-DES` | Papel muy distinto del estándar (2.70 contra 1.22 yd): pide motivo |

Órdenes en DigitalPRO: `26OP900001` (productos A y D) y `26OP900002` (B y C), con la impresora MP 8 y un rollo de
prueba (factura `PRUEBA-RT-ROLLOS`).

## 1. Llenar una receta en pantalla

Recetas → **Gestión de datos** → Desarrollos → **Recetas por talla** → buscar `PRUEBA` → **Abrir** la A.

1. Marcá **Varía** en `173014 PAPEL DE IMPRESIÓN K2`. Se llena en amarillo con sugeridos (salen del Consumo
   Estándar del producto). La talla L es la base.
2. En la talla M escribí `1.20` (el sugerido es `1.16`). Aparece la barra "cambio(s) sin guardar".
3. **Probá la protección**: apretá Escape y hacé clic fuera de la ventana (no se cierra). Cerrala con la X, volvé a
   abrirla: lo escrito sigue ahí.
4. Copiá una fila en Excel (varios números) y pegala en la primera celda: se reparte hacia la derecha.
   Con **Descartar** se quita sin guardar.
5. **Guardar cambios** (con la M en `1.20`).
6. Botones para probar: **Tallas de la receta**, **Etiquetas por talla** (muestra el costo antes y después; solo la
   etiqueta L tiene precio cargado).
7. **Copiar de otro desarrollo**: creá un desarrollo vacío (talla base L), abrí "Por talla" y copiá de
   `PRUEBA-RT-A-DES`. Con la casilla "Agregar también los insumos que falten" trae insumos, áreas, consumo base y
   tallas; sin ella solo llena las tallas de los insumos que coincidan (mismo código y área). No copia la mano de obra
   ni las liberaciones, y lo copiado por talla queda en amarillo.

## 2. Liberar tallas

- En A, **Liberar** la columna M → "Liberar talla". Queda verde y bloqueada.
- En A, **Liberar** la S (sin revisar su sugerido) → dice por qué no deja.
- En C, **Liberar** la L → no deja: no tiene papel de rollo.
- En D, **Liberar** la L → pide un motivo, por la diferencia contra el estándar.
- En A, **Dar por revisados** acepta de una vez los sugeridos que quedaron en amarillo.
- En A, pestaña **Receta (talla base)**: con la M liberada, el sistema rechaza cambiar la línea de papel K2; la del
  hilo sí la deja.

## 3. Ver que el rollo cambia solo cuando corresponde (en DigitalPRO)

1. **Impresión de OPs** → `26OP900001`. Con el interruptor apagado, la M de A muestra **11.6 yd** (estándar),
   aunque esté liberada. Total de la línea: 38.6 yd.
2. **Consumo Estándar** → **Receta vs Estándar** → "Usar las recetas liberadas en esta empresa" → Confirmar.
3. Volvé a la orden: la M muestra **12 yd** con la marca **receta**; las demás tallas siguen igual.
4. **Enviar** la línea. En **Gestión de Rollos**, el rollo de MP 8 baja esas yardas más el enguiamiento.
5. En la receta A, **Reabrir** la M (pide motivo): los envíos nuevos vuelven a estándar; lo ya enviado no cambia.
6. En **Receta vs Estándar**, "Volver a usar solo Consumo Estándar" es el freno de emergencia.

## 4. Con plantillas de Excel

Primero dejá los ejemplos como nuevos (el script de arriba vuelve a generar los dos archivos en
`docs/ejemplos-receta-talla/`). Después, en **Recetas por talla** → **Importar Excel**:

1. `2-importar-recetas-con-errores.xlsx`: marca un número inválido, un insumo que la receta no tiene y avisa que la
   talla base no se cambia desde la plantilla. **Cancelá** sin guardar.
2. `1-importar-recetas-correcto.xlsx`: 2 filas sin errores; muestra qué cambia en cada talla. **Guardar**.
3. Para una plantilla propia: **Exportar a Excel** (dentro de una receta) o **Exportar 100 pendientes**, editar las
   columnas de talla, poner `SI` en "Revisado" para darlos por revisados, e importar.

## 5. Prellenado en lote

**Recetas por talla** → **Prellenar sugeridos…** muestra cuántos valores crearía; **Cancelar** no escribe nada.
⚠️ Si confirmás, escribe sugeridos en **todas** las recetas de tu base local (no cambia costos ni rollos, pero el
script de ejemplos no lo deshace).

## Qué confirmar antes de aprobar

- ¿Está bien que, con una talla liberada, las líneas sin papel de rollo (hilo, bolsas) se sigan pudiendo editar?
- ¿Quién puede liberar tallas? De fábrica: administradores y editores de recetas. A cualquier otro rol se le da
  `recetas.talla.liberar` desde Roles.
- ¿Quién agrega la línea de papel de rollo a las recetas que no la tienen?
