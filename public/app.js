import { avatarApiOrigin } from './api-config.js';
import { setupAvatarActions } from './favorites.js';
import { inspectBackground, matchesBackground } from './image-file.js';
import { setupWorkspace, reviewFile } from './workspace.js';
import { setupStudio } from './studio-tools.js';
import {
  calibrateCirclePlacement,
  cardPlacement,
  circlePlacement,
  equippedCoverage,
  equippedPortrait,
  heightLevelFromCirclePlacement,
  marketplaceZoom,
  mobileProfileHeight,
  resolveCirclePlacement,
  thumbnailEdgeShear,
} from './art-layout.js';
import { accessProfileOriginal, setupProfileReference } from './profile-reference.js';

const exampleBackground = new URL('./demo-background.jpg', import.meta.url).href;
const exampleUser = 'Roblox';
const workspace = document.querySelector('#workspace');
const avatarForm = document.querySelector('#avatar-form');
const username = document.querySelector('#username');
const searchButton = document.querySelector('#search');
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
const bodies = document.querySelectorAll('.avatar-body');
const portraits = document.querySelectorAll('.avatar-portrait');
const circularSource = document.querySelector('#circular-source');
const circleFraming = document.querySelector('#circle-framing');
const circleModeButtons = document.querySelectorAll('[data-circle-mode]');
const circleHeightInput = document.querySelector('#circle-height');
const marketplaceSource = document.querySelector('#marketplace-source');
const marketplaceLink = document.querySelector('#marketplace-link');
const marketplaceNative = document.querySelector('#marketplace-native');
const names = document.querySelectorAll('.display-name');
const handles = document.querySelectorAll('.handle');
const initialView = new URLSearchParams(location.search);
workspace.style.setProperty('--marketplace-zoom', marketplaceZoom);
workspace.style.setProperty('--profile-mobile-height', mobileProfileHeight);
for (const [property, value] of Object.entries(circlePlacement)) {
  workspace.style.setProperty(`--circle-crop-${property}`, value);
}
function setCardPlacement(device) {
  for (const [property, value] of Object.entries(cardPlacement[device])) {
    const name = property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
    workspace.style.setProperty(`--card-${name}`, value);
  }
}
setCardPlacement(workspace.dataset.device);

let avatar;
let avatarRequest;
let avatarRetryTimer;
let currentBackground;
let equippedOriginal;
let equippedSelection = 0;
let profileReference;
let fileSelection = 0;
let backgroundMode = initialView.get('fondo') === 'actual' ? 'equipped' : 'file';
let circleOverride = { mode: 'auto', level: 0 };
let activeCirclePlacement = { ...circlePlacement, source: 'default' };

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

function updateAvatarCircleCalibration() {
  if (!avatar) return;
  const original = matchingOriginal();
  const refImage = original?.image || avatar.equippedBackground?.image || null;
  if (avatar.calibrationRef === refImage) return;
  avatar.calibrationRef = refImage;

  const official = avatar.renders?.officialHeadshotNoFrame || avatar.renders?.officialHeadshot;
  const hasFrame = !avatar.renders?.officialHeadshotNoFrame && Boolean(avatar.renders?.officialHeadshot);
  const coverage = original ? 1 : (avatar.equippedBackgroundVariant === 'preview' ? equippedCoverage : 1);
  avatar.calibratedCircle = official && avatar.renders?.headshot && refImage
    ? calibrateCirclePlacement(official, avatar.renders.headshot, refImage, coverage, hasFrame)
    : null;
}

function applyCirclePlacement() {
  updateAvatarCircleCalibration();
  activeCirclePlacement = resolveCirclePlacement(avatar, circleOverride);
  workspace.style.setProperty('--circle-crop-zoom', activeCirclePlacement.zoom);
  workspace.style.setProperty('--circle-crop-x', activeCirclePlacement.x);
  workspace.style.setProperty('--circle-crop-y', activeCirclePlacement.y);
  for (const button of circleModeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.circleMode === circleOverride.mode));
  }
  if (circleOverride.mode !== 'manual') {
    circleHeightInput.value = String(heightLevelFromCirclePlacement(activeCirclePlacement));
  }
}

function renderPortraits() {
  applyCirclePlacement();
  const framedPortrait = showFrame.checked ? avatar?.framedHeadshot : null;
  const native = backgroundMode === 'equipped' && showAvatar.checked && equippedPortrait(avatar, showFrame.checked);
  updateImages(portraits, native?.src || framedPortrait || avatar?.headshot);
  circleFraming.hidden = Boolean(native) || backgroundMode === 'none';
  if (native) {
    circularSource.textContent = 'Miniatura oficial de Roblox.';
  } else if (activeCirclePlacement.source === 'calibrated') {
    circularSource.textContent = 'Simulación calibrada con tu avatar de Roblox.';
  } else if (activeCirclePlacement.source === 'scales') {
    circularSource.textContent = 'Simulación ajustada a la escala del avatar.';
  } else if (activeCirclePlacement.source === 'preset') {
    circularSource.textContent = circleOverride.mode === 'tall'
      ? 'Simulación ajustada para avatar alto.'
      : 'Simulación de recorte estándar.';
  } else if (activeCirclePlacement.source === 'manual') {
    circularSource.textContent = 'Simulación con encuadre vertical manual.';
  } else {
    circularSource.textContent = 'Simulación del recorte de Roblox.';
  }
  for (const portrait of portraits) {
    portrait.parentElement.toggleAttribute('data-native-background', Boolean(native));
  }
}

function renderMarketplace(backgroundUrl) {
  const equipped = backgroundMode === 'equipped';
  const official = equipped && avatar?.marketplaceThumbnail;
  const assetId = equipped ? avatar?.equippedBackgroundAssetId : null;
  updateImages([marketplaceNative], official?.url);
  marketplaceNative.parentElement.toggleAttribute('data-native-background', Boolean(official));
  marketplaceLink.hidden = !assetId;
  if (assetId) marketplaceLink.href = `https://www.roblox.com/catalog/${assetId}`;
  marketplaceSource.textContent = official ? 'Miniatura oficial del artículo.'
    : backgroundUrl ? 'Recorte cuadrado de la ficha.'
    : 'Selecciona un fondo para ver su miniatura.';
}

function equippedKey() {
  return avatar?.equippedBackgroundAssetId ? `${avatar.id}:${avatar.equippedBackgroundAssetId}` : null;
}

function matchingOriginal() {
  return equippedOriginal && equippedOriginal.key === equippedKey() ? equippedOriginal.background : null;
}

function renderAvatar() {
  renderPortraits();
  updateImages(bodies, avatar?.fullBody);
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

async function fetchAvatar(name, includeOfficial, signal, { refresh = false } = {}) {
  const params = { username: name, includeOfficial: includeOfficial ? '1' : '0' };
  if (refresh) params.refresh = '1';
  const query = new URLSearchParams(params);
  const response = await fetch(new URL(`/api/avatar?${query}`, avatarApiOrigin || location.origin), {
    signal,
    cache: 'no-store',
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'La búsqueda en Roblox no se completó.');
    error.code = result.code;
    throw error;
  }

  const [fullBody, headshot, framedHeadshot, equippedBackground, officialHeadshot, officialHeadshotNoFrame, marketplaceThumbnail] = await Promise.all([
    availableImage(result.fullBody),
    availableImage(result.headshot),
    availableImage(result.framedHeadshot),
    availableImage(result.equippedBackground),
    availableImage(result.equippedBackgroundAssetId ? result.officialHeadshot : null),
    availableImage(result.equippedBackgroundAssetId ? result.officialHeadshotNoFrame : null),
    availableImage(result.marketplaceThumbnail),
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
      officialHeadshot: officialHeadshot?.image,
      officialHeadshotNoFrame: officialHeadshotNoFrame?.image,
    },
    equippedBackground,
    marketplaceThumbnail,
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
  } else if (equippedPortrait(avatar, true) || avatar?.marketplaceThumbnail) {
    feedback(equippedStatus, 'Hay miniaturas oficiales de Roblox. Carga el original para ver el fondo del perfil y la tarjeta.', 'warning');
  } else if (avatar?.equippedBackgroundStatus === 'none') {
    feedback(equippedStatus, 'Esta cuenta no tiene un fondo equipado.');
  } else if (avatar) {
    feedback(equippedStatus, 'Roblox no devolvió una imagen del fondo equipado.', 'warning');
  } else {
    feedback(equippedStatus, 'Busca un usuario para consultar su fondo equipado.');
  }
}

function requestedUsername() {
  return username.value.trim().replace(/^@/, '');
}

function cancelAvatarSearch() {
  clearTimeout(avatarRetryTimer);
  avatarRetryTimer = undefined;
  avatarRequest?.abort();
  avatarRequest = undefined;
}

function updateSearchControls() {
  if (avatarRequest) avatarForm.setAttribute('aria-busy', 'true');
  else avatarForm.removeAttribute('aria-busy');
  searchButton.disabled = Boolean(avatarRequest);
  updateAvatarActions();
}

function retryAvatar(name, retryCount) {
  avatarRetryTimer = setTimeout(() => {
    avatarRetryTimer = undefined;
    if (requestedUsername() === name) {
      searchAvatar({ requestedUser: name, refresh: true, retryCount: retryCount + 1 });
    }
  }, 4000);
}

async function searchAvatar({ requestedUser = requestedUsername(), refresh = false, retryCount = 0 } = {}) {
  cancelAvatarSearch();
  if (!/^[A-Za-z0-9_]{1,20}$/.test(requestedUser)) {
    updateSearchControls();
    feedback(avatarStatus, 'Usa de 1 a 20 letras, números o guiones bajos en el @usuario.', 'error');
    reportEquippedBackground();
    return;
  }

  const request = new AbortController();
  avatarRequest = request;
  updateSearchControls();
  if (retryCount === 0) {
    feedback(avatarStatus, `${refresh ? 'Actualizando' : 'Buscando'} @${requestedUser}…`);
    feedback(equippedStatus, 'Consultando el fondo equipado…');
  }

  try {
    const result = await fetchAvatar(requestedUser, true, request.signal, { refresh });
    if (request.signal.aborted || requestedUsername() !== requestedUser) return;
    if (avatar?.id !== result.id) circleOverride = { mode: 'auto', level: 0 };
    avatar = result;
    profileReferences.setKey(equippedKey());
    restoreOriginal();
    username.value = avatar.username;
    renderAvatar();
    renderBackdrop();
    const partial = !avatar.fullBody || !avatar.headshot
      || (avatar.officialHeadshot && !avatar.officialHeadshotNoFrame);
    if (partial) {
      if (retryCount < 2) {
        feedback(avatarStatus, `@${avatar.username} cargado parcialmente. Reintentando en unos segundos…`, 'warning');
        retryAvatar(avatar.username, retryCount);
      } else {
        feedback(avatarStatus, `@${avatar.username} cargado. Roblox devolvió solo parte de las imágenes.`, 'warning');
      }
    } else {
      feedback(avatarStatus, `@${avatar.username} cargado.`, 'success');
    }
  } catch (error) {
    if (request.signal.aborted || requestedUsername() !== requestedUser) return;
    if (error.code === 'avatar_pending' && retryCount < 2) {
      feedback(avatarStatus, `Roblox está preparando @${requestedUser}. Reintentando en unos segundos…`, 'warning');
      retryAvatar(requestedUser, retryCount);
    } else {
      const message = error instanceof TypeError || error instanceof SyntaxError
        ? 'No se pudo consultar el servicio de avatares. Intenta de nuevo.' : error.message;
      feedback(avatarStatus, message, 'error');
    }
  } finally {
    if (avatarRequest === request) {
      avatarRequest = undefined;
      updateSearchControls();
      reportEquippedBackground();
    }
  }
}

function renderBackdrop() {
  const original = matchingOriginal();
  const equipped = original || avatar?.equippedBackground;
  const hasEquipped = Boolean(equipped || profileReference || equippedPortrait(avatar, true) || avatar?.marketplaceThumbnail);
  if (backgroundMode === 'equipped' && !hasEquipped) backgroundMode = currentBackground ? 'file' : 'none';

  const background = backgroundMode === 'equipped' ? equipped : currentBackground;
  const url = backgroundMode === 'file' ? background?.url ?? exampleBackground : backgroundMode === 'equipped' ? background?.url : null;
  if (url && background && backgroundMode === 'equipped') workspace.style.setProperty('--image-ratio', background.image.naturalWidth / background.image.naturalHeight);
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
  renderMarketplace(url);
  renderPortraits();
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

async function loadFile(file, restoring = false) {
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
    reviewFile(background);
    resetFile.hidden = false;
    if (!restoring) studio.fileChanged();
  } catch (error) {
    if (selection === fileSelection) feedback(fileStatus, error.message, 'error');
    if (restoring) throw error;
  } finally {
    if (selection === fileSelection) dropzone.removeAttribute('aria-busy');
  }
}

function resetBackdrop(restoring = false) {
  fileSelection++;
  setLocalBackground(undefined);
  fileDetails.hidden = true;
  fileName.textContent = 'Fondo de ejemplo';
  fileAction.textContent = 'Seleccionar imagen';
  feedback(fileStatus, 'Tu diseño se guarda solo en este navegador.');
  dropzone.removeAttribute('aria-busy');
  resetFile.hidden = true;
  reviewFile(null);
  if (!restoring) {
    studio.fileChanged();
    dropzone.focus({ preventScroll: true });
  }
}

function setDevice(device) {
  workspace.dataset.device = device;
  setCardPlacement(device);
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
    circlePlacement: activeCirclePlacement,
    profileReference: activeProfileReference()?.image,
    showAvatar: showAvatar.checked,
    showFrame: showFrame.checked,
  };
}, fetchAvatar, file => file ? loadFile(file, true) : resetBackdrop(true));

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

const updateAvatarActions = setupAvatarActions(document.querySelector('#avatar-actions'), {
  getState: () => ({ requested: requestedUsername(), loaded: avatar?.username, busy: Boolean(avatarRequest) }),
  select(name) {
    username.value = name;
    searchAvatar();
  },
  refresh: () => searchAvatar({ refresh: true }),
  notify: (message, tone) => feedback(avatarStatus, message, tone),
});
username.addEventListener('input', () => {
  const wasSearching = Boolean(avatarRequest);
  cancelAvatarSearch();
  updateSearchControls();
  const message = avatar ? `En la vista se muestra @${avatar.username}.` : 'Escribe un @usuario y pulsa Buscar.';
  if (avatarStatus.textContent !== message) feedback(avatarStatus, message);
  if (wasSearching) reportEquippedBackground();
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
for (const button of circleModeButtons) {
  button.addEventListener('click', () => {
    const mode = button.dataset.circleMode;
    circleOverride = { mode, level: mode === 'tall' ? 100 : 0 };
    renderPortraits();
    studio.update();
  });
}
circleHeightInput.addEventListener('input', () => {
  circleOverride = { mode: 'manual', level: circleHeightInput.valueAsNumber };
  renderPortraits();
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
resetFile.addEventListener('click', () => resetBackdrop());
const initialUsername = initialView.get('usuario');
if (initialUsername && /^[A-Za-z0-9_]{1,20}$/.test(initialUsername)) username.value = initialUsername;
setupWorkspace();
async function start() {
  const studioArea = document.querySelector('main');
  studioArea.inert = true;
  await studio.start();
  studioArea.inert = false;
  if (initialView.get('fondo') === 'actual') backgroundMode = 'equipped';
  searchAvatar();
}
start();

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

function setupMcpConnection() {
  const endpointEl = document.querySelector('#mcp-endpoint-url');
  const snippetEl = document.querySelector('#mcp-config-snippet');
  const copyUrlButton = document.querySelector('#copy-mcp-url');
  const copyConfigButton = document.querySelector('#copy-mcp-config');
  const statusEl = document.querySelector('#mcp-copy-status');
  if (!endpointEl || !snippetEl) return;

  const baseOrigin = avatarApiOrigin || location.origin;
  const endpointUrl = new URL('/mcp', baseOrigin).href;
  const configJson = JSON.stringify({
    mcpServers: {
      'probador-de-fondos': {
        serverUrl: endpointUrl,
      },
    },
  }, null, 2);

  endpointEl.textContent = endpointUrl;
  snippetEl.textContent = configJson;

  const resetTimers = new WeakMap();
  const bindCopy = (button, value, label) => {
    if (!button) return;
    button.dataset.defaultLabel ??= button.textContent;
    button.addEventListener('click', async () => {
      try {
        await copyText(value);
        button.textContent = '¡Copiado!';
        clearTimeout(resetTimers.get(button));
        resetTimers.set(button, setTimeout(() => {
          button.textContent = button.dataset.defaultLabel;
        }, 2200));
        if (statusEl) {
          statusEl.hidden = false;
          feedback(statusEl, `${label} copiada al portapapeles.`, 'success');
        }
      } catch {
        if (statusEl) {
          statusEl.hidden = false;
          feedback(statusEl, `No se pudo copiar automáticamente. Endpoint: ${endpointUrl}`, 'warning');
        }
      }
    });
  };

  bindCopy(copyUrlButton, endpointUrl, 'URL MCP');
  bindCopy(copyConfigButton, configJson, 'Configuración MCP');
}

setupSupport();
setupMcpConnection();
