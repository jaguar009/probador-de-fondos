const itemFormat = /^(?:[a-f0-9]{10}|n-[a-f0-9]{32})$/;
const visitorFormat = /^[a-f0-9]{64}$/;

// Nunca se almacena ni se devuelve la clave aleatoria del navegador.
async function digest(key) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}

async function readBody(request) {
  if (!request.body || Number(request.headers.get('content-length')) > 256) return null;
  let body = '';
  const decoder = new TextDecoder();
  let length = 0;
  for await (const chunk of request.body) {
    length += chunk.byteLength;
    if (length > 256) return null;
    body += decoder.decode(chunk, { stream: true });
  }
  try { return JSON.parse(body + decoder.decode()); } catch { return null; }
}

// Pages genera este índice al validar los recortes. Solo la URL configurada
// puede autorizar un alta. No se aceptan rutas ni contadores del cliente.
async function published(item, url) {
  const cache = caches.default;
  const cached = await cache.match(url);
  if (cached) return (await cached.json()).includes(item);
  const current = new URL(url);
  current.searchParams.set('minute', Math.floor(Date.now() / 60000));
  const response = await fetch(current, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('catalog');
  const ids = await response.json();
  if (!Array.isArray(ids) || !ids.length || !ids.every(id => typeof id === 'string' && itemFormat.test(id))) {
    throw new Error('catalog');
  }
  await cache.put(url, Response.json(ids, { headers: { 'Cache-Control': 'public, max-age=60' } }));
  return ids.includes(item);
}

export default {
  async fetch(request, env) {
    const headers = {
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': env.PAGES_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff',
    };
    const reply = (value, status = 200) => Response.json(value, { status, headers });
    const limited = () => reply({ error: 'rate_limit' }, 429);
    const { pathname, search } = new URL(request.url);
    if (search || !['/v1/state', '/v1/vote'].includes(pathname)) return reply({ error: 'route' }, 404);
    if (request.headers.get('Origin') !== env.PAGES_ORIGIN) return reply({ error: 'origin' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply({ error: 'method' }, 405);
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
      return reply({ error: 'format' }, 415);
    }
    try {
      const network = request.headers.get('CF-Connecting-IP') || 'local';
      if (!(await env.REQUESTS.limit({ key: network })).success) return limited();
      const body = await readBody(request);
      const write = pathname === '/v1/vote';
      const { visitor, id, liked } = body ?? {};
      const anonymousRead = !write && visitor === null;
      if ((!anonymousRead && (typeof visitor !== 'string' || !visitorFormat.test(visitor))) ||
          Object.keys(body).length !== (write ? 3 : 1) ||
          (write && (typeof id !== 'string' || !itemFormat.test(id) || typeof liked !== 'boolean'))) {
        return reply({ error: 'invalid' }, 400);
      }
      const db = env.DB;
      const key = anonymousRead ? null : await digest(visitor);
      if (!write) {
        const [snapshot, own] = await db.batch([
          db.prepare('SELECT totals FROM ranking WHERE id=1'),
          db.prepare('SELECT item FROM votes WHERE visitor=?').bind(key),
        ]);
        return reply({ counts: JSON.parse(snapshot.results[0].totals), mine: own.results.map(row => row.item) });
      }

      if (!(await env.WRITES.limit({ key: network })).success ||
          !(await env.WRITES.limit({ key })).success ||
          (liked && !(await env.ADDS.limit({ key: network + '/' + id })).success)) return limited();
      if (liked && !(await published(id, env.CATALOG_URL))) return reply({ error: 'unknown' }, 404);

      // Estado deseado, no incremento. Reintentar la misma petición es seguro.
      const sql = liked
        ? 'INSERT INTO votes(visitor,item) VALUES (?,?) ON CONFLICT DO NOTHING'
        : 'DELETE FROM votes WHERE visitor=? AND item=?';
      const [, result] = await db.batch([
        db.prepare(sql).bind(key, id),
        db.prepare('SELECT coalesce(json_extract(totals, ?), 0) AS total FROM ranking WHERE id=1')
          .bind('$."' + id + '"'),
      ]);
      return reply({ id, liked, count: result.results[0].total });
    } catch {
      console.error(JSON.stringify({ event: 'likes_unavailable', pathname }));
      return reply({ error: 'unavailable' }, 503);
    }
  },
};
