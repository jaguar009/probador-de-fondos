import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceRect } from '../public/crop.js';

test('El formato 16:9 conserva toda la imagen y un cuadrado permite elegir el recorte', () => {
  assert.deepEqual(sourceRect(2560, 1440), { x: 0, y: 0, w: 2560, h: 1440 });
  assert.deepEqual(sourceRect(1440, 1440), { x: 0, y: 315, w: 1440, h: 810 });
  assert.deepEqual(sourceRect(1440, 1440, { y: 100 }), { x: 0, y: 630, w: 1440, h: 810 });
});

test('El recorte se mantiene dentro de la imagen para panorámicas, verticales y zoom', () => {
  for (const [width, height] of [[2560,1440], [3500,500], [780,1630], [1440,1440], [1613,913]]) {
    for (const zoom of [100, 110, 245, 400]) {
      for (const x of [0, 39, 100]) for (const y of [0, 50, 100]) {
        const r = sourceRect(width, height, { x, y, zoom });
        assert.ok(r.x >= -1e-8 && r.y >= -1e-8 && r.x + r.w <= width + 1e-8 && r.y + r.h <= height + 1e-8);
        assert.ok(Math.abs(r.w / r.h - 16/9) < 1e-8);
      }
    }
  }
});
