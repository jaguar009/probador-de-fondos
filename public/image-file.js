const MAX_BYTES = 20_000_000;
const MAX_PIXELS = 24_000_000;
const MAX_SIDE = 16_384;
const UNKNOWN_COLOR = 'Sin verificar';
const SRGB = 'sRGB';
const OTHER_COLOR = 'Perfil distinto de sRGB';
const MIME_TYPES = { JPG: 'image/jpeg', PNG: 'image/png', BMP: 'image/bmp' };
const textDecoder = new TextDecoder('latin1');

export async function inspectBackground(file, { profileImage = false } = {}) {
  if (!file?.size) throw new Error('Selecciona un archivo de imagen que no esté vacío.');
  if (file.size > MAX_BYTES) throw new Error('El archivo supera el límite de 20 MB.');

  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error('No se pudo leer el archivo. Vuelve a seleccionarlo para probarlo.');
  }
  const view = new DataView(bytes.buffer);
  if (profileImage && bytes.length >= 12 && decodeText(bytes, 0, 4) === 'RIFF'
      && decodeText(bytes, 8, 12) === 'WEBP') {
    const decoded = await decodeBackground(new Blob([file], { type: 'image/webp' }));
    const { naturalWidth: width, naturalHeight: height } = decoded.image;
    try {
      checkDimensions(width, height);
    } catch (error) {
      URL.revokeObjectURL(decoded.url);
      throw error;
    }
    return { ...decoded, width, height };
  }
  const image = readImage(bytes, view, file.name);
  const { format, width, height, alpha } = image;
  checkDimensions(width, height);

  const color = await image.readColor();
  const blob = format === 'TGA' ? await renderTga(image, bytes, view) : new Blob([file], { type: MIME_TYPES[format] });
  const { url, image: preview } = await decodeBackground(blob);

  const problems = [];
  const notes = [];
  if (width !== 2560 || height !== 1440) problems.push('Roblox requiere exactamente 2560 × 1440 píxeles.');
  if (image.rgb === false) problems.push('La imagen está en escala de grises, color indexado o CMYK. Exporta una versión RGB.');
  if (alpha) problems.push('El archivo contiene un canal alfa o información de transparencia. Aplana la imagen y exporta en RGB.');
  if (color === OTHER_COLOR) problems.push('El perfil de color detectado no es sRGB. Convierte la imagen a sRGB antes de publicarla.');
  if (preview.naturalWidth === height && preview.naturalHeight === width && width !== height) {
    problems.push('La orientación guardada rota la imagen. Aplica la rotación al archivo al exportarlo.');
  }
  if (color === UNKNOWN_COLOR) notes.push('No se pudo verificar el perfil de color. Elige sRGB al exportar el fondo.');
  if (image.ambiguousAlpha) notes.push('El archivo usa 32 bits y no declara un canal alfa. Para publicar, exporta un JPG o PNG RGB de 24 bits.');

  return { url, image: preview, format, width, height, bytes: file.size, alpha, rgb: image.rgb, color, problems, notes };
}

export function matchesBackground(first, second) {
  const ratio = image => image.naturalWidth / image.naturalHeight;
  if (Math.abs(ratio(first) / ratio(second) - 1) > .01) return false;
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 54;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.imageSmoothingQuality = 'high';

  const sample = image => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };

  try {
    const a = sample(first);
    const b = sample(second);
    let error = 0;
    let different = 0;
    for (let pixel = 0; pixel < a.length; pixel += 4) {
      const difference = Math.abs(a[pixel] - b[pixel]) + Math.abs(a[pixel + 1] - b[pixel + 1])
        + Math.abs(a[pixel + 2] - b[pixel + 2]);
      error += difference;
      if (difference > 45) different++;
    }
    const pixels = a.length / 4;
    // Allow resampling differences, but avoid assigning unrelated designs to Actual.
    return error < 15 * pixels && different < .03 * pixels;
  } catch {
    return false;
  }
}

function checkDimensions(width, height) {
  if (!width || !height || width < 0 || height < 0) {
    throw new Error('El archivo no contiene dimensiones de imagen válidas.');
  }
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new Error('La imagen es demasiado grande para la vista previa. Expórtala a 2560 × 1440 píxeles.');
  }
}

async function decodeBackground(blob) {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    return { url, image };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('El navegador no pudo abrir la imagen. Prueba a exportarla de nuevo como JPG o PNG.');
  }
}

function readImage(bytes, view, filename) {
  if (bytes.length >= 8 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return readPng(bytes, view);
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return readJpg(bytes, view);
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return readBmp(bytes, view);

  const tga = readTga(bytes, view);
  if (tga) return tga;
  if (/\.tga$/i.test(filename)) {
    throw new Error('El TGA está dañado o usa una variante no compatible. Exporta un TGA RGB de color verdadero o usa PNG.');
  }
  throw new Error('Formato de imagen no reconocido. Usa un archivo JPG, PNG, BMP o TGA.');
}

function readPng(bytes, view) {
  if (bytes.length < 33 || view.getUint32(8) !== 13 || decodeText(bytes, 12, 16) !== 'IHDR') {
    throw new Error('El encabezado del PNG está incompleto o no es válido.');
  }

  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const colorType = bytes[25];
  const rgb = colorType === 2 || colorType === 6;
  let alpha = colorType === 4 || colorType === 6;
  let declaredColor = UNKNOWN_COLOR;
  let compressedProfile;

  for (let offset = 33; offset + 12 <= bytes.length;) {
    const size = view.getUint32(offset);
    const type = decodeText(bytes, offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd + 4 > bytes.length || type === 'IDAT' || type === 'IEND') break;

    if (type === 'tRNS') alpha = true;
    if (type === 'sRGB' && size === 1) declaredColor = SRGB;
    if (type === 'cICP' && size === 4) {
      declaredColor = view.getUint32(dataStart) === 0x010d0001 ? SRGB : OTHER_COLOR;
    }
    if (type === 'iCCP') {
      const nameEnd = bytes.indexOf(0, dataStart);
      if (nameEnd > dataStart && nameEnd + 2 < dataEnd && bytes[nameEnd + 1] === 0) {
        compressedProfile = bytes.subarray(nameEnd + 2, dataEnd);
      }
    }
    offset = dataEnd + 4;
  }

  const readColor = async () => {
    if (declaredColor !== UNKNOWN_COLOR || !compressedProfile) return declaredColor;
    return readCompressedProfile(compressedProfile);
  };
  return { format: 'PNG', width, height, alpha, rgb, readColor };
}

function readJpg(bytes, view) {
  let width;
  let height;
  let rgb;
  const profileParts = [];
  let profilePartCount = 0;

  for (let offset = 2; offset + 3 < bytes.length;) {
    if (bytes[offset] !== 0xff) break;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) break;
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    const size = view.getUint16(offset);
    const start = offset + 2;
    const end = offset + size;
    if (size < 2 || end > bytes.length) break;

    const startOfFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (startOfFrame && end - start >= 6) {
      height = view.getUint16(start + 1);
      width = view.getUint16(start + 3);
      rgb = bytes[start + 5] === 3;
    }

    if (marker === 0xe2 && end - start >= 14 && decodeText(bytes, start, start + 12) === 'ICC_PROFILE\0') {
      const part = bytes[start + 12];
      const total = bytes[start + 13];
      if (part > 0 && part <= total && (profilePartCount === 0 || profilePartCount === total)) {
        profilePartCount = total;
        profileParts[part - 1] = bytes.subarray(start + 14, end);
      }
    }
    offset = end;
  }

  const readColor = () => {
    if (!profilePartCount || profileParts.filter(Boolean).length !== profilePartCount) return UNKNOWN_COLOR;

    const size = profileParts.reduce((total, part) => total + part.length, 0);
    const profile = new Uint8Array(size);
    let offset = 0;
    for (const part of profileParts) {
      profile.set(part, offset);
      offset += part.length;
    }
    return readIccProfile(profile);
  };
  return { format: 'JPG', width, height, alpha: false, rgb, readColor };
}

function readBmp(bytes, view) {
  if (bytes.length < 26) throw new Error('El encabezado del BMP está incompleto.');
  const size = view.getUint32(14, true);
  if (size === 12) {
    const width = view.getUint16(18, true);
    const height = view.getUint16(20, true);
    const rgb = view.getUint16(24, true) > 8;
    return { format: 'BMP', width, height, alpha: false, rgb, readColor: () => UNKNOWN_COLOR };
  }
  if (size < 40 || size + 14 > bytes.length) throw new Error('El encabezado del BMP no es válido.');

  const width = view.getInt32(18, true);
  const height = Math.abs(view.getInt32(22, true));
  const bits = view.getUint16(28, true);
  const compression = view.getUint32(30, true);
  const alpha = (size >= 56 && view.getUint32(66, true) !== 0) || compression === 6;
  const colorSpace = size >= 108 ? view.getUint32(70, true) : undefined;
  const readColor = () => {
    if (colorSpace === 0x73524742) return SRGB;
    if (size < 124 || colorSpace !== 0x4d424544) return UNKNOWN_COLOR;
    const start = 14 + view.getUint32(126, true);
    const end = start + view.getUint32(130, true);
    if (start < 14 + size || end > bytes.length) return UNKNOWN_COLOR;
    return readIccProfile(bytes.subarray(start, end));
  };
  return { format: 'BMP', width, height, alpha, rgb: bits > 8, ambiguousAlpha: bits === 32 && !alpha, readColor };
}

function readTga(bytes, view) {
  if (bytes.length < 18 || bytes[1] !== 0 || ![2, 10].includes(bytes[2]) || ![15, 16, 24, 32].includes(bytes[16])) {
    return null;
  }
  const width = view.getUint16(12, true);
  const height = view.getUint16(14, true);
  const descriptor = bytes[17];
  const depth = bytes[16];
  const hasFooter = bytes.length >= 44 && decodeText(bytes, bytes.length - 18, bytes.length) === 'TRUEVISION-XFILE.\0';
  const footer = bytes.length - (hasFooter ? 26 : 0);
  const extension = hasFooter ? view.getUint32(footer, true) : 0;
  const developer = hasFooter ? view.getUint32(footer + 4, true) : 0;
  const start = 18 + bytes[0];
  const dataEnd = Math.min(footer, ...[extension, developer].filter(offset => offset >= start));
  const extensionFlags = extension >= start && extension + 495 <= footer ? bytes[extension + 494] : 0;
  const alpha = (descriptor & 0x0f) !== 0 || extensionFlags === 3 || extensionFlags === 4;

  if (start >= dataEnd || (descriptor & 0xc0) !== 0) {
    throw new Error('Este TGA está incompleto o usa un orden de píxeles no compatible.');
  }

  return {
    format: 'TGA', width, height, alpha, depth, start, dataEnd,
    compressed: bytes[2] === 10,
    topOrigin: Boolean(descriptor & 0x20),
    rightOrigin: Boolean(descriptor & 0x10),
    premultiplied: extensionFlags === 4,
    ambiguousAlpha: depth === 32 && !alpha,
    readColor: () => UNKNOWN_COLOR,
  };
}

async function renderTga(image, bytes, view) {
  const { width, height, alpha, depth, compressed, start, dataEnd, topOrigin, rightOrigin, premultiplied } = image;
  const count = width * height;
  const bytesPerPixel = Math.ceil(depth / 8);
  const rgba = new Uint8ClampedArray(count * 4);
  let cursor = start;
  let pixel = 0;

  while (pixel < count) {
    const packet = compressed && cursor < dataEnd ? bytes[cursor++] : 0;
    const repeated = (packet & 0x80) !== 0;
    const length = compressed ? (packet & 0x7f) + 1 : count;
    if (pixel + length > count || cursor + (repeated ? 1 : length) * bytesPerPixel > dataEnd) {
      throw new Error('Los datos de píxeles del TGA están incompletos o dañados.');
    }

    for (let item = 0; item < length; item++, pixel++) {
      const source = cursor + (repeated ? 0 : item * bytesPerPixel);
      let red, green, blue, opacity;
      if (bytesPerPixel === 2) {
        const packed = view.getUint16(source, true);
        red = expand5Bits((packed >> 10) & 31);
        green = expand5Bits((packed >> 5) & 31);
        blue = expand5Bits(packed & 31);
        opacity = alpha && (packed & 0x8000) === 0 ? 0 : 255;
      } else {
        blue = bytes[source];
        green = bytes[source + 1];
        red = bytes[source + 2];
        opacity = alpha && bytesPerPixel === 4 ? bytes[source + 3] : 255;
      }

      const column = pixel % width;
      const row = Math.floor(pixel / width);
      const x = rightOrigin ? width - 1 - column : column;
      const y = topOrigin ? row : height - 1 - row;
      const address = (y * width + x) * 4;
      const scale = premultiplied && opacity > 0 ? 255 / opacity : 1;
      rgba[address] = red * scale;
      rgba[address + 1] = green * scale;
      rgba[address + 2] = blue * scale;
      rgba[address + 3] = opacity;
    }
    cursor += (repeated ? 1 : length) * bytesPerPixel;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('El navegador no pudo crear la vista previa del TGA.');
  context.putImageData(new ImageData(rgba, width, height), 0, 0);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('El navegador no pudo convertir el TGA para la vista previa.');
  return blob;
}

function expand5Bits(value) {
  return (value << 3) | (value >> 2);
}

function decodeText(bytes, start, end) {
  return textDecoder.decode(bytes.subarray(start, end));
}

async function readCompressedProfile(bytes) {
  if (typeof DecompressionStream !== 'function') return UNKNOWN_COLOR;
  const limit = 1024 * 1024;
  const profile = new Uint8Array(limit);
  try {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return readIccProfile(profile.subarray(0, size));
      if (size + value.length > limit) {
        await reader.cancel();
        return UNKNOWN_COLOR;
      }
      profile.set(value, size);
      size += value.length;
    }
  } catch {
    return UNKNOWN_COLOR;
  }
}

function readIccProfile(bytes) {
  if (bytes.length < 132 || decodeText(bytes, 36, 40) !== 'acsp') return UNKNOWN_COLOR;
  if (decodeText(bytes, 16, 20) !== 'RGB ') return OTHER_COLOR;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tags = view.getUint32(128);
  const tagEnd = 132 + tags * 12;
  if (tagEnd > bytes.length) return UNKNOWN_COLOR;

  for (let tag = 132; tag < tagEnd; tag += 12) {
    if (decodeText(bytes, tag, tag + 4) !== 'desc') continue;
    const start = view.getUint32(tag + 4);
    const end = start + view.getUint32(tag + 8);
    if (start < tagEnd || end > bytes.length || end - start < 12) continue;

    const type = decodeText(bytes, start, start + 4);
    let description = '';
    if (type === 'desc') {
      const size = view.getUint32(start + 8);
      description = decodeText(bytes, start + 12, Math.min(end, start + 12 + size));
    } else if (type === 'mluc' && end - start >= 28 && view.getUint32(start + 8) > 0) {
      const size = view.getUint32(start + 20);
      const recordStart = start + view.getUint32(start + 24);
      if (recordStart >= start + 28 && recordStart + size <= end) {
        description = new TextDecoder('utf-16be').decode(bytes.subarray(recordStart, recordStart + size));
      }
    }

    if (/\bsRGB\b/i.test(description)) return SRGB;
    if (/(Adobe\s*RGB|Display\s*P3|ProPhoto|DCI\s*-?\s*P3|Rec\.?\s*2020)/i.test(description)) return OTHER_COLOR;
  }

  return UNKNOWN_COLOR;
}
