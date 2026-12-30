import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../likes/worker.mjs';

const migration = readFileSync(new URL('../likes/migrations/0001_likes.sql', import.meta.url), 'utf8');
const first = 'a'.repeat(64), second = 'b'.repeat(64);
const id = '35c916018d', added = 'n-' + 'f'.repeat(32);
const origin = 'https://catalogo.example';

// Ejecutar los mismos lotes y triggers que en D1 sin credenciales ni tráfico de red.
function setup(t) {
  const db = new DatabaseSync(':memory:');
  db.exec(migration);
  t.after(() => db.close());
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        all: () => statement.all(),
        bind: (...args) => ({ all: () => statement.all(...args) }),
      };
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(statement => ({ results: statement.all() }));
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const allow = { limit: async () => ({ success: true }) };
  const env = {
    DB, PAGES_ORIGIN: origin, CATALOG_URL: origin + '/ids.json',
    REQUESTS: allow, WRITES: allow, ADDS: allow,
  };
  const cache = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  globalThis.caches = { default: {
    match: async url => cache.get(url)?.clone(),
    put: async (url, response) => cache.set(url, response),
  } };
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'caches', previous);
    else delete globalThis.caches;
  });
  const manifest = t.mock.method(globalThis, 'fetch', async () => Response.json([id, added]));
  const send = (path, body, headers = {}) => worker.fetch(new Request('https://likes.example/v1/' + path, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...headers },
    body: JSON.stringify(body),
  }), env);
  async function ok(path, body) {
    const response = await send(path, body);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
    return response.json();
  }
  const state = visitor => ok('state', { visitor });
  const vote = (visitor, liked, item = id) => ok('vote', { visitor, id: item, liked });
  return { db, env, send, vote, state, manifest };
}

test('Un voto por navegador, incluso con reintentos, y retirada independiente', async t => {
  const { db, vote, state } = setup(t);
  assert.deepEqual(await state(first), { counts: {}, mine: [] });
  const repeated = await Promise.all([vote(first, true), vote(first, true)]);
  for (const result of repeated) assert.deepEqual(result, { id, liked: true, count: 1 });
  assert.deepEqual(await state(second), { counts: { [id]: 1 }, mine: [] });
  assert.deepEqual(await vote(second, false), { id, liked: false, count: 1 });
  assert.deepEqual(await vote(second, true), { id, liked: true, count: 2 });
  assert.deepEqual(await state(first), { counts: { [id]: 2 }, mine: [id] });
  assert.deepEqual(await state(null), { counts: { [id]: 2 }, mine: [] });
  for (const row of db.prepare('SELECT visitor FROM votes').all()) {
    assert.ok(![first, second].includes(row.visitor));
  }
  assert.equal((await vote(first, false)).count, 1);
  assert.equal((await vote(first, false)).count, 1);
  assert.deepEqual(await state(second), { counts: { [id]: 1 }, mine: [id] });
  assert.equal((await vote(second, false)).count, 0);
  assert.deepEqual(await state(first), { counts: {}, mine: [] });
  assert.equal(db.prepare('SELECT count(*) AS n FROM votes').get().n, 0);
});

test('Acepta altas del índice de Pages y rechaza IDs ajenos aunque tengan formato válido', async t => {
  const { send, vote, state, manifest } = setup(t);
  assert.equal((await send('vote', { visitor: first, id: '1234567890', liked: true })).status, 404);
  await vote(first, true, added);
  await vote(second, true);
  const counts = { [id]: 1, [added]: 1 };
  assert.deepEqual(await state(first), { counts, mine: [added] });
  assert.deepEqual(await state(second), { counts, mine: [id] });
  assert.equal(manifest.mock.callCount(), 1);
  await vote(first, false, added);
  assert.deepEqual(await state(first), { counts: { [id]: 1 }, mine: [] });
});

test('Rechaza contadores enviados, datos inválidos y peticiones de otro origen', async t => {
  const { send, state, manifest } = setup(t);
  const valid = { visitor: first, id, liked: true };
  for (const patch of [
    { count: 99 }, { liked: 1 }, { liked: 'false' }, { visitor: null }, { visitor: first.slice(1) },
    { id: '../imagen' }, { id: [id] }, { id: '0'.repeat(300) },
  ]) assert.equal((await send('vote', { ...valid, ...patch })).status, 400);
  assert.equal((await send('vote', valid, { Origin: 'https://otro.example' })).status, 403);
  assert.equal((await send('vote', valid, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal(manifest.mock.callCount(), 0);
  assert.deepEqual(await state(first), { counts: {}, mine: [] });
});

test('Los límites de tráfico, escrituras y altas detienen la operación antes de votar', async t => {
  const { env, send, state, vote } = setup(t);
  for (const binding of ['REQUESTS', 'WRITES', 'ADDS']) {
    const previous = env[binding];
    env[binding] = { limit: async () => ({ success: false }) };
    const response = await send('vote', { visitor: first, id, liked: true });
    assert.equal(response.status, 429);
    env[binding] = previous;
  }
  assert.deepEqual(await state(first), { counts: {}, mine: [] });
  await vote(first, true);
  env.ADDS = { limit: async () => ({ success: false }) };
  assert.equal((await vote(first, false)).count, 0);
});
