export const views = [
  { id: 'profile', name: 'Perfil principal', color: '#92defa' },
  { id: 'card', name: 'Tarjeta de perfil', color: '#ffd27d' },
  { id: 'circle', name: 'Miniatura circular', color: '#efa8ff' },
  { id: 'marketplace', name: 'Tienda de Roblox', color: '#ccef98' },
];

const fonts = {
  serif: 'Georgia, serif',
  sans: '"Trebuchet MS", sans-serif',
  script: '"Segoe Print", cursive',
  mono: 'Consolas, monospace',
};
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const equippedCoverage = 2 / 3;
export const marketplaceZoom = 1.5;
// Crop measured against Roblox's public circular thumbnails.
export const circlePlacement = { zoom: 1.92, x: .509, y: .585 };
// Measured against the mobile profile banner and the full-screen profile card.
export const mobileProfileHeight = 576 / 680;
export const cardPlacement = {
  desktop: {
    height: .76,
    artWidth: 1.7,
    artTop: .204,
    avatarSize: .477,
    avatarTop: .15,
    fadeStart: .53,
    identityTop: .638,
    topFade: 0,
  },
  mobile: {
    height: 1.057,
    artWidth: 2.1535,
    artTop: .121,
    avatarSize: .45,
    avatarTop: .425,
    fadeStart: .7,
    identityTop: .931,
    topFade: .287,
  },
};

export function equippedPortrait(avatar, showFrame) {
  const renders = avatar?.renders;
  return (showFrame && renders?.officialHeadshot) || renders?.officialHeadshotNoFrame;
}

export function fittedCanvas(source, edge = 960) {
  const scale = edge / Math.max(source.naturalWidth, source.naturalHeight);
  return {
    width: Math.max(1, Math.round(source.naturalWidth * scale)),
    height: Math.max(1, Math.round(source.naturalHeight * scale)),
  };
}

export function viewHeight(view, device, width) {
  if (view === 'circle' || view === 'marketplace') return width;
  if (view === 'card') return width * cardPlacement[device].height;
  return width * (device === 'mobile' ? mobileProfileHeight : 300 / 970);
}

// Match the image placement in styles.css.
export function cropWindow(view, device, width, height, imageRatio, coverage = 1, desktopPreviewOffset) {
  const marketplace = view === 'marketplace';
  const { zoom, x, y } = view === 'profile'
    ? { zoom: 2.5, x: .5, y: .64 }
    : marketplace ? { zoom: coverage < 1 ? 1 : marketplaceZoom, x: .5, y: .5 } : circlePlacement;
  const card = view === 'card' ? cardPlacement[device] : null;
  // The public JPEG is a crop of a 16:9 image and may have a different aspect ratio.
  const fullRatio = card && coverage < 1 ? 16 / 9 : imageRatio;
  const fullHeight = card
    ? Math.max(height, width * card.artWidth / fullRatio)
    : Math.max(height * zoom, width / imageRatio);
  const fullTop = card ? -fullHeight * card.artTop : (height - fullHeight) * y;
  const desktopThumbnail = view === 'profile' && device === 'desktop' && desktopPreviewOffset != null;
  // In the desktop banner, keep the central thumbnail at its scale in the original image.
  // A catalog derivative already contains the vertical crop used by its square thumbnail.
  const sourceHeight = fullHeight * (marketplace ? 1 : coverage);
  const artHeight = card ? sourceHeight : desktopThumbnail
    ? Math.max(height, sourceHeight)
    : Math.max(height, width / imageRatio, sourceHeight);
  const artWidth = artHeight * imageRatio;
  const left = (width - artWidth) * (view === 'circle' ? x : .5);
  const topOffset = desktopThumbnail ? height * desktopPreviewOffset : 0;
  const sourceTop = fullTop + (fullHeight - artHeight) / 2 + topOffset;
  const top = card ? sourceTop : Math.max(height - artHeight, Math.min(0, sourceTop));
  return {
    x: -left / artWidth,
    y: -top / artHeight,
    w: width / artWidth,
    h: height / artHeight,
  };
}

export function drawLettering(ctx, width, height, text) {
  if (!text?.value) return;
  ctx.save();
  const size = text.size * width / 2560;
  ctx.font = `600 ${size}px ${fonts[text.font]}`;
  ctx.fillStyle = text.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const x = width * text.x / 100;
  const y = height * text.y / 100;

  if (text.curve === 0) {
    ctx.fillText(text.value, x, y);
  } else {
    const glyphs = Array.from(letters.segment(text.value), ({ segment }) => ({
      segment,
      width: ctx.measureText(segment).width,
    }));
    const length = glyphs.reduce((sum, glyph) => sum + glyph.width, 0);
    const angle = text.curve * Math.PI / 180;
    const radius = length / angle;
    let offset = -length / 2;
    for (const glyph of glyphs) {
      const rotation = (offset + glyph.width / 2) / radius;
      ctx.save();
      ctx.translate(x + Math.sin(rotation) * radius, y + (1 - Math.cos(rotation)) * radius);
      ctx.rotate(rotation);
      ctx.fillText(glyph.segment, 0, 0);
      ctx.restore();
      offset += glyph.width;
    }
  }
  ctx.restore();
}

function avatarImage(view, avatar, opts) {
  if (view === 'marketplace' || !opts.showAvatar || !avatar) return null;
  if (view !== 'circle') return avatar.renders.fullBody;
  return (opts.showFrame && avatar.renders.framedHeadshot) || avatar.renders.headshot;
}

function avatarRect(view, device, width, height) {
  const card = view === 'card' ? cardPlacement[device] : null;
  const size = card ? width * card.avatarSize : Math.min(width, height);
  const y = card ? width * card.avatarTop : (height - size) / 2;
  return { x: (width - size) / 2, y, size };
}

export function thumbnailEdgeShear(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const step = Math.max(1, Math.round(height / 48));
  if (width < 2 * (step + 1)) return [0, 0];

  const strip = step + 1;
  const canvas = document.createElement('canvas');
  canvas.width = 2 * strip;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [0, 0];
  ctx.drawImage(image, 0, 0, strip, height, 0, 0, strip, height);
  ctx.drawImage(image, width - strip, 0, strip, height, strip, 0, strip, height);
  const { data } = ctx.getImageData(0, 0, canvas.width, height);

  // Match nearby columns around the top of the banner, where the missing edges join.
  const start = Math.round(.34 * height);
  const end = Math.round(.56 * height);
  const maxShift = Math.round(1.25 * step);
  return [0, canvas.width - 1].map((edge, index) => {
    const inner = edge + (index === 0 ? step : -step);
    let bestError = Infinity;
    let bestShift = 0;
    for (let shift = -maxShift; shift <= maxShift; shift++) {
      let error = Math.abs(shift) * 2;
      for (let y = start; y < end; y++) {
        const a = 4 * (y * canvas.width + edge);
        const b = 4 * ((y + shift) * canvas.width + inner);
        error += Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1])
          + Math.abs(data[a + 2] - data[b + 2]);
      }
      if (error < bestError) {
        bestError = error;
        bestShift = shift;
      }
    }
    return Math.max(0, -2 * bestShift / step);
  });
}

function drawPreviewMargins(ctx, source, width, height, [left, right]) {
  // Match the direction of the image as the side strips join the original pixels.
  ctx.save();
  ctx.transform(-1, left, 0, 1, 0, 0);
  ctx.drawImage(source, 0, 0, width, height);
  ctx.restore();
  ctx.save();
  ctx.transform(-1, -right, 0, 1, width, 0);
  ctx.drawImage(source, -width, 0, width, height);
  ctx.restore();
}

export function drawScene(ctx, view, device, x, y, width, height, source, avatar, opts, text) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  if (view === 'circle') ctx.arc(width / 2, height / 2, width / 2, 0, Math.PI * 2);
  else ctx.rect(0, 0, width, height);
  ctx.clip();
  if (view === 'profile' && opts.profileReference && source === opts.equippedSource && avatar?.id === opts.equippedAvatarId) {
    ctx.drawImage(opts.profileReference, 0, 0, width, height);
    ctx.restore();
    return;
  }
  const useEquipped = Boolean(source && source === opts.equippedSource);
  const canUseOfficial = opts.mode === 'equipped' && source === opts.equippedSource
    && avatar?.id === opts.equippedAvatarId;
  const official = canUseOfficial && (view === 'marketplace' ? avatar?.marketplaceThumbnail?.image
    : view === 'circle' && opts.showAvatar && equippedPortrait(avatar, opts.showFrame));
  if (official) {
    ctx.drawImage(official, 0, 0, width, height);
    ctx.restore();
    return;
  }
  const card = view === 'card' && source ? cardPlacement[device] : null;
  const surface = device === 'mobile' ? '#ffffff' : '#141619';
  ctx.fillStyle = card ? surface : '#25272b';
  ctx.fillRect(0, 0, width, height);
  let backgroundTop = 0;
  let backgroundBottom = height;
  if (source) {
    const coverage = useEquipped && opts.equippedIsPreview ? equippedCoverage : 1;
    const desktopPreviewOffset = useEquipped && opts.equippedIsPreview ? opts.desktopPreviewOffset : undefined;
    const crop = cropWindow(view, device, width, height, source.naturalWidth / source.naturalHeight, coverage, desktopPreviewOffset);
    const artWidth = width / crop.w;
    const artHeight = height / crop.h;
    const artTop = -crop.y * artHeight;
    backgroundTop = artTop;
    backgroundBottom = artTop + artHeight;
    ctx.save();
    ctx.translate(-crop.x * artWidth, artTop);
    if (view === 'profile' && artWidth < width) drawPreviewMargins(ctx, source, artWidth, artHeight, opts.previewShear ?? [0, 0]);
    ctx.drawImage(source, 0, 0, artWidth, artHeight);
    drawLettering(ctx, artWidth, artHeight, text);
    ctx.restore();
  }
  if (card) {
    if (card.topFade) {
      const end = width * card.topFade;
      const topFade = ctx.createLinearGradient(0, 0, 0, end);
      topFade.addColorStop(Math.max(0, backgroundTop / end), surface);
      topFade.addColorStop(.28, surface + 'a3');
      topFade.addColorStop(.47, surface + '70');
      topFade.addColorStop(.71, surface + '3b');
      topFade.addColorStop(1, surface + '00');
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, width, end);
    }
    const end = Math.min(height, backgroundBottom);
    const start = Math.min(width * card.fadeStart, end * .8);
    const fade = ctx.createLinearGradient(0, start, 0, end);
    fade.addColorStop(0, surface + '00');
    if (card.topFade) {
      fade.addColorStop(.17, surface + '05');
      fade.addColorStop(.32, surface + '1a');
      fade.addColorStop(.47, surface + '44');
      fade.addColorStop(.66, surface + '96');
      fade.addColorStop(.81, surface + 'd4');
    } else {
      fade.addColorStop(.18, surface + '1f');
      fade.addColorStop(.46, surface + '6e');
      fade.addColorStop(.72, surface + 'd1');
    }
    fade.addColorStop(1, surface);
    ctx.fillStyle = fade;
    ctx.fillRect(0, start, width, end - start);
  }
  const avatarLayer = avatarImage(view, avatar, opts);
  if (avatarLayer) {
    const box = avatarRect(view, device, width, height);
    ctx.drawImage(avatarLayer, box.x, box.y, box.size, box.size);
  }
  ctx.restore();
}

export function drawSourceMap(canvas, source, avatar, device, silhouette, text) {
  const { width, height } = fittedCanvas(source);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, width, height);
  drawLettering(ctx, width, height, text);

  for (const view of views) {
    const sceneHeight = viewHeight(view.id, device, width);
    const crop = cropWindow(view.id, device, width, sceneHeight, width / height);
    const rect = { x: crop.x * width, y: crop.y * height, w: crop.w * width, h: crop.h * height };
    if (view.id === silhouette) {
      const layer = avatarImage(view.id, avatar, { showAvatar: true, showFrame: false });
      if (layer) {
        const box = avatarRect(view.id, device, width, sceneHeight);
        const scale = rect.w / width;
        const mask = document.createElement('canvas');
        mask.width = mask.height = Math.max(1, Math.round(box.size * scale));
        const maskCtx = mask.getContext('2d');
        maskCtx.drawImage(layer, 0, 0, mask.width, mask.height);
        maskCtx.globalCompositeOperation = 'source-in';
        maskCtx.fillStyle = '#100d1db3';
        maskCtx.fillRect(0, 0, mask.width, mask.height);
        ctx.drawImage(mask, rect.x + box.x * scale, rect.y + box.y * scale);
      }
    }
    ctx.strokeStyle = view.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (view.id === 'circle') {
      ctx.ellipse(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w / 2, rect.h / 2, 0, 0, Math.PI * 2);
    } else {
      ctx.rect(rect.x + 1.5, rect.y + 1.5, rect.w - 3, rect.h - 3);
    }
    ctx.stroke();
  }
}
