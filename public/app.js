import { avatarApiOrigin } from './api-config.js';
import { inspectBackground, matchesBackground } from './image-file.js';
import { setupStudio } from './studio-tools.js';
import { equippedCoverage, equippedPortrait, thumbnailEdgeShear, thumbnailPlacement } from './art-layout.js';
import { accessProfileOriginal, setupProfileReference } from './profile-reference.js';

const exampleBackground = new URL('./demo-background.jpg', import.meta.url).href;
const exampleUser = 'Roblox';
const workspace = document.querySelector('#workspace');
const avatarForm = document.querySelector('#avatar-form');
const username = document.querySelector('#username');
const avatarStatus = document.querySelector('#avatar-status');
const equippedStatus = document.querySelector('#equipped-status');
const previewPosition = document.querySelector('#preview-position');
const previewY = document.querySelector('#preview-y');
const equippedActions = document.querySelector('#equipped-actions');
const officialProfile = document.querySelector('#official-profile');
const importEquipped = document.querySelector('#import-equipped');
const resetEquipped = document.querySelector('#reset-equipped');
const equippedFile = document.querySelector('#equipped-file');
const importReference = document.querySelector('#import-profile-reference');
const referenceFile = document.querySelector('#profile-reference-file');
const removeReference = document.querySelector('#profile-reference-remove');
const referenceToggle = document.querySelector('#profile-reference-toggle');
const showReference = document.querySelector('#show-profile-reference');
const referenceImage = document.querySelector('#profile-reference-image');
const actualMode = document.querySelector('#background-actual');
const fileModeLabel = document.querySelector('#background-file-label');
const backgroundModes = document.querySelectorAll('input[name="background-mode"]');
const showAvatar = document.querySelector('#show-avatar');
const showFrame = document.querySelector('#show-frame');
const showGuides = document.querySelector('#show-guides');
const guideDescription = document.querySelector('#guide-description');
const fileInput = document.querySelector('#background-file');
const dropzone = document.querySelector('#dropzone');
const fileAction = document.querySelector('#file-action');
const fileName = document.querySelector('#file-name');
const fileStatus = document.querySelector('#file-status');
const fileDetails = document.querySelector('#file-details');
const resetFile = document.querySelector('#reset-file');
const useFileAsOriginal = document.querySelector('#use-file-as-original');
const desktop = document.querySelector('#desktop');
const mobile = document.querySelector('#mobile');
const backdrops = document.querySelectorAll('.art');
const profileBody = document.querySelector('.profile-scene .avatar-body');
const cardBody = document.querySelector('.card-scene .avatar-body');
const cardSource = document.querySelector('#card-source');
const portraits = document.querySelectorAll('.avatar-portrait');
const circularSource = document.querySelector('#circular-source');
const names = document.querySelectorAll('.display-name');
const handles = document.querySelectorAll('.handle');
const initialView = new URLSearchParams(location.search);
for (const [view, placement] of Object.entries(thumbnailPlacement)) {
  for (const [property, value] of Object.entries(placement)) {
    workspace.style.setProperty(`--${view}-crop-${property}`, value);
  }
}

let avatar;
let avatarRequest;
let currentBackground;
let equippedOriginal;
let equippedSelection = 0;
let profileReference;
let fileSelection = 0;
let backgroundMode = initialView.get('fondo') === 'actual' ? 'equipped' : 'file';

function feedback(element, message, tone = '') {
  element.textContent = message;
  element.dataset.tone = tone;
}

function updateImages(images, url) {
  for (const image of images) {
    if (url) image.src = url;
    else image.removeAttribute('src');
    image.hidden = !url;
  }
}

function renderPortraits() {
  const framedPortrait = showFrame.checked ? avatar?.framedHeadshot : null;
  const native = backgroundMode === 'equipped' && showAvatar.checked && equippedPortrait(avatar, showFrame.checked);
  updateImages(portraits, native?.src || framedPortrait || avatar?.headshot);
  circularSource.textContent = native ? 'Miniatura oficial de Roblox.' : 'Simulación del recorte de Roblox.';
  for (const portrait of portraits) {
    portrait.parentElement.toggleAttribute('data-native-background', Boolean(native));
  }
}

function equippedKey() {
  return avatar?.equippedBackgroundAssetId ? `${avatar.id}:${avatar.equippedBackgroundAssetId}` : null;
}

function matchingOriginal() {
  return equippedOriginal && equippedOriginal.key === equippedKey() ? equippedOriginal.background : null;
}

function renderCard() {
  const native = backgroundMode === 'equipped' && showAvatar.checked && avatar?.renders.officialFullBody;
  updateImages([cardBody], native?.src || avatar?.fullBody);
  cardBody.parentElement.toggleAttribute('data-native-background', Boolean(native));
  cardSource.textContent = native ? 'Miniatura oficial de cuerpo completo.' : 'Simulación de cuerpo completo.';
}

function renderAvatar() {
  renderPortraits();
  renderCard();
  updateImages([profileBody], avatar?.fullBody);
  workspace.dataset.avatar = String(showAvatar.checked);
  names.forEach(name => { name.textContent = avatar?.displayName ?? 'Avatar de ejemplo'; });
  handles.forEach(handle => { handle.textContent = `@${avatar?.username ?? exampleUser}`; });
  renderProfileReference();
  studio.update();
}

function canShowProfileReference() {
  return backgroundMode === 'equipped' && workspace.dataset.device === 'desktop' && showAvatar.checked;
}

function activeProfileReference() {
  return canShowProfileReference() && showReference.checked ? profileReference : null;
}

function renderProfileReference() {
  const reference = activeProfileReference();
  referenceToggle.hidden = !profileReference || !canShowProfileReference();
  removeReference.hidden = !profileReference;
  importReference.textContent = profileReference ? 'Cambiar captura del banner' : 'Cargar captura del banner';
  referenceImage.parentElement.toggleAttribute('data-reference', Boolean(reference));
  if (reference && referenceImage.getAttribute('src') !== reference.url) referenceImage.src = reference.url;
  if (!reference) referenceImage.removeAttribute('src');
  referenceImage.hidden = !reference;
  previewPosition.hidden = backgroundMode !== 'equipped' || workspace.dataset.device !== 'desktop'
    || !workspace.hasAttribute('data-preview-background') || Boolean(reference);
  reportEquippedBackground();
}

async function availableImage(url) {
  if (!url) return null;
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  try {
    await image.decode();
    return { url, image, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    return null;
  }
}

async function fetchAvatar(name, includeOfficial, signal) {
  const query = new URLSearchParams({ username: name, includeOfficial: includeOfficial ? '1' : '0' });
  const response = await fetch(new URL(`/api/avatar?${query}`, avatarApiOrigin || location.origin), { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'La búsqueda en Roblox no se completó.');

  const [fullBody, headshot, framedHeadshot, equippedBackground, officialFullBody, officialHeadshot, officialHeadshotNoFrame] = await Promise.all([
    availableImage(result.fullBody),
    availableImage(result.headshot),
    availableImage(result.framedHeadshot),
    availableImage(result.equippedBackground),
    availableImage(result.equippedBackgroundAssetId ? result.officialFullBody : null),
    availableImage(result.equippedBackgroundAssetId ? result.officialHeadshot : null),
    availableImage(result.equippedBackgroundAssetId ? result.officialHeadshotNoFrame : null),
  ]);
  if (!fullBody && !headshot && !framedHeadshot) {
    throw new Error('No se pudieron cargar las imágenes del avatar. Intenta de nuevo.');
  }
  return {
    ...result,
    fullBody: fullBody?.url,
    headshot: headshot?.url,
    framedHeadshot: framedHeadshot?.url,
    renders: {
      fullBody: fullBody?.image,
      headshot: headshot?.image,
      framedHeadshot: framedHeadshot?.image,
      officialFullBody: officialFullBody?.image,
      officialHeadshot: officialHeadshot?.image,
      officialHeadshotNoFrame: officialHeadshotNoFrame?.image,
    },
    equippedBackground,
    previewShear: equippedBackground && result.equippedBackgroundVariant === 'preview'
      ? thumbnailEdgeShear(equippedBackground.image) : null,
  };
}

function reportEquippedBackground() {
  const original = matchingOriginal();
  equippedActions.hidden = !avatar;
  if (avatar) officialProfile.href = `https://www.roblox.com/users/${avatar.id}/profile`;
  importEquipped.hidden = !avatar?.equippedBackgroundAssetId;
  importReference.hidden = !avatar?.equippedBackgroundAssetId;
  importEquipped.textContent = original ? 'Cambiar fondo original' : 'Cargar fondo original';
  resetEquipped.hidden = !original;
  useFileAsOriginal.hidden = !currentBackground?.file || !equippedKey()
    || (Boolean(original) && equippedOriginal.file === currentBackground.file);

  if (activeProfileReference()) {
    const message = original || !avatar.equippedBackground
      ? 'El perfil principal muestra la captura de Roblox.'
      : 'El perfil principal muestra la captura de Roblox. La tarjeta usa la imagen pública.';
    feedback(equippedStatus, message, 'success');
  } else if (original) {
    const status = equippedOriginal.saved ? 'guardado en este navegador' : 'cargado en esta pestaña';
    feedback(equippedStatus, `Archivo original ${status} para @${avatar.username}.`, 'success');
  } else if (avatar?.equippedBackgroundVariant === 'full' && avatar.equippedBackground) {
    feedback(equippedStatus, 'Imagen completa de Roblox con el recorte del perfil.', 'success');
  } else if (avatar?.equippedBackground) {
    feedback(equippedStatus, 'Miniatura pública. Los extremos del banner son aproximados.', 'warning');
  } else if (equippedPortrait(avatar, true) || avatar?.renders.officialFullBody) {
    feedback(equippedStatus, 'Hay miniaturas oficiales de Roblox. Carga el original para ver el fondo del banner.', 'warning');
  } else if (avatar?.equippedBackgroundStatus === 'none') {
    feedback(equippedStatus, 'Esta cuenta no tiene un fondo equipado.');
  } else if (avatar) {
    feedback(equippedStatus, 'Roblox no devolvió una imagen del fondo equipado.', 'warning');
  } else {
    feedback(equippedStatus, 'Busca un usuario para consultar su fondo equipado.');
  }
}

async function searchAvatar() {
  const requestedUser = username.value.trim().replace(/^@/, '');
  avatarRequest?.abort();
  if (!/^[A-Za-z0-9_]{1,20}$/.test(requestedUser)) {
    avatarRequest = undefined;
    avatarForm.removeAttribute('aria-busy');
    feedback(avatarStatus, 'Escribe un nombre de usuario válido de Roblox.', 'error');
    reportEquippedBackground();
    return;
  }

  const request = new AbortController();
  avatarRequest = request;
  avatarForm.setAttribute('aria-busy', 'true');
  feedback(avatarStatus, `Buscando @${requestedUser}…`);
  feedback(equippedStatus, 'Consultando el fondo equipado…');

  try {
    const result = await fetchAvatar(requestedUser, true, request.signal);
    if (request.signal.aborted) return;
    avatar = result;
    profileReferences.setKey(equippedKey());
    restoreOriginal();
    username.value = avatar.username;
    renderAvatar();
    renderBackdrop();
    if (!avatar.fullBody || !avatar.headshot) {
      feedback(avatarStatus, `@${avatar.username} cargado. Roblox devolvió solo parte de las imágenes.`, 'warning');
    } else {
      feedback(avatarStatus, `@${avatar.username} cargado.`, 'success');
    }
  } catch (error) {
    if (!request.signal.aborted) {
      const message = error instanceof TypeError ? 'No se pudo conectar con el servicio de avatares. Intenta de nuevo.' : error.message;
      feedback(avatarStatus, message, 'error');
    }
  } finally {
    if (avatarRequest === request) {
      avatarRequest = undefined;
      avatarForm.removeAttribute('aria-busy');
      reportEquippedBackground();
    }
  }
}

function renderBackdrop() {
  const original = matchingOriginal();
  const equipped = original || avatar?.equippedBackground;
  const hasEquipped = Boolean(equipped || profileReference || equippedPortrait(avatar, true) || avatar?.renders.officialFullBody);
  if (backgroundMode === 'equipped' && !hasEquipped) backgroundMode = currentBackground ? 'file' : 'none';

  const background = backgroundMode === 'equipped' ? equipped : currentBackground;
  const url = backgroundMode === 'file' ? background?.url ?? exampleBackground : backgroundMode === 'equipped' ? background?.url : null;
  if (url && background) workspace.style.setProperty('--image-ratio', background.width / background.height);
  else workspace.style.removeProperty('--image-ratio');
  const preview = backgroundMode === 'equipped' && !original
    && avatar?.equippedBackgroundVariant === 'preview' && equipped;
  workspace.toggleAttribute('data-preview-background', Boolean(preview));
  if (preview) {
    const [left, right] = avatar.previewShear ?? [0, 0];
    workspace.style.setProperty('--equipped-coverage', equippedCoverage);
    workspace.style.setProperty('--preview-image', `url(${JSON.stringify(preview.url)})`);
    workspace.style.setProperty('--preview-shear-left', left);
    workspace.style.setProperty('--preview-shear-right', -right);
  } else {
    workspace.style.removeProperty('--equipped-coverage');
    workspace.style.removeProperty('--preview-image');
  }
  workspace.style.setProperty('--preview-offset', previewY.valueAsNumber / 100);
  workspace.dataset.background = backgroundMode;
  actualMode.disabled = !hasEquipped;
  fileModeLabel.textContent = currentBackground ? 'Mi archivo' : 'Ejemplo';
  for (const mode of backgroundModes) mode.checked = mode.value === backgroundMode;
  updateImages(backdrops, url);
  renderPortraits();
  renderCard();
  renderProfileReference();
  studio.update();
}

function releaseOriginal() {
  if (equippedOriginal) URL.revokeObjectURL(equippedOriginal.background.url);
  equippedOriginal = undefined;
}

async function loadOriginal(file, { activate = true, restored = false } = {}) {
  const key = equippedKey();
  if (!file || !key) return;
  const selection = ++equippedSelection;
  if (activate) feedback(equippedStatus, 'Cargando la imagen completa del fondo equipado…');

  let background;
  try {
    background = await inspectBackground(file, { profileImage: true });
  } catch (error) {
    if (activate && selection === equippedSelection && key === equippedKey()) {
      feedback(equippedStatus, error.message, 'error');
    }
    return;
  }
  if (selection !== equippedSelection || key !== equippedKey()) {
    URL.revokeObjectURL(background.url);
    return;
  }

  releaseOriginal();
  const original = {
    key, file, saved: restored,
    background: { ...background, width: background.image.naturalWidth, height: background.image.naturalHeight },
  };
  equippedOriginal = original;
  if (activate) backgroundMode = 'equipped';
  showReference.checked = false;
  renderBackdrop();

  if (!restored) {
    try {
      await accessProfileOriginal('put', key, file);
      original.saved = true;
      if (equippedOriginal === original) reportEquippedBackground();
    } catch {
      // The image remains available in this tab if the browser refuses local storage.
    }
  }
}

function linkMatchingFile() {
  const image = avatar?.equippedBackgroundVariant === 'full' && avatar.equippedBackground?.image;
  if (!matchingOriginal() && image && currentBackground?.file && matchesBackground(currentBackground.image, image)) {
    loadOriginal(currentBackground.file, { activate: false });
  }
}

async function restoreOriginal() {
  if (matchingOriginal()) return;
  releaseOriginal();
  const key = equippedKey();
  const selection = ++equippedSelection;
  if (!key) return;

  const stored = await accessProfileOriginal('get', key).catch(() => null);
  if (selection !== equippedSelection || key !== equippedKey()) return;
  if (stored) await loadOriginal(stored, { activate: false, restored: true });
  else linkMatchingFile();
}

async function removeOriginal() {
  if (!matchingOriginal()) return;
  const original = equippedOriginal;
  const selection = ++equippedSelection;
  try {
    await accessProfileOriginal('delete', original.key);
  } catch {
    if (original.saved && selection === equippedSelection) {
      feedback(equippedStatus, 'No se pudo quitar el archivo guardado. Intenta de nuevo.', 'error');
      return;
    }
  }
  if (selection !== equippedSelection || equippedOriginal !== original) return;
  releaseOriginal();
  renderBackdrop();
  importEquipped.focus();
}

function setLocalBackground(background) {
  const previous = currentBackground;
  currentBackground = background;
  backgroundMode = 'file';
  renderBackdrop();
  if (previous) URL.revokeObjectURL(previous.url);
}

function fileSummary(background) {
  const megabytes = new Intl.NumberFormat('es', { maximumFractionDigits: 2 }).format(background.bytes / 1_000_000);
  const parts = [background.format, `${background.width} × ${background.height} px`, `${megabytes} MB`];
  if (background.color === 'sRGB') parts.push('sRGB');
  return parts.join(' · ');
}

function showFileDetails(background) {
  fileDetails.replaceChildren();
  const messages = [...background.problems, ...background.notes];
  for (const [index, message] of messages.entries()) {
    const item = document.createElement('li');
    item.textContent = message;
    if (index < background.problems.length) item.dataset.tone = 'warning';
    fileDetails.append(item);
  }
  fileDetails.hidden = messages.length === 0;
}

async function loadFile(file) {
  if (!file) return;
  const selection = ++fileSelection;
  feedback(fileStatus, 'Revisando el archivo…');
  fileDetails.hidden = true;
  dropzone.setAttribute('aria-busy', 'true');

  try {
    const background = await inspectBackground(file);
    if (selection !== fileSelection) {
      URL.revokeObjectURL(background.url);
      return;
    }

    setLocalBackground({ ...background, name: file.name, file });
    linkMatchingFile();
    fileName.textContent = file.name;
    fileAction.textContent = 'Cambiar imagen';
    const warning = background.problems.length > 0;
    feedback(fileStatus, fileSummary(background), warning ? 'warning' : 'success');
    showFileDetails(background);
    resetFile.hidden = false;
  } catch (error) {
    if (selection === fileSelection) feedback(fileStatus, error.message, 'error');
  } finally {
    if (selection === fileSelection) dropzone.removeAttribute('aria-busy');
  }
}

function resetBackdrop() {
  fileSelection++;
  setLocalBackground(undefined);
  fileDetails.hidden = true;
  fileName.textContent = 'Fondo de ejemplo';
  fileAction.textContent = 'Seleccionar imagen';
  feedback(fileStatus, 'Tus archivos se procesan en este navegador.');
  dropzone.removeAttribute('aria-busy');
  resetFile.hidden = true;
  dropzone.focus({ preventScroll: true });
}

function setDevice(device) {
  workspace.dataset.device = device;
  desktop.setAttribute('aria-pressed', String(device === 'desktop'));
  mobile.setAttribute('aria-pressed', String(device === 'mobile'));
  renderProfileReference();
  studio.update();
}

const studio = setupStudio(() => {
  const original = matchingOriginal();
  return {
    local: currentBackground,
    avatar,
    device: workspace.dataset.device,
    mode: backgroundMode,
    equippedSource: (original || avatar?.equippedBackground)?.image,
    equippedIsPreview: !original && avatar?.equippedBackgroundVariant === 'preview',
    desktopPreviewOffset: previewY.valueAsNumber / 100,
    previewShear: avatar?.previewShear,
    equippedAvatarId: avatar?.id,
    profileReference: activeProfileReference()?.image,
    showAvatar: showAvatar.checked,
    showFrame: showFrame.checked,
  };
}, fetchAvatar);

const profileReferences = setupProfileReference({
  onSave(reference, { restored } = {}) {
    profileReference = reference;
    showReference.checked = !restored || !matchingOriginal();
    if (!restored) backgroundMode = 'equipped';
    renderBackdrop();
    if (!restored && activeProfileReference()) referenceImage.parentElement.scrollIntoView({ block: 'center' });
  },
  onRemove() {
    profileReference = undefined;
    renderBackdrop();
  },
});

avatarForm.addEventListener('submit', event => {
  event.preventDefault();
  searchAvatar();
});
for (const mode of backgroundModes) {
  mode.addEventListener('change', () => {
    backgroundMode = mode.value;
    renderBackdrop();
  });
}
showAvatar.addEventListener('change', renderAvatar);
showFrame.addEventListener('change', renderAvatar);
showGuides.addEventListener('change', () => {
  workspace.dataset.guides = String(showGuides.checked);
  guideDescription.hidden = !showGuides.checked;
});
previewY.addEventListener('input', () => {
  workspace.style.setProperty('--preview-offset', previewY.valueAsNumber / 100);
  studio.update();
});
desktop.addEventListener('click', () => setDevice('desktop'));
mobile.addEventListener('click', () => setDevice('mobile'));
importEquipped.addEventListener('click', () => equippedFile.click());
equippedFile.addEventListener('change', () => {
  loadOriginal(equippedFile.files[0]);
  equippedFile.value = '';
});
resetEquipped.addEventListener('click', removeOriginal);
useFileAsOriginal.addEventListener('click', () => loadOriginal(currentBackground?.file));
importReference.addEventListener('click', () => referenceFile.click());
showReference.addEventListener('change', () => {
  renderProfileReference();
  studio.update();
});
dropzone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  loadFile(fileInput.files[0]);
  fileInput.value = '';
});
dropzone.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  dropzone.dataset.drag = 'true';
});
dropzone.addEventListener('dragleave', event => {
  if (!dropzone.contains(event.relatedTarget)) delete dropzone.dataset.drag;
});
dropzone.addEventListener('drop', event => {
  event.preventDefault();
  delete dropzone.dataset.drag;
  if (event.dataTransfer.files.length > 1) {
    feedback(fileStatus, 'Arrastra un solo fondo a la vez.', 'error');
    return;
  }
  loadFile(event.dataTransfer.files[0]);
});
window.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
window.addEventListener('drop', event => {
  if (event.dataTransfer.files.length) event.preventDefault();
});
resetFile.addEventListener('click', resetBackdrop);
const initialUsername = initialView.get('usuario');
if (initialUsername && /^[A-Za-z0-9_]{1,20}$/.test(initialUsername)) username.value = initialUsername;
searchAvatar();

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to execCommand when clipboard permissions are unavailable.
    }
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  document.body.append(helper);
  helper.select();
  const copied = document.execCommand('copy');
  helper.remove();
  if (!copied) throw new Error('clipboard_unavailable');
}

function setupSupport() {
  const openSupport = document.querySelector('#open-support');
  const closeSupport = document.querySelector('#close-support');
  const supportDialog = document.querySelector('#support-dialog');
  const copyButtons = document.querySelectorAll('[data-copy-handle]');
  const resetTimers = new WeakMap();

  if (openSupport && supportDialog) {
    openSupport.addEventListener('click', () => supportDialog.showModal());
    closeSupport?.addEventListener('click', () => supportDialog.close());
    supportDialog.addEventListener('click', event => {
      if (event.target === supportDialog) supportDialog.close();
    });
  }

  for (const button of copyButtons) {
    button.dataset.defaultLabel ??= button.textContent;
    button.addEventListener('click', async () => {
      const handle = button.dataset.copyHandle;
      const statusEl = button.dataset.copyStatus ? document.getElementById(button.dataset.copyStatus) : null;
      try {
        await copyText(handle);
        button.textContent = '¡Copiado!';
        clearTimeout(resetTimers.get(button));
        resetTimers.set(button, setTimeout(() => {
          button.textContent = button.dataset.defaultLabel;
        }, 2200));
        if (statusEl) {
          statusEl.hidden = false;
          feedback(statusEl, `Usuario ${handle} copiado al portapapeles.`, 'success');
        }
      } catch {
        if (statusEl) {
          statusEl.hidden = false;
          feedback(statusEl, `No se pudo copiar automáticamente. El usuario es ${handle}.`, 'warning');
        }
      }
    });
  }
}

setupSupport();
