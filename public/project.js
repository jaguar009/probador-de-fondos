// A single local draft. Files are structured-cloned by IndexedDB and never leave the browser.
const $ = id => document.getElementById(id);

function draftDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('probador-estudio-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Base de datos ocupada'));
  });
}

function access(db, action, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', action === 'read' ? 'readonly' : 'readwrite');
    const store = tx.objectStore('drafts');
    const request = action === 'read' ? store.get('local') :
      action === 'clear' ? store.delete('local') : store.put(value, 'local');
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

export function setupProject(capture, apply) {
  const undo = $('undo');
  const redo = $('redo');
  const status = $('save-status');
  const mirrorStatus = () => { $('draft-info').textContent = status.textContent; };
  new MutationObserver(mirrorStatus).observe(status, { childList: true });
  const past = [];
  const future = [];
  let last, busy = true, pending = false, timer, db, revision = 0;
  const buttons = () => {
    undo.disabled = busy || !past.length;
    redo.disabled = busy || !future.length;
  };
  function save(value) {
    // Start the read/write transaction immediately, including on pagehide.
    const id = ++revision;
    access(db, value ? 'write' : 'clear', value).then(() => {
      if (!pending && id === revision) status.textContent = value ? 'Guardado en este navegador' : 'Borrador eliminado';
    }, () => {
      if (id === revision) status.textContent = 'Sin guardado local. Descarga tu trabajo.';
    });
  }
  function commit() {
    if (!pending || busy) return;
    clearTimeout(timer);
    pending = false;
    if (last) past.push(last);
    if (past.length > 30) past.shift();
    future.length = 0;
    last = capture();
    save(last);
    buttons();
  }
  function change() {
    if (busy) return;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(commit, 400);
    undo.disabled = false;
    redo.disabled = true;
    if (status.textContent !== 'Guardando…') status.textContent = 'Guardando…';
  }
  async function move(from, to) {
    if (busy) return;
    commit();
    if (!from.length) return;
    busy = true;
    $('workspace').inert = true;
    buttons();
    try {
      const next = from.at(-1);
      await apply(next);
      from.pop();
      to.push(last);
      last = next;
      save(last);
    } catch {
      status.textContent = 'No se pudo recuperar ese cambio.';
    } finally {
      $('workspace').inert = false;
      busy = false;
      buttons();
    }
  }
  undo.onclick = () => move(past, future);
  redo.onclick = () => move(future, past);
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.closest('input,textarea,[contenteditable]')) return;
    const key = event.key.toLowerCase();
    if (!['z', 'y'].includes(key)) return;
    event.preventDefault();
    (key === 'y' || event.shiftKey ? redo : undo).click();
  });
  window.addEventListener('pagehide', commit);
  document.addEventListener('visibilitychange', () => { if (document.hidden) commit(); });
  $('forget-draft').onclick = () => {
    if (busy || !confirm('¿Eliminar el borrador guardado en este navegador? El diseño seguirá abierto y se guardará de nuevo si lo editas.')) return;
    clearTimeout(timer);
    pending = false;
    last = capture();
    past.length = future.length = 0;
    buttons();
    save(null);
  };
  async function start() {
    buttons();
    try {
      db = await draftDB();
      db.onversionchange = () => db.close();
      const value = await access(db, 'read');
      if (value) {
        await apply(value, true);
        status.textContent = 'Borrador recuperado';
      }
    } catch {
      status.textContent = 'No se pudo abrir el borrador local.';
    } finally {
      last = capture();
      busy = false;
      buttons();
    }
  }
  return { change, commit, start };
}
