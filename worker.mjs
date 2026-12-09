import { getAvatar, LookupError, readAvatarQuery } from './avatar-api.mjs';
import { getProbadorMcpHandler } from './mcp-server.mjs';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/mcp') {
      const mcpHandler = getProbadorMcpHandler(request.url, env.PAGES_ORIGIN);
      return mcpHandler(request, env, ctx);
    }

    const headers = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    const origin = request.headers.get('Origin');
    if (origin && origin !== env.PAGES_ORIGIN) {
      return Response.json({ error: 'Origen no permitido.' }, { status: 403, headers });
    }
    if (env.PAGES_ORIGIN) headers['Access-Control-Allow-Origin'] = env.PAGES_ORIGIN;
    headers.Vary = 'Origin';

    if (url.pathname !== '/api/avatar') {
      return Response.json({ error: 'No se encontró esa página.' }, { status: 404, headers });
    }
    if (request.method !== 'GET') {
      headers.Allow = 'GET';
      return Response.json({ error: 'Esta ruta solo admite consultas GET.' }, { status: 405, headers });
    }

    try {
      const { username, includeOfficial, refresh } = readAvatarQuery(url);
      const cacheUrl = new URL(url.pathname, url.origin);
      cacheUrl.search = new URLSearchParams({
        username: username.toLowerCase(),
        includeOfficial: includeOfficial ? '1' : '0',
      });
      // Store the body independently of the requesting origin.
      const cache = caches.default;
      if (!refresh) {
        const cached = await cache.match(cacheUrl.href);
        if (cached) return new Response(cached.body, {
          headers: { ...headers, 'Content-Type': 'application/json' },
        });
      }

      const { value, cacheable } = await getAvatar(username, includeOfficial);
      if (cacheable) {
        const entry = Response.json(value, { headers: { 'Cache-Control': 'public, max-age=20' } });
        ctx.waitUntil(cache.put(cacheUrl.href, entry));
      }
      return Response.json(value, { headers });
    } catch (error) {
      if (error instanceof LookupError) {
        return Response.json({ error: error.message, code: error.code }, { status: error.status, headers });
      }
      console.error(JSON.stringify({
        message: 'avatar api error',
        error: error instanceof Error ? error.message : String(error),
      }));
      return Response.json({ error: 'El servicio de avatares encontró un error.', code: 'server_error' }, {
        status: 500,
        headers,
      });
    }
  },
};
