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
// Crop measured against Roblox's public circular thumbnails (standard/short vs tall avatars).
export const circlePlacement = { zoom: 2.28, x: .510, y: .545 };
export const circlePresets = {
  standard: { zoom: 2.28, x: .510, y: .545 },
  tall: { zoom: 2.12, x: .513, y: .325 },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function circlePlacementFromHeight(level) {
  const t = clamp(Number(level) || 0, -20, 120) / 100;
  const standard = circlePresets.standard;
  const tall = circlePresets.tall;
  return {
    zoom: clamp(standard.zoom + t * (tall.zoom - standard.zoom), 1.92, 2.38),
    x: clamp(standard.x + t * (tall.x - standard.x), .49, .54),
    y: clamp(standard.y - t * (standard.y - tall.y), .24, .68),
  };
}

export function heightLevelFromCirclePlacement(placement = circlePlacement) {
  const standard = circlePresets.standard;
  const tall = circlePresets.tall;
  const t = (standard.y - placement.y) / (standard.y - tall.y);
  return Math.round(clamp(t * 100, -20, 120));
}

export function estimateCirclePlacementFromScales(scales, avatarType, bodyParts = null) {
  if (!scales || avatarType === 'R6') return { ...circlePresets.standard, source: 'default' };
  const height = typeof scales.height === 'number' ? scales.height : 1;
  const bodyType = clamp(typeof scales.bodyType === 'number' ? scales.bodyType : 0, 0, 1);
  const proportion = clamp(typeof scales.proportion === 'number' ? scales.proportion : 0, 0, 1);
  const fullCustomLegs = Boolean(bodyParts?.customLeftLeg && bodyParts?.customRightLeg && !bodyParts?.korbloxLeg);
  // BodyTypeScale transitions sublinearly between Classic R15 and Rthro, while full custom slender legs add full tall-rig height.
  const bodyCurve = (bodyType * 1.42) / (bodyType + .42);
  const legFactor = fullCustomLegs ? 1.05 : .62;
  const rawDelta = (height - 1) * 1.7 + bodyCurve * legFactor + proportion * bodyType * .06;
  if (Math.abs(rawDelta) < .05 && bodyType < .05) return { ...circlePresets.standard, source: 'default' };
  const level = clamp(rawDelta * 100, -20, 110);
  return { ...circlePlacementFromHeight(level), source: 'scales' };
}

export function resolveCirclePlacement(avatar, override) {
  if (override?.mode === 'standard') return { ...circlePresets.standard, source: 'preset' };
  if (override?.mode === 'tall') return { ...circlePresets.tall, source: 'preset' };
  if (override?.mode === 'manual' && typeof override.level === 'number') {
    return { ...circlePlacementFromHeight(override.level), source: 'manual' };
  }
  if (avatar?.calibratedCircle) return { ...avatar.calibratedCircle, source: 'calibrated' };
  return estimateCirclePlacementFromScales(avatar?.scales, avatar?.avatarType, avatar?.bodyParts);
}

// Estimate the actual 3D Roblox circular camera crop for this avatar by matching
// background-only pixels in its official headshot against its equipped background.
export function calibrateCirclePlacement(headshotBg, headshotMask, referenceBg, coverage = 1, hasFrame = false) {
  if (!headshotBg || !headshotMask || !referenceBg) return null;
  if (!headshotBg.naturalWidth || !headshotMask.naturalWidth || !referenceBg.naturalWidth) return null;

  const hsSize = 96;
  const refW = 280;
  const refRatio = referenceBg.naturalWidth / referenceBg.naturalHeight;
  const refH = Math.max(1, Math.round(refW / refRatio));

  let hsPixels;
  let maskPixels;
  let refPixels;
  try {
    const hsCanvas = document.createElement('canvas');
    hsCanvas.width = hsCanvas.height = hsSize;
    const hsCtx = hsCanvas.getContext('2d', { willReadFrequently: true });
    hsCtx.drawImage(headshotBg, 0, 0, hsSize, hsSize);
    hsPixels = hsCtx.getImageData(0, 0, hsSize, hsSize).data;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = maskCanvas.height = hsSize;
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    maskCtx.drawImage(headshotMask, 0, 0, hsSize, hsSize);
    maskPixels = maskCtx.getImageData(0, 0, hsSize, hsSize).data;

    const refCanvas = document.createElement('canvas');
    refCanvas.width = refW;
    refCanvas.height = refH;
    const refCtx = refCanvas.getContext('2d', { willReadFrequently: true });
    refCtx.drawImage(referenceBg, 0, 0, refW, refH);
    refPixels = refCtx.getImageData(0, 0, refW, refH).data;
  } catch {
    return null;
  }

  const maxRadius = hasFrame ? .85 : .92;
  const half = (hsSize - 1) / 2;
  const sampleX = [];
  const sampleY = [];
  const sampleLuma = [];
  let sum = 0;

  for (let py = 1; py < hsSize - 1; py++) {
    const dy = (py - half) / half;
    for (let px = 1; px < hsSize - 1; px++) {
      const dx = (px - half) / half;
      if (dx * dx + dy * dy > maxRadius * maxRadius) continue;
      const idx = (py * hsSize + px) * 4;
      if (maskPixels[idx + 3] >= 10 || hsPixels[idx + 3] < 230) continue;
      const luma = .299 * hsPixels[idx] + .587 * hsPixels[idx + 1] + .114 * hsPixels[idx + 2];
      sampleX.push((px + .5) / hsSize);
      sampleY.push((py + .5) / hsSize);
      sampleLuma.push(luma);
      sum += luma;
    }
  }

  const count = sampleLuma.length;
  if (count < 120) return null;

  const mean = sum / count;
  let variance = 0;
  for (let i = 0; i < count; i++) {
    const d = sampleLuma[i] - mean;
    variance += d * d;
  }
  const std = Math.sqrt(variance / count);
  if (std < 4.5) return null;

  const hsLuma = Float32Array.from(sampleLuma);

  const refLuma = new Float32Array(refW * refH);
  for (let i = 0, p = 0; i < refLuma.length; i++, p += 4) {
    refLuma[i] = .299 * refPixels[p] + .587 * refPixels[p + 1] + .114 * refPixels[p + 2];
  }

  const fullRatio = coverage < 1 ? 16 / 9 : refRatio;
  const sxArr = Float32Array.from(sampleX);
  const syArr = Float32Array.from(sampleY);
  const refSamples = new Float32Array(count);
  const validMask = new Uint8Array(count);

  function evaluateCandidate(zoom, x, y) {
    const fullHeight = Math.max(zoom, 1 / fullRatio);
    const fullWidth = fullHeight * fullRatio;
    const fullLeft = (1 - fullWidth) * x;
    const fullTop = (1 - fullHeight) * y;
    const sourceHeight = fullHeight * coverage;
    const sourceWidth = sourceHeight * refRatio;
    const sourceLeft = fullLeft + (fullWidth - sourceWidth) / 2;
    const sourceTop = fullTop + (fullHeight - sourceHeight) / 2;

    let valid = 0;
    let rSum = 0;
    let hSum = 0;
    let absDiff = 0;
    for (let i = 0; i < count; i++) {
      const fx = ((sxArr[i] - sourceLeft) / sourceWidth) * (refW - 1);
      const fy = ((syArr[i] - sourceTop) / sourceHeight) * (refH - 1);
      if (fx < 0 || fx >= refW - 1 || fy < 0 || fy >= refH - 1) {
        validMask[i] = 0;
        continue;
      }
      const x0 = fx | 0;
      const y0 = fy | 0;
      const dx = fx - x0;
      const dy = fy - y0;
      const row0 = y0 * refW + x0;
      const row1 = row0 + refW;
      const top = refLuma[row0] * (1 - dx) + refLuma[row0 + 1] * dx;
      const bot = refLuma[row1] * (1 - dx) + refLuma[row1 + 1] * dx;
      const rv = top * (1 - dy) + bot * dy;
      const hv = hsLuma[i];
      validMask[i] = 1;
      refSamples[i] = rv;
      rSum += rv;
      hSum += hv;
      absDiff += Math.abs(rv - hv);
      valid++;
    }
    if (valid < count * .72) return { score: -Infinity, corr: -1 };

    const rMean = rSum / valid;
    const hMean = hSum / valid;
    let cov = 0;
    let rVar = 0;
    let hVar = 0;
    for (let i = 0; i < count; i++) {
      if (!validMask[i]) continue;
      const dr = refSamples[i] - rMean;
      const dh = hsLuma[i] - hMean;
      cov += dr * dh;
      rVar += dr * dr;
      hVar += dh * dh;
    }
    const denom = Math.sqrt(rVar * hVar);
    if (denom <= 1e-5) return { score: -Infinity, corr: -1 };
    const corr = cov / denom;
    const mae = absDiff / valid;
    return { score: corr - .012 * mae, corr };
  }

  let best = { score: -Infinity, corr: -1, zoom: circlePlacement.zoom, x: circlePlacement.x, y: circlePlacement.y };
  for (let zoom = 1.90; zoom <= 2.465; zoom += .056) {
    for (let y = .12; y <= .825; y += .05) {
      for (let x = .47; x <= .555; x += .02) {
        const res = evaluateCandidate(zoom, x, y);
        if (res.score > best.score) best = { score: res.score, corr: res.corr, zoom, x, y };
      }
    }
  }

  const coarse = best;
  for (let zoom = coarse.zoom - .06; zoom <= coarse.zoom + .061; zoom += .02) {
    const z = clamp(zoom, 1.88, 2.46);
    for (let y = coarse.y - .05; y <= coarse.y + .051; y += .015) {
      const cy = clamp(y, .08, .85);
      for (let x = coarse.x - .024; x <= coarse.x + .025; x += .008) {
        const cx = clamp(x, .46, .56);
        const res = evaluateCandidate(z, cx, cy);
        if (res.score > best.score) best = { score: res.score, corr: res.corr, zoom: z, x: cx, y: cy };
      }
    }
  }

  if (best.corr < .48) return null;
  return {
    zoom: Math.round(best.zoom * 1000) / 1000,
    x: Math.round(best.x * 1000) / 1000,
    y: Math.round(best.y * 1000) / 1000,
    score: Math.round(best.corr * 1000) / 1000,
    source: 'calibrated',
  };
}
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
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const scale = edge / Math.max(width, height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function viewHeight(view, device, width) {
  if (view === 'circle' || view === 'marketplace') return width;
  if (view === 'card') return width * cardPlacement[device].height;
  return width * (device === 'mobile' ? mobileProfileHeight : 300 / 970);
}

// Match the image placement in styles.css.
export function cropWindow(view, device, width, height, imageRatio, coverage = 1, desktopPreviewOffset, circleOverride) {
  const marketplace = view === 'marketplace';
  const { zoom, x, y } = view === 'profile'
    ? { zoom: 2.5, x: .5, y: .64 }
    : marketplace ? { zoom: coverage < 1 ? 1 : marketplaceZoom, x: .5, y: .5 } : (circleOverride || circlePlacement);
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
    const circleForAvatar = view === 'circle'
      ? (avatar?.id === opts.equippedAvatarId && opts.circlePlacement
        ? opts.circlePlacement
        : resolveCirclePlacement(avatar))
      : undefined;
    const crop = cropWindow(view, device, width, height, (source.naturalWidth || source.width) / (source.naturalHeight || source.height), coverage, desktopPreviewOffset, circleForAvatar);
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

export function drawSourceMap(canvas, source, avatar, device, silhouette, text, circleOverride, safeZone = false) {
  const { width, height } = fittedCanvas(source);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, width, height);
  drawLettering(ctx, width, height, text);

  // Dim everything except the intersection of all four crop paths.
  const mask = safeZone && document.createElement('canvas');
  if (mask) {
    mask.width = width;
    mask.height = height;
    const shade = mask.getContext('2d');
    shade.fillStyle = 'rgba(4,8,16,.72)';
    shade.fillRect(0, 0, width, height);
  }

  for (const view of views) {
    const sceneHeight = viewHeight(view.id, device, width);
    const crop = cropWindow(view.id, device, width, sceneHeight, width / height, 1, undefined, view.id === 'circle' ? circleOverride : undefined);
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
    const path = new Path2D();
    if (view.id === 'circle') {
      path.ellipse(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w / 2, rect.h / 2, 0, 0, Math.PI * 2);
    } else {
      path.rect(rect.x, rect.y, rect.w, rect.h);
    }
    if (mask) mask.getContext('2d').clip(path);
    ctx.strokeStyle = view.color;
    ctx.lineWidth = 3;
    ctx.stroke(path);
  }
  if (mask) {
    mask.getContext('2d').clearRect(0, 0, width, height);
    ctx.drawImage(mask, 0, 0);
  }
}
