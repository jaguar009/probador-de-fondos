import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

async function serverOrigin(server) {
  for await (const line of createInterface({ input: server.stdout })) {
    const origin = line.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (origin) return origin[0];
  }
  throw new Error('El servidor local no arrancó.');
}

function squarePng(page, size) {
  return page.evaluate(side => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#101521';
    ctx.fillRect(0, 0, side, side);
    return canvas.toDataURL('image/png');
  }, size);
}

async function checkAvatars(page, origin) {
  const image = await squarePng(page, 64);
  const queries = [];
  const delayed = Promise.withResolvers();
  const api = '**/api/avatar?*';
  await page.route(api, async route => {
    const query = Object.fromEntries(new URL(route.request().url()).searchParams);
    queries.push(query);
    const { username } = query;
    if (username === 'Lento') await delayed.promise;
    const json = {
      id: username === 'Roblox' ? 1 : 2, username, displayName: username,
      fullBody: image, headshot: image, equippedBackgroundStatus: 'none',
    };
    await route.fulfill({ json });
  });

  const username = page.locator('#username');
  const search = page.locator('#search');
  const favorite = page.locator('#avatar-favorite');
  const picker = page.locator('#avatar-favorites');
  const ready = () => page.locator('#avatar-status[data-tone="success"]').waitFor();
  await page.goto(origin);
  await ready();

  // Mantener la respuesta pendiente hasta editar el campo evita depender de la velocidad de la red.
  await username.fill('Lento');
  const [request] = await Promise.all([page.waitForRequest(api), search.click()]);
  const aborted = page.waitForEvent('requestfailed', { predicate: failed => failed === request });
  await username.fill('Prueba');
  delayed.resolve();
  assert.match((await aborted).failure().errorText, /ABORTED/);
  assert.equal(await username.inputValue(), 'Prueba');
  assert.ok(await search.isEnabled());

  await search.click();
  await ready();
  assert.equal(queries.at(-1).username, 'Prueba');
  assert.equal(queries.at(-1).refresh, undefined, 'Buscar debe permitir la caché del servidor.');
  await page.locator('#avatar-refresh').click();
  await ready();
  assert.equal(queries.at(-1).refresh, '1');
  await favorite.click();
  assert.equal(await favorite.getAttribute('aria-pressed'), 'true');
  await page.reload();
  await ready();
  await picker.selectOption('Prueba');
  await ready();
  assert.equal(queries.at(-1).username, 'Prueba');
  assert.equal(queries.at(-1).refresh, undefined);
  assert.equal(await favorite.getAttribute('aria-pressed'), 'true');
  await favorite.click();
  assert.ok(await picker.isHidden());
}

async function checkExport(page) {
  const png = await squarePng(page, 1024);
  await page.locator('#background-file').setInputFiles({
    name: 'cuadrado.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64'),
  });
  await page.locator('#file-name').filter({ hasText: 'cuadrado.png' }).waitFor();
  if (await page.locator('#text-tools').getAttribute('open') === null) {
    await page.locator('#text-tools > summary').click();
  }
  await page.locator('#design-text').fill('PRUEBA DE TEXTO');
  await page.locator('#design-y').fill('20');
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.locator('#export-background').click(),
  ]);
  const jpg = await readFile(await download.path());
  assert.equal(jpg.readUInt16BE(0), 0xffd8, 'Se esperaba un JPG.');

  // En el fondo oscuro solo el texto produce píxeles claros alrededor del 20 % de la altura final.
  const result = await page.evaluate(async data => {
    const image = new Image();
    image.src = 'data:image/jpeg;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(580, 200, 1400, 176).data;
    let bright = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 180 && pixels[i + 1] > 180 && pixels[i + 2] > 180) bright++;
    }
    return { width: canvas.width, height: canvas.height, bright };
  }, jpg.toString('base64'));
  assert.deepEqual([result.width, result.height], [2560, 1440]);
  assert.ok(result.bright > 1500 && result.bright < 60000,
    'El JPG debe conservar el texto claro sobre el fondo oscuro a un 20 % de altura.');
}

async function checkStudio(page) {
  const input = name => page.locator('#' + name);
  const waitSaved = () => input('save-status').filter({ hasText: 'Guardado en este navegador' }).waitFor({ state: 'attached' });
  await waitSaved();
  await input('design-text').fill('CAMBIO');
  await waitSaved();
  await input('undo').click();
  assert.equal(await input('design-text').inputValue(), 'PRUEBA DE TEXTO');
  await input('redo').click();
  assert.equal(await input('design-text').inputValue(), 'CAMBIO');
  await input('layer-add-text').click();
  await input('layer-text').fill('CAPA DOS');
  await input('crop-zoom').fill('150');
  await waitSaved();
  await page.reload();
  await input('save-status').filter({ hasText: 'Borrador recuperado' }).waitFor({ state: 'attached' });
  assert.equal(await input('layer-text').inputValue(), 'CAPA DOS');
  assert.equal(await input('design-text').inputValue(), 'CAMBIO');
  assert.equal(await input('crop-zoom').inputValue(), '150');
  assert.equal(await input('file-name').textContent(), 'cuadrado.png');
  await page.locator('.work-tabs a[href="#compare-tools"]').click();
  const png = await squarePng(page, 512);
  await input('compare-file').setInputFiles({
    name: 'B.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64'),
  });
  await page.locator('#swipe-view input').fill('70');
  await page.locator('#swipe-view select').selectOption('circle');
  assert.equal(await page.locator('#swipe-view input').inputValue(), '70');
  await page.locator('.export-menu summary').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.locator('[data-export="zip"]').click(),
  ]);
  const zip = await readFile(await download.path());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt16LE(zip.length - 12), 4);
}

const server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
  env: { ...process.env, PORT: '0' }, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
});
let browser;
try {
  const origin = await serverOrigin(server);
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const page = await browser.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await checkAvatars(page, origin);
  await checkExport(page);
  await checkStudio(page);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => scrollTo(0, 0));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.ok((await page.locator('.profile-scene').boundingBox()).y < 300);
  }
  assert.deepEqual(errors, []);
  console.log('OK · Búsquedas, favoritos, JPG, historial, borrador, capas, A/B, ZIP y vista móvil.');
} finally {
  server.kill();
  await browser?.close();
}
