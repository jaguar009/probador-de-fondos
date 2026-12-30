'use strict';
// El corazón conserva su clave privada fc-likes. No se envían favoritos ni datos de Roblox.
window.publicLikes = function ({ byId, toast, update }) {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const api = local ? 'http://127.0.0.1:8791' : 'https://fondoclub-likes.jaguar009.workers.dev';
  const storageKey = 'fc-public-visitor-v1';
  const pending = new Set();
  let visitor, counts = {}, mine = new Set(), ready = false, loading = false;
  let revision = 0, lastRead = 0, lastAction = Date.now();
  const count = id => counts[id] ?? 0;
  const button = id => '<button class="vote" type="button" data-vote="' + id + '" aria-label="Likes públicos">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' +
    '<path d="M7 10v11H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3Zm0 0c3-2 4.5-5 5-8 2.7 0 3.9 1.8 3.3 4.4L14.7 9H20a2 2 0 0 1 2 2.4l-1.7 7.3A3 3 0 0 1 17.4 21H7"/>' +
    '</svg><span>…</span></button>';

  function identify() {
    const saved = localStorage.getItem(storageKey);
    if (/^[0-9a-f]{64}$/.test(saved)) return saved;
    const random = crypto.getRandomValues(new Uint8Array(32));
    const key = Array.from(random, n => n.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(storageKey, key);
    return localStorage.getItem(storageKey);
  }

  async function post(path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(api + '/v1/' + path, {
        method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal,
      });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } finally { clearTimeout(timer); }
  }

  function sync(root = document, onlyId) {
    const selector = onlyId ? '[data-vote="' + onlyId + '"]' : '[data-vote]';
    for (const b of root.querySelectorAll(selector)) {
      const id = b.dataset.vote, active = mine.has(id), total = count(id);
      const action = active ? 'Quitar mi like' : 'Dar like';
      b.title = ready ? action + ' · Público' : loading ? 'Cargando likes' : 'Reintentar la conexión';
      b.setAttribute('aria-label', ready
        ? action + ' a ' + byId.get(id).title + ' · ' + total + (total === 1 ? ' like público' : ' likes públicos')
        : b.title);
      b.setAttribute('aria-busy', pending.has(id) || (!ready && loading));
      if (ready) b.setAttribute('aria-pressed', active);
      b.querySelector('span').textContent = ready ? total : loading ? '…' : '–';
      b.disabled = !ready && loading;
    }
  }

  async function refresh(force = false) {
    if (visitor === undefined || loading || pending.size || document.hidden || (!force && Date.now() - lastRead < 5000)) return;
    const snapshot = revision;
    loading = true;
    if (!ready) sync();
    try {
      const state = await post('state', { visitor });
      if (snapshot !== revision) return;
      counts = state.counts;
      mine = new Set(state.mine);
      lastRead = Date.now();
      ready = true;
      update();
    } catch {
      if (!ready) toast('No se pudieron cargar los likes. Toca el pulgar para reintentar.');
    } finally {
      loading = false;
      if (!ready) sync();
    }
  }

  function setVote(id, liked, total) {
    if (liked) mine.add(id);
    else mine.delete(id);
    counts[id] = total;
  }

  async function toggle(id) {
    if (!ready) return refresh(true);
    if (!visitor) return toast('Activa el almacenamiento del navegador para dar likes.');
    if (pending.has(id) || !byId.has(id)) return;
    const liked = !mine.has(id), previous = count(id);
    revision++;
    pending.add(id);
    setVote(id, liked, previous + (liked ? 1 : -1));
    sync(document, id);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const svg of document.querySelectorAll('[data-vote="' + id + '"] svg')) {
        svg.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.34) rotate(-16deg)' },
          { transform: 'scale(1)' }], { duration: 350, easing: 'ease-out' });
      }
    }
    let retry = false;
    try {
      const saved = await post('vote', { visitor, id, liked });
      setVote(id, saved.liked, saved.count);
    } catch (error) {
      setVote(id, !liked, previous);
      retry = error.message !== '429';
      toast(retry ? 'No se pudo confirmar tu voto. Inténtalo de nuevo.' : 'Has pulsado muchas veces. Prueba en un minuto.');
    } finally {
      pending.delete(id);
      update();
      if (retry) refresh(true);
    }
  }

  async function start() {
    try {
      visitor = navigator.locks ? await navigator.locks.request(storageKey, identify) : identify();
    } catch { visitor = null; }
    document.addEventListener('click', event => {
      const b = event.target.closest('[data-vote]');
      if (b) toggle(b.dataset.vote);
    });
    window.addEventListener('online', () => refresh(true));
    window.addEventListener('pageshow', event => { if (event.persisted) refresh(true); });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { lastAction = Date.now(); refresh(true); }
    });
    // Actualiza solo mientras se usa la página, sin una petición por tarjeta.
    for (const event of ['pointerdown', 'keydown', 'scroll']) {
      window.addEventListener(event, () => {
        if (Date.now() - lastAction > 90000) refresh();
        lastAction = Date.now();
      }, { passive: true });
    }
    setInterval(() => { if (Date.now() - lastAction < 90000) refresh(); }, 45000);
    await refresh();
  }
  return { count, button, start, refresh, sync };
};
