const CROP_RATIO = 970 / 300;
const MAX_PREVIEW_EDGE = 1000;
const MAX_FILE_BYTES = 20_000_000;
const DATABASE_NAME = 'roblox-background-preview-profile-references';
const STORE_NAME = 'captures';

let databasePromise;

function openDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          databasePromise = undefined;
        };
        resolve(database);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}

async function readWriteCapture(method, key, blob) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, method === 'get' ? 'readonly' : 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = method === 'put' ? store.put(blob, key) : store[method](key);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || request.error);
  });
}

export function accessProfileOriginal(method, key, file) {
  return readWriteCapture(method, `original:${key}`, file);
}

function limit(value, min, max) {
  return Math.max(min, Math.min(value, max));
}

async function decodeCapture(blob) {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { image, url, width: image.naturalWidth, height: image.naturalHeight };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function toPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('El navegador no pudo guardar el recorte.'));
    }, 'image/png');
  });
}

export function setupProfileReference({ onSave, onRemove }) {
  const element = name => document.getElementById('profile-reference-' + name);
  const fileInput = element('file');
  const editor = element('editor');
  const preview = element('preview');
  const xInput = element('x');
  const yInput = element('y');
  const widthInput = element('width');
  const heightOutput = element('height');
  const save = element('save');
  const cancel = element('cancel');
  const remove = element('remove');
  const status = element('status');
  const context = preview.getContext('2d');

  let accountKey = null;
  let accountVersion = 0;
  let editorVersion = 0;
  let bitmap;
  let rectangle;
  let reference = null;
  let pointer;

  function feedback(message, tone = '') {
    status.hidden = !message;
    status.textContent = message;
    status.dataset.tone = tone;
  }

  function releaseReference() {
    if (reference) URL.revokeObjectURL(reference.url);
    reference = null;
    remove.hidden = true;
  }

  function publishReference(next, restored) {
    releaseReference();
    reference = next;
    remove.hidden = false;
    onSave(next, { restored });
  }

  function closeEditor() {
    editorVersion++;
    bitmap?.close();
    bitmap = undefined;
    rectangle = undefined;
    pointer = undefined;
    editor.hidden = true;
    save.disabled = false;
    cancel.disabled = false;
    preview.width = 1;
    preview.height = 1;
  }

  function restartFeedback() {
    feedback(reference ? 'Captura guardada.' : '');
  }

  function updateCrop(width, x, y) {
    const maxWidth = Math.min(bitmap.width, Math.floor(bitmap.height * CROP_RATIO));
    width = limit(Math.round(width), 4, maxWidth);
    const height = Math.round(width / CROP_RATIO);
    rectangle = {
      width,
      height,
      x: limit(Math.round(x), 0, bitmap.width - width),
      y: limit(Math.round(y), 0, bitmap.height - height),
    };
    xInput.max = bitmap.width - width;
    yInput.max = bitmap.height - height;
    widthInput.max = maxWidth;
    xInput.value = rectangle.x;
    yInput.value = rectangle.y;
    widthInput.value = width;
    heightOutput.value = String(height);

    const scaleX = preview.width / bitmap.width;
    const scaleY = preview.height / bitmap.height;
    const left = rectangle.x * scaleX;
    const top = rectangle.y * scaleY;
    const right = (rectangle.x + width) * scaleX;
    const bottom = (rectangle.y + height) * scaleY;

    context.clearRect(0, 0, preview.width, preview.height);
    context.drawImage(bitmap, 0, 0, preview.width, preview.height);
    context.fillStyle = 'rgba(0, 0, 0, .58)';
    context.fillRect(0, 0, preview.width, top);
    context.fillRect(0, bottom, preview.width, preview.height - bottom);
    context.fillRect(0, top, left, bottom - top);
    context.fillRect(right, top, preview.width - right, bottom - top);
    context.strokeStyle = '#d6f48d';
    context.lineWidth = 2;
    context.strokeRect(left, top, right - left, bottom - top);
  }

  function updateFromInputs() {
    if (!rectangle) return;
    updateCrop(
      Number.isFinite(widthInput.valueAsNumber) ? widthInput.valueAsNumber : rectangle.width,
      Number.isFinite(xInput.valueAsNumber) ? xInput.valueAsNumber : rectangle.x,
      Number.isFinite(yInput.valueAsNumber) ? yInput.valueAsNumber : rectangle.y,
    );
  }

  function sourcePoint(event) {
    const bounds = preview.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * bitmap.width / bounds.width,
      y: (event.clientY - bounds.top) * bitmap.height / bounds.height,
    };
  }

  async function selectFile(file) {
    if (!file || !accountKey) return;
    closeEditor();
    const version = editorVersion;
    if (file.size > MAX_FILE_BYTES) {
      feedback('La captura debe pesar 20 MB o menos.', 'error');
      return;
    }
    feedback('Abriendo la captura…');
    try {
      const candidate = await createImageBitmap(file);
      if (version !== editorVersion) {
        candidate.close();
        return;
      }
      if (candidate.width < 4 || candidate.height < 2) {
        candidate.close();
        throw new Error('La captura es demasiado pequeña para recortarla.');
      }
      bitmap = candidate;
      const scale = Math.min(1, MAX_PREVIEW_EDGE / Math.max(bitmap.width, bitmap.height));
      preview.width = Math.max(1, Math.round(bitmap.width * scale));
      preview.height = Math.max(1, Math.round(bitmap.height * scale));
      const maxWidth = Math.min(bitmap.width, Math.floor(bitmap.height * CROP_RATIO));
      const fillsFrame = Math.abs(bitmap.width - bitmap.height * CROP_RATIO) <= 1;
      const width = fillsFrame ? maxWidth : Math.min(970, maxWidth);
      const height = Math.round(width / CROP_RATIO);
      updateCrop(width, (bitmap.width - width) / 2, (bitmap.height - height) / 2);
      editor.hidden = false;
      feedback('Arrastra el recorte o ajusta sus coordenadas.');
    } catch (error) {
      if (version === editorVersion) {
        closeEditor();
        feedback(error instanceof DOMException ? 'No se pudo abrir la imagen de la captura.' : error.message, 'error');
      }
    }
  }

  async function saveCrop() {
    if (!bitmap || !accountKey || save.disabled) return;
    updateFromInputs();
    const { x, y, width, height } = rectangle;
    const key = accountKey;
    const account = ++accountVersion;
    const version = editorVersion;
    const stillCurrent = () => account === accountVersion && version === editorVersion;
    save.disabled = true;
    cancel.disabled = true;
    feedback('Guardando la captura…');

    try {
      const crop = document.createElement('canvas');
      crop.width = width;
      crop.height = height;
      crop.getContext('2d').drawImage(bitmap, x, y, width, height, 0, 0, width, height);
      const blob = await toPng(crop);
      if (!stillCurrent()) return;
      const saved = await decodeCapture(blob);
      if (!stillCurrent()) {
        URL.revokeObjectURL(saved.url);
        return;
      }

      let persisted = true;
      try {
        await readWriteCapture('put', key, blob);
      } catch {
        persisted = false;
      }
      if (!stillCurrent()) {
        URL.revokeObjectURL(saved.url);
        return;
      }

      closeEditor();
      publishReference(saved, false);
      feedback(persisted ? 'Captura guardada.' : 'Captura aplicada. El navegador no pudo conservarla al cerrar.', persisted ? 'success' : 'warning');
    } catch {
      if (stillCurrent()) {
        save.disabled = false;
        cancel.disabled = false;
        feedback('No se pudo guardar el recorte de la captura.', 'error');
      }
    }
  }

  async function setKey(key) {
    key = key || null;
    if (key === accountKey) return;
    const version = ++accountVersion;
    accountKey = key;
    closeEditor();
    const hadReference = Boolean(reference);
    releaseReference();
    if (hadReference) onRemove?.();
    fileInput.disabled = !key;
    feedback('');
    if (!key) return;

    try {
      const stored = await readWriteCapture('get', key);
      if (!stored || version !== accountVersion) return;
      const restored = await decodeCapture(stored);
      if (version !== accountVersion) URL.revokeObjectURL(restored.url);
      else {
        publishReference(restored, true);
        if (!bitmap) restartFeedback();
      }
    } catch {
      if (version === accountVersion && !bitmap) {
        feedback('No se pudo recuperar la captura guardada.', 'warning');
      }
    }
  }

  async function clear() {
    if (!accountKey) return;
    const key = accountKey;
    const version = ++accountVersion;
    closeEditor();
    releaseReference();
    onRemove?.();
    feedback('');
    try {
      await readWriteCapture('delete', key);
    } catch {
      if (version === accountVersion) feedback('No se pudo borrar la copia guardada en este navegador.', 'warning');
    }
  }

  widthInput.min = 4;
  fileInput.disabled = true;
  remove.hidden = true;
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    void selectFile(file);
  });
  for (const input of [xInput, yInput, widthInput]) {
    input.addEventListener('change', updateFromInputs);
  }
  preview.addEventListener('pointerdown', event => {
    if (!bitmap || save.disabled || event.button !== 0 || pointer) return;
    event.preventDefault();
    const point = sourcePoint(event);
    const inside = point.x >= rectangle.x && point.x <= rectangle.x + rectangle.width
      && point.y >= rectangle.y && point.y <= rectangle.y + rectangle.height;
    pointer = {
      id: event.pointerId,
      x: inside ? point.x - rectangle.x : rectangle.width / 2,
      y: inside ? point.y - rectangle.y : rectangle.height / 2,
    };
    preview.setPointerCapture(event.pointerId);
    updateCrop(rectangle.width, point.x - pointer.x, point.y - pointer.y);
  });
  preview.addEventListener('pointermove', event => {
    if (!bitmap || pointer?.id !== event.pointerId) return;
    const point = sourcePoint(event);
    updateCrop(rectangle.width, point.x - pointer.x, point.y - pointer.y);
  });
  preview.addEventListener('lostpointercapture', () => { pointer = undefined; });
  cancel.addEventListener('click', () => {
    closeEditor();
    restartFeedback();
  });
  save.addEventListener('click', () => { void saveCrop(); });
  remove.addEventListener('click', () => { void clear(); });

  return { setKey, get: () => reference, clear };
}
