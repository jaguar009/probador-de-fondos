# Probador de fondos

Herramienta local para previsualizar fondos UGC con un avatar público de Roblox. Requiere Node.js 22 o posterior.

En Windows, abre `Iniciar.cmd` o ejecuta `node server.mjs` desde esta carpeta. Entra a `http://127.0.0.1:8787`. El servidor escucha solo en la computadora donde lo ejecutas.

1. Busca por `@usuario` y espera a que cargue el avatar.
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

- **Mapa de recortes.** En el editor, el azul marca el perfil, el amarillo la tarjeta y el violeta el círculo. El selector de silueta superpone el avatar actual sobre el original para la vista elegida.
- **Texto.** Escribe una frase, elige fuente y color y modifica el tamaño o la curva. Puedes moverla con los deslizadores o arrastrando sobre la imagen. El ajuste para la miniatura centra un arco inicial. La vista principal muestra el texto con **Mi archivo** o **Ejemplo**.
- **Comparación A/B.** Carga el fondo A en el selector principal y el fondo B en el comparador. A incluye el texto editable y B muestra su imagen original, con el mismo avatar en ambos.
- **Varios avatares.** Añade hasta dos cuentas al avatar principal. Las tres se prueban con el fondo activo y los ajustes de la vista principal.
- **Exportación.** El JPG guarda el fondo A con el texto integrado, en 2560 × 1440 y sRGB. Si la imagen tiene otra proporción, aplica un recorte central a 16:9. La hoja PNG guarda el banner, la tarjeta, la miniatura de 105 px y la vista de la tienda.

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
