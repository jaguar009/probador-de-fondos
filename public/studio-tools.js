import { renderSwipe } from './comparison.js';
import { exportViews } from './previews-zip.js';
import { setupLayers } from './layers.js';
import { setupProject } from './project.js';
import { setupCrop, paintBase } from './crop.js';
import { setupViewer } from './viewer.js';
import { inspectBackground } from './image-file.js';
import { cropWindow, drawLettering, drawScene, drawSourceMap, viewHeight, views } from './art-layout.js';

function element(id) {
  return document.getElementById(id);
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('El navegador no pudo generar el archivo.'));
    }, type, quality);
  });
}

async function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function addSrgbProfile(jpeg) {
  const response = await fetch(new URL('./srgb.icc', import.meta.url));
  if (!response.ok) throw new Error('No se pudo incorporar el perfil de color sRGB.');
  const profile = await response.arrayBuffer();
  const marker = new Uint8Array(18);
  const length = profile.byteLength + 16;
  marker.set([0xff, 0xe2, length >> 8, length & 255], 0);
  const signature = new TextEncoder().encode('ICC_PROFILE\0');
  marker.set(signature, 4);
  marker.set([1, 1], 16);
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const segments = [jpeg.slice(0, 2), marker, profile];
  let offset = 2;
  // Some browsers already embed an ICC profile. Replace it to avoid duplicate APP2 chunks.
  while (bytes[offset] === 0xff && bytes[offset + 1] !== 0xda) {
    const length = bytes[offset + 2] * 256 + bytes[offset + 3];
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length || !Number.isFinite(end)) break;
    const isProfile = bytes[offset + 1] === 0xe2 && length >= 16
      && signature.every((byte, index) => bytes[offset + 4 + index] === byte);
    if (!isProfile) segments.push(jpeg.slice(offset, end));
    offset = end;
  }
  segments.push(jpeg.slice(offset));
  return new Blob(segments, { type: 'image/jpeg' });
}

function previewTile(view, source, avatar, state, text, existing) {
  const tile = existing || document.createElement('figure');
  const canvas = existing?.querySelector('canvas') || document.createElement('canvas');
  if (!existing) {
    tile.className = `design-tile design-tile-${view.id}`;
    const caption = document.createElement('figcaption');
    caption.textContent = view.name;
    canvas.setAttribute('aria-label', view.name);
    tile.append(caption, canvas);
  }
  const width = view.id === 'circle' ? 210 : view.id === 'marketplace' ? 420 : 680;
  const height = Math.round(viewHeight(view.id, state.device, width));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  } else {
    canvas.getContext('2d').clearRect(0, 0, width, height);
  }
  drawScene(canvas.getContext('2d'), view.id, state.device, 0, 0, canvas.width, canvas.height, source, avatar, state, text);
  return tile;
}

function setStatus(target, message, tone = '') {
  target.textContent = message;
  target.dataset.tone = tone;
}

export function setupStudio(getState, fetchAvatar, restoreFile) {
  const inputs = Object.fromEntries(['text', 'font', 'color', 'size', 'curve', 'x', 'y'].map(key => [key, element(`design-${key}`)]));
  const overlayCopies = Array.from(document.querySelectorAll('.art-layer'), layer => {
    const canvas = document.createElement('canvas');
    canvas.className = 'lettering-layer';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.hidden = true;
    layer.append(canvas);
    return canvas;
  });
  const sections = ['text-tools', 'compare-tools', 'avatar-tools'].map(element);
  const master = document.createElement('canvas');
  master.width = 2560;
  master.height = 1440;
  let lastSource, dirty = true, overlayDirty = true;
  const sourceMap = element('source-map');
  const sample = new Image();
  let candidate;
  let selection = 0;
  let repaint;
  let avatarPending = false;
  let extras = [];

  function textSettings() {
    return {
      value: inputs.text.value,
      font: inputs.font.value,
      color: inputs.color.value,
      size: inputs.size.valueAsNumber,
      curve: inputs.curve.valueAsNumber,
      x: inputs.x.valueAsNumber,
      y: inputs.y.valueAsNumber,
    };
  }

  const raw = () => getState().local?.image || (sample.naturalWidth ? sample : null);
  const crop = setupCrop(sourceMap, raw, edited);
  const layers = setupLayers(element('layer-tools'), edited);
  const project = setupProject(() => ({
    file: getState().local?.file, text: textSettings(), crop: crop.read(), layers: layers.snapshot(),
    comparison: candidate?.file,
  }), async data => {
    if (data.file !== getState().local?.file) await restoreFile(data.file);
    if (data.comparison !== candidate?.file) await loadCandidate(data.comparison, true);
    await layers.restore(data.layers);
    crop.set(data.crop);
    for (const [key, field] of Object.entries(inputs)) field.value = data.text[key === 'text' ? 'value' : key];
    dirty = true;
    update();
  });

  function edited() {
    dirty = true;
    update();
    project.change();
  }

  // Reuse the very same flattened, colour-managed frame for every preview and download.
  function artwork() {
    const source = raw();
    if (!source) return null;
    if (dirty || source !== lastSource) {
      const ctx = paintBase(master, source, crop.read());
      layers.draw(ctx, master.width, master.height);
      drawLettering(ctx, master.width, master.height, textSettings());
      dirty = false;
      overlayDirty = true;
      lastSource = source;
    }
    return master;
  }

  function renderOverlay(state, source) {
    for (const layer of overlayCopies) {
      layer.hidden = !source || state.mode !== 'file';
      if (!source || !overlayDirty) continue;
      const width = layer.closest('.profile-scene') ? 1920 : layer.closest('.portrait') ? 640 : 1280;
      if (layer.width !== width) {
        layer.width = width;
        layer.height = width * 9 / 16;
      }
      layer.getContext('2d').drawImage(source, 0, 0, layer.width, layer.height);
    }
    if (source) overlayDirty = false;
  }

  function visibleArtwork(state) {
    if (state.mode === 'equipped') return state.equippedSource;
    if (state.mode === 'file') return artwork();
    return null;
  }

  function fillAvatarGrid(state, source, text) {
    const container = element('avatar-comparison');
    extras = extras.filter(item => item.id !== state.avatar?.id);
    const avatars = [state.avatar, ...extras].filter(Boolean);
    container.replaceChildren();
    for (const avatar of avatars) {
      const column = document.createElement('article');
      column.className = 'avatar-column';
      const heading = document.createElement('h3');
      heading.textContent = `@${avatar.username}`;
      column.append(heading);
      if (avatar.id !== state.avatar?.id) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'text-button';
        remove.textContent = `Quitar @${avatar.username}`;
        remove.addEventListener('click', () => {
          extras = extras.filter(item => item.id !== avatar.id);
          setStatus(element('avatar-compare-status'), 'Avatar retirado de la comparación.');
          update();
        });
        column.append(remove);
      }
      column.append(...views.filter(view => view.id !== 'marketplace').map(view => previewTile(view, source, avatar, state, text)));
      container.append(column);
    }
  }

  function render() {
    repaint = undefined;
    const state = getState();
    const source = artwork();
    const text = textSettings();
    element('size-value').value = `${text.size} px`;
    element('curve-value').value = `${text.curve}°`;
    element('x-value').value = `${text.x}%`;
    element('y-value').value = `${text.y}%`;
    renderOverlay(state, source);
    crop.update();
    if (sections[0].open && source) {
      drawSourceMap(sourceMap, source, state.avatar, state.device, element('guide-avatar').value, null, state.circlePlacement, element('safe-zone').checked);
      const tiles = element('editor-views');
      views.forEach((view, index) => {
        const existing = tiles.children[index];
        const tile = previewTile(view, source, state.avatar, state, null, existing);
        if (!existing) tiles.append(tile);
      });
    }
    if (sections[1].open) {
      const compare = element('comparison');
      compare.replaceChildren();
      for (const [label, image] of [
        [`A · ${state.local?.name ?? 'Ejemplo'}`, source],
        [`B · ${candidate?.name ?? 'Sin archivo'}`, candidate?.canvas],
      ]) {
        const column = document.createElement('article');
        const heading = document.createElement('h3');
        heading.textContent = label;
        column.append(heading);
        if (image) column.append(...views.map(view => previewTile(view, image, state.avatar, state, null)));
        compare.append(column);
      }
      renderSwipe(element('swipe-view'), compare);
    }
    if (sections[2].open) fillAvatarGrid(state, visibleArtwork(state), null);
  }

  function update() {
    if (repaint === undefined) repaint = requestAnimationFrame(render);
  }

  function placeText(event) {
    if (crop.moving()) return;
    const rect = sourceMap.getBoundingClientRect();
    const percent = (position, origin, size) => Math.round(Math.max(0, Math.min(100, (position - origin) / size * 100)));
    inputs.x.value = percent(event.clientX, rect.left, rect.width);
    inputs.y.value = percent(event.clientY, rect.top, rect.height);
    edited();
  }
  sourceMap.addEventListener('pointerdown', event => {
    if (event.button !== 0 || crop.moving()) return;
    sourceMap.setPointerCapture(event.pointerId);
    placeText(event);
  });
  sourceMap.addEventListener('pointermove', event => {
    if (sourceMap.hasPointerCapture(event.pointerId)) placeText(event);
  });
  for (const input of Object.values(inputs)) input.addEventListener('input', edited);
  for (const section of sections) section.addEventListener('toggle', update);
  element('safe-zone').addEventListener('change', update);
  element('guide-avatar').addEventListener('change', update);
  element('center-arc').addEventListener('click', () => {
    const state = getState();
    const ratio = 16 / 9;
    const crop = cropWindow('circle', 'desktop', 1, 1, ratio, 1, undefined, state.circlePlacement);
    inputs.x.value = Math.round((crop.x + crop.w / 2) * 100);
    inputs.y.value = Math.round((crop.y + crop.h * .18) * 100);
    inputs.curve.value = 65;
    edited();
    inputs.text.focus();
  });

  element('choose-b').onclick = () => element('compare-file').click();
  element('remove-b').onclick = () => loadCandidate(null);
  element('compare-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) await loadCandidate(file);
  });

  async function loadCandidate(file, restoring = false) {
    const requested = ++selection;
    const status = element('compare-status');
    if (!file) {
      candidate = undefined;
      element('remove-b').hidden = true;
      element('choose-b').textContent = 'Seleccionar fondo B';
      if (!restoring) project.change();
      setStatus(status, '');
      update();
      return;
    }
    setStatus(status, 'Abriendo fondo B…');
    try {
      const image = await inspectBackground(file);
      if (requested !== selection) {
        URL.revokeObjectURL(image.url);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      paintBase(canvas, image.image);
      URL.revokeObjectURL(image.url);
      candidate = { canvas, file, name: file.name };
      element('remove-b').hidden = false;
      element('choose-b').textContent = 'Cambiar fondo B';
      if (!restoring) project.change();
      const messages = [...image.problems, ...image.notes];
      if (Math.abs(image.image.naturalWidth / image.image.naturalHeight - 16 / 9) > .001) {
        messages.push('Vista B con recorte central a 16:9.');
      }
      setStatus(status, [`B cargado · ${image.width} × ${image.height} px`, ...messages].join(' · '), messages.length ? 'warning' : 'success');
      update();
    } catch (error) {
      if (requested === selection) setStatus(status, error.message, 'error');
      if (restoring) throw error;
    }
  }

  element('compare-avatar-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (avatarPending) return;
    const status = element('avatar-compare-status');
    if (extras.length >= 2) {
      setStatus(status, 'Quita un avatar antes de añadir otro.', 'warning');
      return;
    }
    const field = element('compare-username');
    const name = field.value.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{1,20}$/.test(name)) {
      setStatus(status, 'Escribe un nombre de usuario válido.', 'error');
      return;
    }
    avatarPending = true;
    const submit = event.currentTarget.querySelector('button');
    submit.disabled = true;
    setStatus(status, `Buscando @${name}…`);
    try {
      const result = await fetchAvatar(name, false);
      if ([getState().avatar, ...extras].some(item => item?.id === result.id)) {
        setStatus(status, 'Este avatar ya está en la comparación.', 'warning');
        return;
      }
      extras.push(result);
      if (field.value.trim().replace(/^@/, '') === name) field.value = '';
      setStatus(status, `@${result.username} añadido.`, 'success');
      update();
    } catch (error) {
      setStatus(status, error.message, 'error');
    } finally {
      avatarPending = false;
      submit.disabled = false;
    }
  });

  element('export-background').addEventListener('click', async event => {
    const button = event.currentTarget;
    const status = element('editor-status');
    const state = getState();
    const source = artwork();
    if (!source) {
      setStatus(status, 'Selecciona un fondo para exportar.', 'error');
      return;
    }
    button.disabled = true;
    setStatus(status, 'Generando JPG…');
    try {
      await download(await addSrgbProfile(await canvasBlob(source, 'image/jpeg', .95)), 'fondo-editado.jpg');
      setStatus(status, 'JPG de 2560 × 1440 px exportado en sRGB.', 'success');
    } catch (error) {
      setStatus(status, error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  for (const type of ['sheet', 'zip']) element('export-' + type).addEventListener('click', async event => {
    const button = event.currentTarget;
    const status = element('sheet-status');
    const state = getState();
    const source = visibleArtwork(state);
    if (!source && !state.profileReference && state.mode !== 'none') {
      const message = state.mode === 'equipped'
        ? 'Carga el fondo original para exportar la hoja completa.'
        : 'Espera a que se cargue el fondo.';
      setStatus(status, message, 'warning');
      return;
    }
    button.disabled = true;
    setStatus(status, type === 'zip' ? 'Generando ZIP…' : 'Generando hoja…');
    try {
      if (type === 'zip') {
        // Freeze all four views before asynchronous ZIP encoding, even if editing continues.
        const frozen = source === master ? document.createElement('canvas') : source;
        if (source === master) {
          frozen.width = master.width;
          frozen.height = master.height;
          frozen.getContext('2d').drawImage(master, 0, 0);
        }
        await download(await exportViews(state, frozen, null), 'vistas-del-fondo.zip');
        setStatus(status, 'ZIP con cuatro vistas exportado.', 'success');
        return;
      }
      const sheet = document.createElement('canvas');
      const bannerWidth = 1024;
      const bannerHeight = Math.round(viewHeight('profile', state.device, bannerWidth));
      const cardWidth = 690;
      const cardHeight = Math.round(viewHeight('card', state.device, cardWidth));
      const secondRow = bannerHeight + 187;
      const marketplaceTop = secondRow + 164;
      const marketplaceSize = 284;
      sheet.width = 1104;
      sheet.height = Math.max(secondRow + cardHeight, marketplaceTop + marketplaceSize) + 40;
      const ctx = sheet.getContext('2d');
      const text = null;
      ctx.fillStyle = '#151c16';
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      ctx.fillStyle = '#f4f3e8';
      ctx.font = '600 32px Segoe UI, sans-serif';
      ctx.fillText(state.avatar ? `Vista previa · @${state.avatar.username}` : 'Vista previa de fondo', 40, 60);
      ctx.font = '600 23px Segoe UI, sans-serif';
      ctx.fillText(state.profileReference ? 'Perfil principal · Captura de Roblox' : 'Perfil principal', 40, 105);
      ctx.fillText('Tarjeta de perfil', 40, secondRow - 15);
      ctx.fillText('Miniatura · 105 px', 780, secondRow - 15);
      ctx.fillText('Tienda de Roblox', 780, marketplaceTop - 15);
      drawScene(ctx, 'profile', state.device, 40, 120, bannerWidth, bannerHeight, source, state.avatar, state, text);
      drawScene(ctx, 'card', state.device, 40, secondRow, cardWidth, cardHeight, source, state.avatar, state, text);
      drawScene(ctx, 'circle', state.device, 780, secondRow, 105, 105, source, state.avatar, state, text);
      drawScene(ctx, 'marketplace', state.device, 780, marketplaceTop, marketplaceSize, marketplaceSize, source, state.avatar, state, text);
      await download(await canvasBlob(sheet, 'image/png'), 'hoja-de-muestra.png');
      setStatus(status, 'Hoja de muestra exportada.', 'success');
    } catch (error) {
      const message = error.name === 'SecurityError' ? 'Roblox no permitió exportar una de las imágenes del avatar.' : error.message;
      setStatus(status, message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  sample.addEventListener('load', update);
  sample.src = new URL('./demo-background.jpg', import.meta.url).href;
  setupViewer(() => {
    const state = getState();
    return { state, source: visibleArtwork(state) };
  });
  return {
    update, start: project.start,
    fileChanged() {
      crop.set();
      edited();
      project.commit();
    },
  };
}
