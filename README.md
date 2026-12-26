# Probador de fondos

[Abrir el probador](https://jaguar009.github.io/probador-de-fondos/) · [Ver FondoClub](https://jaguar009.github.io/probador-de-fondos/catalogo/)

Prueba fondos UGC con un avatar público de Roblox. Para ejecutar la herramienta localmente necesitas Node.js 22 o posterior.

En Windows, abre `Iniciar.cmd` o ejecuta `node server.mjs` desde esta carpeta. Entra a `http://127.0.0.1:8787`. El servidor escucha solo en la computadora donde lo ejecutas.

1. Busca por `@usuario` y espera a que cargue el avatar. **Favorito** lo guarda en el navegador. **Buscar** aprovecha la caché de 20 segundos y **Actualizar** fuerza una nueva consulta.
2. Selecciona o arrastra tu fondo. Se renderiza en el navegador y no se envía al servidor.
3. Alterna entre **Actual**, **Mi archivo** y **Sin fondo** para comparar las tres vistas. **Actual** usa la miniatura pública del fondo equipado hasta que cargues la imagen completa. Mientras no selecciones un archivo de diseño, verás la opción **Ejemplo**.
4. Usa las guías, los tamaños de pantalla y el control del aro cuando necesites evaluar el recorte.


## Publicar en GitHub Pages

GitHub Pages sirve la interfaz de `public/`. El Worker de Cloudflare ejecuta la misma búsqueda de avatares que el servidor local.

1. Ajusta `vars.PAGES_ORIGIN` en `wrangler.jsonc` al origen de tu sitio de Pages, sin ruta ni barra final.
2. Con una sesión activa de Cloudflare, ejecuta `npx wrangler@4 deploy` y copia el origen HTTPS del Worker.
3. En GitHub, configura `AVATAR_API_ORIGIN` como variable de repositorio en **Settings → Secrets and variables → Actions**. Usa el origen HTTPS del Worker sin ruta ni barra final.
4. En **Settings → Pages** selecciona **GitHub Actions**. El flujo **Publicar en GitHub Pages** se ejecuta al publicar cambios en `main` y se puede ejecutar manualmente.

## Fondo equipado en el perfil principal

Roblox suele ofrecer una miniatura de menor resolución y, para algunos fondos, recortada. Para usar la imagen completa en su resolución original, selecciona **Cargar fondo original** junto a **Ver perfil en Roblox**. El archivo queda guardado en este navegador para ese usuario y ese fondo equipado. Si ya lo cargaste en **Mi archivo**, el probador reconoce la imagen cuando puede compararla con una copia pública completa. También puedes elegir **Usar este archivo en Actual**. Con **Quitar original** vuelves a la imagen pública.

Si ya tienes el archivo del autor, úsalo directamente. Si el fondo se muestra en tu sesión habitual de Roblox, puedes intentar guardar la imagen que carga el perfil 2D. En las herramientas del navegador, inspecciona el fondo del banner y busca `background-image` en **Estilos calculados**. Abre la imagen en ese navegador y guárdala como archivo. En el probador carga únicamente el archivo de imagen. La captura de pantalla del banner ya lleva aplicado el recorte y normalmente incluye el avatar.

### Usar una captura como referencia del banner

1. Abre el perfil en Roblox en la vista 2D de escritorio y toma una captura del banner. También puedes usar una captura de la página completa.
2. En el probador, busca el mismo usuario y elige **Cargar captura del banner**. Delimita solo el banner dentro de la captura y confirma el recorte.
3. Selecciona **Actual** en escritorio con el avatar visible para ver esa referencia estática. Si exportas la hoja PNG con la referencia visible, la hoja incluye ese mismo banner.

La captura muestra el fondo, el encuadre y el avatar tal como estaban al tomarla. Si cambia su aspecto, reemplaza la referencia con una captura reciente. La captura solo sustituye al banner de escritorio; las demás vistas usan sus propias imágenes y recortes.

El probador guarda las referencias en el navegador de esta computadora y las asocia con el perfil y el fondo equipado. Las capturas quedan en ese navegador y el ZIP portátil se distribuye sin ellas.

## Herramientas de diseño

- **Editor.** El fondo A se encuadra en 16:9 antes de previsualizarlo. Usa el zoom y los deslizadores o activa **Mover fondo** y arrastra la imagen. El recorte inicial está centrado. La revisión del archivo da 20 puntos por cada comprobación superada (dimensiones, formato y peso, RGB sin alfa, sRGB y proporción). Es orientativa. La puntuación evalúa el original que seleccionaste.
- **Mapa de recortes.** Azul para el perfil, amarillo para la tarjeta, violeta para la miniatura y verde para la tienda. **Zona común** oscurece lo que queda fuera de alguna vista. Activa la silueta para detectar elementos que tapa el avatar.
- **Texto y capas.** Pulsa o arrastra en el mapa para ubicar el texto principal cuando **Mover fondo** esté desactivado. Puedes añadir hasta ocho capas de texto o imagen, cambiar su orden, posición, escala, sombra y opacidad. Las imágenes de las capas admiten hasta 8 MB por archivo y 24 MB en conjunto. El texto principal queda arriba.
- **Comparar.** Carga una segunda imagen en B. El deslizador y las columnas usan el mismo avatar. B lleva un recorte central a 16:9. A incorpora los cambios del editor.
- **Avatares.** Prueba hasta dos cuentas adicionales con el mismo fondo. En la vista principal, el icono de ampliar abre las cuatro vistas con zoom mediante botones, rueda o dos dedos.
- **Exportar.** El JPG guarda el fondo A a 2560 × 1440 en sRGB con las capas y el texto. La hoja PNG y el ZIP de cuatro imágenes reflejan el modo y el dispositivo activos.

### Guardado en el navegador

Se conserva un único borrador local en IndexedDB con los fondos A y B, encuadre, texto y capas. El avatar, la vista seleccionada y el historial de hasta 30 cambios son independientes del borrador. Deshacer y rehacer funcionan con los botones de la barra o con Ctrl+Z y Ctrl+Y fuera de los campos de texto. **Eliminar borrador local** borra la copia guardada. El diseño abierto se vuelve a guardar si lo editas. Los favoritos, el tema y las referencias del perfil se guardan por separado.

La navegación privada, la falta de espacio y borrar los datos del sitio pueden impedir recuperar el trabajo. Descarga tu diseño para conservar una copia.

### Pruebas y restauración

Ejecuta `npm ci`, `npx playwright install chromium`, `npm run check` y `npm test`. Las pruebas del navegador usan un servidor temporal con las respuestas de Roblox simuladas. El flujo de Pages ejecuta las pruebas antes del despliegue.

La rama [respaldo/pre-estudio-6fdb396](https://github.com/jaguar009/probador-de-fondos/tree/respaldo/pre-estudio-6fdb396) conserva la versión anterior a este editor, incluido el catálogo. Para restaurar exactamente esa versión, abre una rama nueva desde `main` con el directorio de trabajo limpio, desde la raíz del repositorio.

```sh
git fetch origin
git switch -c restaurar-probador origin/main
git restore --source=origin/respaldo/pre-estudio-6fdb396 --staged --worktree -- .
git diff --cached --stat
```

Comprueba los cambios antes de confirmar. La restauración completa también revierte cualquier cambio posterior del catálogo. Si solo quieres deshacer el editor, usa `git revert` con el identificador de su commit. Integra la restauración en `main` para que Pages la publique sin reescribir el historial.

## Conexión MCP (Model Context Protocol)

El Worker de Cloudflare (y el servidor local tras ejecutar `npm install`) expone un servidor MCP remoto sin estado mediante Streamable HTTP en `/mcp`:

- Producción: `https://probador-de-fondos-api.jaguar009.workers.dev/mcp`
- Local: `http://127.0.0.1:8787/mcp`

Herramientas disponibles:
- `lookup_roblox_avatar`: consulta miniaturas públicas, tipo de avatar (`R6`/`R15`), escalas, `bodyParts`, fondo equipado y el encuadre circular estimado.
- `compute_crop_layout`: calcula las zonas exactas de recorte para Perfil principal, Tarjeta de perfil, Miniatura circular y Tienda.
- `check_background_specs`: valida resolución, peso, formato y espacio de color según las reglas de Creator Hub.
- `build_preview_url`: construye la URL directa del probador para un `@usuario`.

Además expone el recurso `probador://specs/roblox-background` y el prompt `revisar-fondo-ugc`.

El ZIP portátil para Windows x64 incluye Node.js y se inicia con `Iniciar.cmd` después de extraer toda la carpeta.

El servidor consulta a Roblox para resolver el nombre de usuario y recuperar miniaturas públicas. Los archivos seleccionados se procesan en el navegador. La tarjeta simula un encuadre panorámico del perfil. En **Actual**, el círculo muestra la miniatura oficial de Roblox si está disponible. En **Mi archivo**, puedes revisar el recorte circular antes de subir el fondo. La vista de **Tienda de Roblox** simula el recorte cuadrado centrado en **Mi archivo**. En **Actual**, muestra la miniatura oficial de la ficha cuando Roblox la devuelve. El mapa y la exportación usan los mismos encuadres.

La comprobación del formato y las vistas sirven para preparar el archivo. La validación y moderación definitivas ocurren en Creator Hub. El visor 3D interactivo de Roblox usa otra proyección.

[Guía oficial de fondos](https://create.roblox.com/docs/es-es/avatar/backgrounds) · [Especificaciones de archivo](https://create.roblox.com/docs/es-es/avatar/backgrounds/specifications)
