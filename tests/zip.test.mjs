import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32 } from 'node:zlib';
import { exportViews, zipStore } from '../public/previews-zip.js';

async function readStoredEntries(blob) {
  assert.equal(blob.type, 'application/zip');
  const zip = Buffer.from(await blob.arrayBuffer());
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const count = zip.readUInt16LE(end + 10);
  assert.equal(zip.readUInt16LE(end + 8), count);
  let entry = zip.readUInt32LE(end + 16);
  assert.equal(entry + zip.readUInt32LE(end + 12), end);

  const files = [];
  for (let i = 0; i < count; i++) {
    assert.equal(zip.readUInt32LE(entry), 0x02014b50);
    const local = zip.readUInt32LE(entry + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    assert.equal(zip.readUInt16LE(local + 6), 0x0800);
    assert.equal(zip.readUInt16LE(local + 8), 0);
    const nameLength = zip.readUInt16LE(entry + 28);
    const name = zip.toString('utf8', entry + 46, entry + 46 + nameLength);
    assert.equal(zip.toString('utf8', local + 30, local + 30 + nameLength), name);
    const size = zip.readUInt32LE(entry + 24);
    assert.equal(zip.readUInt32LE(local + 18), size);
    assert.equal(zip.readUInt32LE(local + 22), size);
    const start = local + 30 + nameLength + zip.readUInt16LE(local + 28);
    const bytes = zip.subarray(start, start + size);
    assert.equal(zip.readUInt32LE(local + 14), crc32(bytes));
    assert.equal(zip.readUInt32LE(entry + 16), crc32(bytes));
    files.push({ name, bytes });
    entry += 46 + nameLength + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
  }
  assert.equal(entry, end);
  return files;
}

test('ZIP conserva los nombres UTF-8, los datos binarios y el CRC de cada entrada', async () => {
  const files = [
    { name: 'diseño.png', bytes: Buffer.from([137, 80, 78, 71, 0, 255]) },
    { name: 'prueba.png', bytes: Buffer.from('123456789') },
    { name: 'vacío.png', bytes: Buffer.alloc(0) },
  ];
  assert.deepEqual(await readStoredEntries(zipStore(files)), files);
});

test('La descarga incluye cuatro PNG con los tamaños de cada dispositivo', async t => {
  const ctx = {
    save() {}, translate() {}, beginPath() {}, arc() {}, rect() {}, clip() {}, fillRect() {}, restore() {},
  };
  const canvas = {
    getContext: () => ctx,
    toBlob(callback, type) {
      assert.equal(type, 'image/png');
      callback(new Blob([`${this.width}x${this.height}`]));
    },
  };
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  globalThis.document = { createElement: () => canvas };

  for (const [device, profile, card] of [
    ['desktop', '1024x317', '690x524'],
    ['mobile', '1024x867', '690x729'],
  ]) {
    const zip = await exportViews({ mode: 'none', device }, null, null);
    const entries = await readStoredEntries(zip);
    assert.deepEqual(entries.map(({ name, bytes }) => [name, bytes.toString()]), [
      ['perfil.png', profile], ['tarjeta.png', card], ['miniatura.png', '105x105'], ['tienda.png', '420x420'],
    ]);
  }
});
