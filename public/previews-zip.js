import { drawScene, viewHeight } from './art-layout.js';

const previews = [
  ['profile', 'perfil.png', 1024],
  ['card', 'tarjeta.png', 690],
  ['circle', 'miniatura.png', 105],
  ['marketplace', 'tienda.png', 420],
];

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// The PNGs are already compressed. Store them directly in a standard ZIP32 archive.
export function zipStore(files) {
  const data = [];
  const directory = [];
  const encoder = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  let directorySize = 0;

  for (const { name, bytes } of files) {
    const filename = encoder.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 filename
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc32(bytes), true);
    local.setUint32(18, bytes.byteLength, true);
    local.setUint32(22, bytes.byteLength, true);
    local.setUint16(26, filename.length, true);
    data.push(local, filename, bytes);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    // Both records share the fields from "version needed" through "extra field length".
    new Uint8Array(entry.buffer, 6).set(new Uint8Array(local.buffer, 4));
    entry.setUint32(42, offset, true);
    directory.push(entry, filename);
    directorySize += entry.byteLength + filename.length;
    offset += local.byteLength + filename.length + bytes.byteLength;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...data, ...directory, end], { type: 'application/zip' });
}

export async function exportViews(state, source, text) {
  const canvas = document.createElement('canvas');
  const files = [];
  for (const [view, name, width] of previews) {
    canvas.width = width;
    canvas.height = Math.round(viewHeight(view, state.device, width));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo crear la vista previa.');
    drawScene(ctx, view, state.device, 0, 0, width, canvas.height, source, state.avatar, state, text);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error(`No se pudo generar ${name}.`);
    files.push({ name, bytes: new Uint8Array(await blob.arrayBuffer()) });
  }
  return zipStore(files);
}
