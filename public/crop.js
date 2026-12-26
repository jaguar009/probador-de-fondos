// Coordinates in the original image for a single, opaque 16:9 master.
export function sourceRect(width, height, { zoom = 100, x = 50, y = 50 } = {}) {
  const w = Math.min(width, height * 16 / 9) * 100 / zoom;
  const h = w * 9 / 16;
  return { x: (width - w) * x / 100, y: (height - h) * y / 100, w, h };
}

export function paintBase(canvas, source, crop) {
  const rect = sourceRect(source.naturalWidth, source.naturalHeight, crop);
  const ctx = canvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
  ctx.fillStyle = '#25272b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
  return ctx;
}

export function setupCrop(canvas, getSource, changed) {
  const $ = id => document.getElementById(id);
  const fields = Object.fromEntries(['zoom', 'x', 'y'].map(key => [key, $('crop-' + key)]));
  const read = () => Object.fromEntries(Object.entries(fields).map(([key, el]) => [key, el.valueAsNumber]));
  const set = crop => {
    for (const [key, field] of Object.entries(fields)) field.value = crop?.[key] ?? field.defaultValue;
  };
  function update() {
    const source = getSource();
    if (!source) return;
    const crop = read();
    const rect = sourceRect(source.naturalWidth, source.naturalHeight, crop);
    fields.x.disabled = source.naturalWidth - rect.w < .01;
    fields.y.disabled = source.naturalHeight - rect.h < .01;
    $('zoom-value').value = crop.zoom + '%';
    $('crop-note').textContent = fields.x.disabled && fields.y.disabled
      ? 'El JPG usará toda la imagen. Amplía para mover el fondo.'
      : 'El JPG usará el encuadre visible. Arrastra el fondo para ajustarlo.';
  }
  for (const field of Object.values(fields)) field.oninput = changed;
  $('crop-reset').onclick = () => { set(); changed(); };
  const mode = $('move-base');
  let drag;
  function selectMode() {
    canvas.classList.toggle('panning', mode.checked);
    canvas.setAttribute('aria-label', mode.checked ? 'Arrastra para ajustar el fondo' : 'Toca para situar el texto');
  }
  mode.onchange = selectMode;
  selectMode();
  canvas.addEventListener('pointerdown', event => {
    if (!mode.checked || event.button !== 0 || !getSource()) return;
    const source = getSource();
    const start = read();
    const r = sourceRect(source.naturalWidth, source.naturalHeight, start);
    const box = canvas.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start,
      dx: r.w / box.width * 100 / Math.max(.01, source.naturalWidth - r.w),
      dy: r.h / box.height * 100 / Math.max(.01, source.naturalHeight - r.h) };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    if (!fields.x.disabled) fields.x.value = drag.start.x - (event.clientX - drag.x) * drag.dx;
    if (!fields.y.disabled) fields.y.value = drag.start.y - (event.clientY - drag.y) * drag.dy;
    changed();
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  return { read, set, update, moving: () => mode.checked };
}
