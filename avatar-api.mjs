const upstreamTimeout = 8_000;

export class LookupError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function robloxJson(url, options = {}) {
  try {
    const response = await fetch(url, {
      ...options,
      redirect: 'manual',
      signal: AbortSignal.timeout(upstreamTimeout),
    });
    if (response.status === 429) {
      throw new LookupError(503, 'roblox_busy', 'Roblox limitó temporalmente las consultas. Intenta de nuevo en unos segundos.');
    }
    if (!response.ok) throw new Error(`Roblox HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (error instanceof LookupError) throw error;
    throw new LookupError(502, 'roblox_unavailable', 'No se pudo consultar Roblox. Intenta de nuevo en unos segundos.');
  }
}

function thumbnailUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const robloxCdn = url.hostname === 'rbxcdn.com' || url.hostname.endsWith('.rbxcdn.com');
    if (url.protocol === 'https:' && robloxCdn && !url.username && !url.password && !url.port) {
      return url.href;
    }
  } catch {
    // Ignore a malformed upstream URL.
  }
  return null;
}

async function readThumbnail(url, id) {
  const { data } = await robloxJson(url);
  const thumbnail = Array.isArray(data) ? data.find(item => item?.targetId === id) : null;
  const state = thumbnail?.state;
  return { state, url: state === 'Completed' ? thumbnailUrl(thumbnail.imageUrl) : null };
}

async function getThumbnail(id, kind, { background = false, frame = false, circle = false, size = '420x420' } = {}) {
  const url = new URL(`/v1/users/${kind}`, 'https://thumbnails.roblox.com');
  url.search = new URLSearchParams({
    userIds: String(id),
    size,
    format: 'Png',
    isCircular: String(circle),
    includeBackground: String(background),
  });
  if (kind === 'avatar-headshot') url.searchParams.set('includeProfileFrame', String(frame));

  return readThumbnail(url, id);
}

// Catalog backgrounds and their underlying PNGs have distinct asset IDs.
const fullBackgroundImageIds = new Map([
  [128422266252520, 74614733814759],
]);

function getBackgroundThumbnail(assetId, format, size = '930x480') {
  const url = new URL('/v1/assets', 'https://thumbnails.roblox.com');
  url.search = new URLSearchParams({
    assetIds: String(assetId),
    size,
    format,
    isCircular: 'false',
  });
  return readThumbnail(url, assetId).catch(() => null);
}

async function getProfileBackground(assetId) {
  const fullImageId = fullBackgroundImageIds.get(assetId);
  if (fullImageId) {
    const fullImage = await getBackgroundThumbnail(fullImageId, 'Png');
    if (fullImage?.url) {
      return { status: 'available', url: fullImage.url, variant: 'full' };
    }
  }

  // The JPEG of the catalog item is a centered crop, unlike the PNG of the image asset.
  const preview = await getBackgroundThumbnail(assetId, 'Jpeg');
  if (preview?.url) {
    return { status: 'available', url: preview.url, variant: 'preview' };
  }
  return { status: 'unavailable' };
}

async function getEquippedBackground(id) {
  const configUrl = new URL(`/v4/avatar/users/${id}`, 'https://avatar.roblox.com');
  // Selection type 5 requests the equipped background configuration.
  configUrl.searchParams.set('selectionTypes', '5');
  const config = (await robloxJson(configUrl))?.avatarConfigurations;
  if (config?.background === null) return { status: 'none' };

  const asset = config?.background?.backgroundAsset;
  if (!Number.isSafeInteger(asset?.id) || asset.id <= 0 || asset.assetType?.id !== 92) {
    return { status: 'unavailable' };
  }

  const [profile, marketplace] = await Promise.all([
    getProfileBackground(asset.id),
    getBackgroundThumbnail(asset.id, 'Png', '420x420'),
  ]);
  return { assetId: asset.id, ...profile, marketplaceThumbnail: marketplace?.url ?? null };
}

async function getAvatarProfile(id) {
  const url = new URL(`/v2/avatar/users/${id}/avatar`, 'https://avatar.roblox.com');
  const data = await robloxJson(url);
  const avatarType = data?.playerAvatarType === 'R6' || data?.playerAvatarType === 'R15'
    ? data.playerAvatarType
    : null;
  const raw = data?.scales;
  const scaleKeys = ['height', 'width', 'head', 'depth', 'proportion', 'bodyType'];
  let scales = null;
  if (raw && typeof raw === 'object') {
    const parsed = {};
    for (const key of scaleKeys) {
      if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) parsed[key] = raw[key];
    }
    if (Object.keys(parsed).length > 0) scales = parsed;
  }
  const assets = Array.isArray(data?.assets) ? data.assets : null;
  const bodyParts = assets ? {
    customTorso: assets.some(asset => asset?.assetType?.id === 27),
    customLeftLeg: assets.some(asset => asset?.assetType?.id === 30),
    customRightLeg: assets.some(asset => asset?.assetType?.id === 31),
    korbloxLeg: assets.some(
      asset => (asset?.assetType?.id === 30 || asset?.assetType?.id === 31)
        && typeof asset?.name === 'string' && /korblox/i.test(asset.name),
    ),
  } : null;
  return { avatarType, scales, bodyParts };
}

export async function getAvatar(username, includeOfficial) {
  const { data } = await robloxJson('https://users.roblox.com/v1/usernames/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }),
  });
  const user = Array.isArray(data) ? data[0] : null;
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0 || typeof user.name !== 'string') {
    throw new LookupError(404, 'user_not_found', 'No se encontró ese usuario de Roblox. Revisa el @usuario e intenta de nuevo.');
  }

  const { id, name, displayName } = user;
  const thumbnails = [
    getThumbnail(id, 'avatar', { size: '720x720' }),
    getThumbnail(id, 'avatar-headshot'),
    getThumbnail(id, 'avatar-headshot', { frame: true }),
  ];
  if (includeOfficial) {
    thumbnails.push(
      getThumbnail(id, 'avatar', { background: true }),
      getThumbnail(id, 'avatar-headshot', { background: true, frame: true, circle: true }),
      getThumbnail(id, 'avatar-headshot', { background: true, circle: true }),
    );
  }
  const equippedLookup = includeOfficial
    ? getEquippedBackground(id).catch(() => ({ status: 'unavailable' }))
    : null;
  const profileLookup = getAvatarProfile(id).catch(() => null);
  const [results, equippedBackground, avatarProfile] = await Promise.all([
    Promise.allSettled(thumbnails),
    equippedLookup,
    profileLookup,
  ]);
  const [fullBody, headshot, framedHeadshot, officialFullBody, officialHeadshot, officialHeadshotNoFrame] = results.map(
    result => result.status === 'fulfilled' ? result.value : null,
  );

  if (!fullBody?.url && !headshot?.url) {
    const failed = results.slice(0, 2).find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
    if ([fullBody, headshot].some(thumb => ['Pending', 'InReview', 'TemporarilyUnavailable'].includes(thumb?.state))) {
      throw new LookupError(503, 'avatar_pending', 'Roblox todavía está preparando las imágenes del avatar. Intenta de nuevo en unos segundos.');
    }
    throw new LookupError(422, 'avatar_unavailable', 'Roblox no tiene imágenes disponibles para ese avatar.');
  }

  const value = {
    id,
    username: name,
    displayName: typeof displayName === 'string' && displayName ? displayName : name,
    avatarType: avatarProfile?.avatarType ?? null,
    scales: avatarProfile?.scales ?? null,
    bodyParts: avatarProfile?.bodyParts ?? null,
    fullBody: fullBody?.url ?? null,
    headshot: headshot?.url ?? null,
    framedHeadshot: framedHeadshot?.url !== headshot?.url ? framedHeadshot?.url ?? null : null,
    officialFullBody: officialFullBody?.url ?? null,
    officialHeadshot: officialHeadshot?.url ?? null,
    officialHeadshotNoFrame: officialHeadshotNoFrame?.url ?? null,
    equippedBackground: equippedBackground?.url ?? null,
    equippedBackgroundAssetId: equippedBackground?.assetId ?? null,
    equippedBackgroundStatus: equippedBackground?.status ?? null,
    equippedBackgroundVariant: equippedBackground?.variant ?? null,
    marketplaceThumbnail: equippedBackground?.marketplaceThumbnail ?? null,
  };
  const cacheable = equippedBackground?.status !== 'unavailable'
    && results.every(result => result.status === 'fulfilled' && result.value.url);
  return { value, cacheable };
}

export function readAvatarQuery(url) {
  const username = url.searchParams.get('username')?.trim().replace(/^@/, '') ?? '';
  if (!/^[A-Za-z0-9_. -]{1,50}$/.test(username) || !/[A-Za-z0-9]/.test(username)) {
    throw new LookupError(400, 'invalid_username', 'Escribe un @usuario de Roblox válido.');
  }
  return {
    username,
    includeOfficial: url.searchParams.get('includeOfficial') === '1',
    refresh: url.searchParams.get('refresh') === '1',
  };
}
