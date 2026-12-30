# Likes públicos de FondoClub

El Worker `fondoclub-likes` usa su propia base D1. Los despliegues de GitHub Pages mantienen el índice de fondos permitidos en `catalogo/ids.json`. El Worker lo consulta al dar un like y lo conserva en caché hasta un minuto. La retirada sigue disponible aunque el índice no responda.

Cada navegador guarda una clave aleatoria en `fc-public-visitor-v1`. D1 guarda su hash SHA-256 junto al identificador del fondo. El corazón privado continúa en `fc-likes`. Los usuarios de Roblox y los favoritos no forman parte de las peticiones de votos.

- `POST /v1/state` recibe `visitor` y devuelve los totales públicos y los IDs votados con esa clave. Con `visitor: null` devuelve solo los totales. Los IDs sin entrada tienen cero likes.
- `POST /v1/vote` recibe `visitor`, `id` y el booleano `liked`. La clave primaria y los triggers actualizan los totales solo cuando se añade o quita una fila. El desempate sigue la selección del catálogo.
- Los límites de Cloudflare regulan las peticiones por IP, los cambios por IP y por navegador, y las altas por IP y fondo. La IP no se guarda en D1. Son límites aproximados por ubicación de Cloudflare. Borrar los datos del sitio o usar otro navegador crea otra identidad.

## Desarrollo

Desde la raíz del repositorio, ejecuta `node preparar-catalogo.mjs` y `npx wrangler@4 d1 migrations apply DB -c likes/wrangler.jsonc --local`. Sirve el directorio `public/` en `http://127.0.0.1:8790` y ejecuta el Worker local en otra terminal.

```sh
npx wrangler@4 dev -c likes/wrangler.jsonc --local --port 8791 --var PAGES_ORIGIN:http://127.0.0.1:8790 --var CATALOG_URL:http://127.0.0.1:8790/catalogo/ids.json
```

Abre `http://127.0.0.1:8790/catalogo/`. Las pruebas de `node --test tests/likes.test.mjs` usan SQLite en memoria.

## Publicación del Worker

Solo los cambios del backend requieren ejecutar estos comandos desde la raíz. Las altas del catálogo se publican por GitHub Pages.

```sh
npx wrangler@4 deploy -c likes/wrangler.jsonc --dry-run
npx wrangler@4 d1 migrations apply DB -c likes/wrangler.jsonc --remote
npx wrangler@4 deploy -c likes/wrangler.jsonc
```
