import { inspectBackground } from './image-file.js';

const MAX_LAYERS = 8;
const MAX_IMAGE_BYTES = 8_000_000;
const MAX_PROJECT_BYTES = 24_000_000;
const fonts = {
  sans: '"Trebuchet MS", sans-serif',
  serif: 'Georgia, serif',
  mono: 'Consolas, monospace',
  script: '"Segoe Print", cursive',
};
const sliders = [
  ['x', 'Horizontal', 0, 100],
  ['y', 'Vertical', 0, 100],
  ['scale', 'Escala', 5, 300],
  ['opacity', 'Opacidad', 0, 100],
];

async function openImage(file, otherLayers) {
  if (!(file instanceof File) || !file.size) throw new Error('Elige una imagen que no esté vacía.');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Cada imagen de capa puede pesar hasta 8 MB.');
  const bytes = otherLayers.reduce((sum, item) => sum + (item.file?.size || 0), file.size);
  if (bytes > MAX_PROJECT_BYTES) throw new Error('Las imágenes de las capas pueden sumar hasta 24 MB.');

  const { image, url } = await inspectBackground(file, { profileImage: true });
  try {
    // Keep a single still frame, including transparency. Never store a live URL in a project.
    const factor = Math.min(1, 2560 / image.naturalWidth, 1440 / image.naturalHeight);
    const bitmap = document.createElement('canvas');
    bitmap.width = Math.max(1, Math.round(image.naturalWidth * factor));
    bitmap.height = Math.max(1, Math.round(image.naturalHeight * factor));
    bitmap.getContext('2d').drawImage(image, 0, 0, bitmap.width, bitmap.height);
    return bitmap;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawLayer(ctx, width, height, layer) {
  if (!layer.visible || !layer.opacity) return;
  const scale = layer.scale / 100;
  ctx.save();
  ctx.globalAlpha *= layer.opacity / 100;
  ctx.translate(width * layer.x / 100, height * layer.y / 100);
  if (layer.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,.8)';
    ctx.shadowBlur = width * .005;
    ctx.shadowOffsetY = height * .004;
  }
  if (layer.type === 'image') {
    const { bitmap } = layer;
    const factor = Math.min(width * .34 / bitmap.width, height * .5 / bitmap.height) * scale;
    const w = bitmap.width * factor;
    const h = bitmap.height * factor;
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  } else {
    ctx.font = `bold ${width * .04 * scale}px ${fonts[layer.font] || fonts.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = layer.color;
    ctx.fillText(layer.text, 0, 0);
  }
  ctx.restore();
}

export function setupLayers(container, onChange) {
  container.innerHTML = `
    <div class="layer-header"><strong>Capas adicionales</strong><span id="layer-count"></span></div>
    <div class="layer-pair">
      <button class="secondary" id="layer-add-text" type="button" aria-label="Añadir capa de texto">+ Texto</button>
      <button class="secondary" id="layer-add-image" type="button" aria-label="Añadir capa de imagen" title="PNG, JPG o WebP de hasta 8 MB">+ Imagen</button>
      <input id="layer-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
    </div>
    <p class="feedback" id="layer-status" role="status"></p>
    <fieldset class="layer-editor" hidden>
      <label>Capa activa<select id="layer-select"></select></label>
      <div class="layer-actions">
        <button type="button" id="layer-up" class="secondary" aria-label="Adelantar capa" title="Adelantar capa">↑</button>
        <button type="button" id="layer-down" class="secondary" aria-label="Atrasar capa" title="Atrasar capa">↓</button>
        <button type="button" id="layer-visibility" class="secondary"></button>
        <button type="button" id="layer-remove" class="text-button" aria-label="Eliminar capa">Eliminar</button>
      </div>
      <div id="layer-typography">
        <label>Texto de la capa<input type="text" id="layer-text" maxlength="90" placeholder="Escribe una frase"></label>
        <div class="editor-pair">
          <label>Fuente<select id="layer-font">
            <option value="sans">Redondeada</option>
            <option value="serif">Serif clásica</option>
            <option value="mono">Monoespaciada</option>
            <option value="script">Manuscrita</option>
          </select></label>
          <label>Color<input type="color" id="layer-color"></label>
        </div>
      </div>
      <div class="layer-pair">
        ${sliders.map(([key, name, min, max]) => `
          <div>
            <label for="layer-${key}">${name}</label>
            <output for="layer-${key}" id="layer-${key}-value"></output>
            <input type="range" id="layer-${key}" min="${min}" max="${max}">
          </div>`).join('')}
      </div>
      <label class="layer-effect"><input id="layer-shadow" type="checkbox">Sombra suave</label>
    </fieldset>`;

  const get = id => container.querySelector('#layer-' + id);
  const editor = container.querySelector('.layer-editor');
  const select = get('select');
  const status = get('status');
  const fileInput = get('file');
  let layers = [];
  let active = -1;
  let revision = 0;

  function message(text, tone = '') {
    status.textContent = text;
    status.dataset.tone = tone;
    status.hidden = !text;
  }

  function label(layer, index) {
    const name = layer.type === 'text' ? layer.text.trim() || 'Texto' : layer.file.name;
    return `${index + 1} · ${layer.visible ? '' : '(Oculta) '}${name}`;
  }

  function refresh(busy = false) {
    const layer = layers[active];
    editor.hidden = !layer;
    editor.disabled = busy;
    get('count').textContent = `${layers.length} / ${MAX_LAYERS}`;
    get('add-image').disabled = get('add-text').disabled = busy || layers.length >= MAX_LAYERS;
    message(busy ? 'Preparando imágenes…' : layer ? '' : 'Añade texto o un logotipo de hasta 8 MB.');
    select.replaceChildren();
    if (!layer) return;
    // The first option is closest to the viewer. The canvas draws back to front.
    layers.forEach((item, index) => select.prepend(new Option(label(item, index), String(index))));
    select.value = String(active);
    get('up').disabled = active === layers.length - 1;
    get('down').disabled = active === 0;
    get('visibility').textContent = layer.visible ? 'Ocultar' : 'Mostrar';
    get('typography').hidden = layer.type !== 'text';
    if (layer.type === 'text') {
      for (const key of ['text', 'color', 'font']) get(key).value = layer[key];
    }
    get('shadow').checked = layer.shadow;
    for (const [key] of sliders) {
      get(key).value = layer[key];
      get(key + '-value').value = layer[key] + '%';
    }
  }

  function changed() {
    refresh();
    onChange();
  }

  function add(content) {
    active = layers.length;
    layers.push({ x: 50, y: 50, opacity: 100, scale: 100, visible: true, shadow: false, ...content });
    changed();
  }

  get('add-text').addEventListener('click', () => {
    add({ type: 'text', text: 'Tu texto', color: '#ffffff', font: 'sans' });
    get('text').focus();
    get('text').select();
  });
  get('add-image').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const [file] = fileInput.files;
    fileInput.value = '';
    if (!file || layers.length >= MAX_LAYERS) return;
    const id = ++revision;
    refresh(true);
    try {
      const bitmap = await openImage(file, layers);
      if (id !== revision) return;
      add({ type: 'image', file, bitmap });
      select.focus({ preventScroll: true });
    } catch (error) {
      if (id !== revision) return;
      refresh();
      message(error.message, 'error');
    }
  });
  select.addEventListener('change', () => {
    active = Number(select.value);
    refresh();
  });

  for (const key of ['text', 'color', 'font', 'shadow', ...sliders.map(([name]) => name)]) {
    const input = get(key);
    input.addEventListener('input', () => {
      const layer = layers[active];
      if (!layer) return;
      if (input.type === 'range') {
        layer[key] = input.valueAsNumber;
        get(key + '-value').value = input.value + '%';
      } else {
        layer[key] = key === 'shadow' ? input.checked : input.value;
        if (key === 'text') select.selectedOptions[0].text = label(layer, active);
      }
      onChange();
    });
  }

  for (const [key, delta] of [['up', 1], ['down', -1]]) {
    get(key).addEventListener('click', () => {
      const next = active + delta;
      if (!layers[next]) return;
      [layers[next], layers[active]] = [layers[active], layers[next]];
      active = next;
      changed();
    });
  }
  get('visibility').addEventListener('click', () => {
    layers[active].visible = !layers[active].visible;
    changed();
  });
  get('remove').addEventListener('click', () => {
    layers.splice(active, 1);
    active = Math.min(active, layers.length - 1);
    changed();
    (active < 0 ? get('add-text') : select).focus({ preventScroll: true });
  });

  async function restore(saved = []) {
    const id = ++revision;
    const restored = [];
    try {
      if (!Array.isArray(saved) || saved.length > MAX_LAYERS) throw new Error('La lista de capas no es válida.');
      for (const item of saved) {
        const layer = { ...item };
        if (layer.type === 'image') {
          const cached = layers.find(entry => entry.file === layer.file);
          if (!cached) refresh(true);
          layer.bitmap = cached?.bitmap ?? await openImage(layer.file, restored);
          if (id !== revision) return;
        } else if (layer.type !== 'text' || typeof layer.text !== 'string') {
          throw new Error('Hay una capa desconocida en el proyecto.');
        }
        restored.push(layer);
      }
      layers = restored;
      active = Math.min(active < 0 ? layers.length - 1 : active, layers.length - 1);
      refresh();
    } catch (error) {
      if (id !== revision) return;
      refresh();
      message(error.message, 'error');
      throw error;
    }
  }

  refresh();
  return {
    get hasVisible() {
      return layers.some(layer => layer.visible && layer.opacity && (layer.type === 'image' || layer.text.trim()));
    },
    draw(ctx, width, height) {
      for (const layer of layers) drawLayer(ctx, width, height, layer);
    },
    snapshot() {
      return layers.map(({ bitmap, ...settings }) => settings);
    },
    restore,
    clear() {
      revision++;
      layers = [];
      active = -1;
      refresh();
    },
  };
}
