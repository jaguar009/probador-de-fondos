import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { getAvatar, LookupError, readAvatarQuery } from './avatar-api.mjs';

const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 8787);
const publicDirectory = new URL('./public/', import.meta.url);
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/api-config.js', ['api-config.js', 'text/javascript; charset=utf-8']],
  ['/image-file.js', ['image-file.js', 'text/javascript; charset=utf-8']],
  ['/art-layout.js', ['art-layout.js', 'text/javascript; charset=utf-8']],
  ['/profile-reference.js', ['profile-reference.js', 'text/javascript; charset=utf-8']],
  ['/studio-tools.js', ['studio-tools.js', 'text/javascript; charset=utf-8']],
  ['/srgb.icc', ['srgb.icc', 'application/octet-stream']],
  ['/demo-background.jpg', ['demo-background.jpg', 'image/jpeg']],
]);

for (const module of ['workspace', 'comparison', 'viewer', 'previews-zip', 'crop', 'project', 'favorites', 'layers']) {
  staticFiles.set(`/${module}.js`, [`${module}.js`, 'text/javascript; charset=utf-8']);
}
for (const style of ['workspace', 'comparison', 'layers']) {
  staticFiles.set(`/${style}.css`, [`${style}.css`, 'text/css; charset=utf-8']);
}
for (const font of ['plus-jakarta-sans', 'montserrat']) {
  const path = `catalogo/recursos/${font}.woff2`;
  staticFiles.set('/' + path, [path, 'font/woff2']);
}

const responseCache = new Map();
const activeLookups = new Map();
const cacheLimit = 100;
const cacheDuration = 20_000;
function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

async function lookupAvatar(username, includeOfficial, refresh = false) {
  const key = `${username.toLowerCase()}:${includeOfficial}`;
  if (!refresh) {
    const cached = responseCache.get(key);
    if (cached?.expiresAt > Date.now()) return cached.value;
  }
  responseCache.delete(key);

  if (activeLookups.has(key)) return activeLookups.get(key);
  if (activeLookups.size >= 12) {
    throw new LookupError(503, 'lookup_busy', 'Hay varias búsquedas en curso. Intenta de nuevo en unos segundos.');
  }

  const lookup = getAvatar(username, includeOfficial).then(({ value, cacheable }) => {
    if (cacheable) {
      if (responseCache.size >= cacheLimit) responseCache.delete(responseCache.keys().next().value);
      responseCache.set(key, { value, expiresAt: Date.now() + cacheDuration });
    }
    return value;
  });
  activeLookups.set(key, lookup);

  try {
    return await lookup;
  } finally {
    activeLookups.delete(key);
  }
}

let localMcpHandlerPromise;
async function loadMcpHandler() {
  if (!localMcpHandlerPromise) {
    localMcpHandlerPromise = import('./mcp-server.mjs')
      .then(({ getProbadorMcpHandler }) => req => getProbadorMcpHandler(req.url)(req))
      .catch(error => {
        if (error?.code === 'ERR_MODULE_NOT_FOUND') return null;
        throw error;
      });
  }
  return localMcpHandlerPromise;
}

async function handleLocalMcp(request, response, url) {
  const mcpHandler = await loadMcpHandler();
  if (!mcpHandler) {
    sendJson(response, 501, {
      error: 'El endpoint MCP local requiere instalar dependencias con npm install.',
      code: 'mcp_unavailable',
    });
    return;
  }

  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) value.forEach(item => headers.append(key, item));
    else if (typeof value === 'string') headers.set(key, value);
  }
  const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(request.method ?? 'GET');
  const webRequest = new Request(url.href, {
    method: request.method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(request), duplex: 'half' } : {}),
  });
  const webResponse = await mcpHandler(webRequest);
  const responseHeaders = Object.fromEntries(webResponse.headers.entries());
  response.writeHead(webResponse.status, responseHeaders);
  if (webResponse.body && request.method !== 'HEAD') {
    const stream = Readable.fromWeb(webResponse.body);
    stream.on('error', () => {
      if (!response.destroyed) response.destroy();
    });
    stream.pipe(response);
  } else {
    response.end();
  }
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');

  const localPort = request.socket.localPort;
  if (![`${host}:${localPort}`, `localhost:${localPort}`].includes(request.headers.host?.toLowerCase())) {
    sendJson(response, 403, { error: 'Usa la dirección local mostrada en la terminal.' });
    return;
  }

  try {
    const origin = `http://${host}:${localPort}`;
    const url = new URL(request.url, origin);
    if (url.origin !== origin) {
      sendJson(response, 400, { error: 'Dirección no válida.' });
      return;
    }

    if (url.pathname === '/mcp') {
      await handleLocalMcp(request, response, url);
      return;
    }

    if (url.pathname === '/api/avatar') {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        sendJson(response, 405, { error: 'Esta ruta solo admite consultas GET.', code: 'method_not_allowed' });
        return;
      }
      const { username, includeOfficial, refresh } = readAvatarQuery(url);
      sendJson(response, 200, await lookupAvatar(username, includeOfficial, refresh));
      return;
    }

    const asset = staticFiles.get(url.pathname);
    if (!asset) {
      sendJson(response, 404, { error: 'No se encontró esa página.' });
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      sendJson(response, 405, { error: 'Esta ruta solo admite consultas GET y HEAD.' });
      return;
    }

    const [fileName, contentType] = asset;
    const content = await readFile(new URL(fileName, publicDirectory));
    response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': content.length });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (error instanceof LookupError) {
      sendJson(response, error.status, { error: error.message, code: error.code });
    } else if (error.code === 'ENOENT') {
      sendJson(response, 404, { error: 'No se encontró esa página.' });
    } else {
      sendJson(response, 500, { error: 'El servidor local encontró un error.', code: 'server_error' });
      console.error(error);
    }
  }
});

server.on('error', error => {
  console.error(`No se pudo abrir el servidor local (${error.code ?? error.message}).`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`Vista previa disponible en http://${host}:${server.address().port}`);
});
