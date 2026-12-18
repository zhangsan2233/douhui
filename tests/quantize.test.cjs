// Run directly with node tests/quantize.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../quantize.js');
globalThis.window = {};
require('../palette.js');
const mard = window.BEAD_PALETTES[0].colors;
const convert = globalThis.quantizeBeads;
const card = ['#000000', '#FFFFFF', '#FF0000', '#0000FF', '#808080', '#555555', '#AAAAAA', '#00FF00']
  .map((hex, i) => ({ code: String(i), hex }));

function image(width, height, fn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const v = fn(p % width, Math.floor(p / width));
    if (Array.isArray(v)) data.set(v, p * 4);
    else {
      const rgb = parseInt(card[v].hex.slice(1), 16);
      data.set([rgb >> 16, rgb >> 8 & 255, rgb & 255, 255], p * 4);
    }
  }
  return { width, height, data };
}

test('row-major returns ordinary arrays and retains palette indices', () => {
  const img = image(4, 2, (x, y) => y * 4 + x);
  for (const mode of ['auto', 'art', 'photo', 'pixel', 'grid']) {
    assert.deepEqual(convert(img, 4, 2, card, { mode }), [0, 1, 2, 3, 4, 5, 6, 7]);
  }
  assert.deepEqual(convert(image(2, 1, x => x), 4, 2, card, { mode: 'pixel' }), [0,0,1,1,0,0,1,1]);
});

test('fractional area averaging, alpha and dark outline bias', () => {
  const stripes = image(3, 1, x => x % 2);
  assert.deepEqual(convert(stripes, 2, 1, card, { mode: 'photo' }), [5, 5]);
  const ink = image(3, 1, x => x === 1 ? 0 : 1);
  assert.deepEqual(convert(ink, 1, 1, card, { mode: 'art' }), [0]);
  assert.deepEqual(convert(ink, 1, 1, card, { mode: 'photo' }), [6]);
  const alpha = image(4, 1, x => x === 1 ? 2 : [0,0,255,0]);
  assert.deepEqual(convert(alpha, 2, 1, card), [2, -1]);
});

test('grid samples swatches through borders, bright/dark labels and transparent holes', () => {
  const img = image(80, 32, (x, y) => {
    const i = x % 20, j = y % 16, id = Math.floor(x/20) + Math.floor(y/16) * 4;
    if (i < 2 || i >= 18 || j < 2 || j >= 14) return 0;
    if (i >= 3 && i <= 16 && j >= 4 && j <= 11) return id === 0 ? 1 : 0;
    return id === 4 ? [255, 0, 0, 0] : id;
  });
  assert.deepEqual(convert(img, 4, 2, card, { mode: 'grid' }), [0,1,2,3,-1,5,6,7]);
});

test('grid removes a blank border only after filtering grid lines', () => {
  const img = image(20, 20, (x, y) => {
    if (x % 4 === 0 || y % 4 === 0) return 0;
    return x >= 8 && x < 12 && y >= 8 && y < 12 ? 2 : 1;
  });
  const result = convert(img, 5, 5, card, { mode: 'grid', removeBg: true });
  assert.equal(result[12], 2);
  assert.equal(result.filter(c => c === -1).length, 24);
});

test('removal follows only edge-connected regions, preserves transparent cutouts', () => {
  const ring = image(5, 5, (x, y) => Math.max(Math.abs(x-2), Math.abs(y-2)) === 1 ? 0 : 1);
  const grid = convert(ring, 5, 5, card, { removeBg: true });
  assert.equal(grid[12], 1);
  assert.equal(grid.filter(c => c === -1).length, 16);
  assert.equal(grid.filter(c => c === 0).length, 8);
  const clear = image(5, 5, () => [255, 0, 0, 0]);
  assert.deepEqual(convert(clear, 2, 2, card, { removeBg: true, limit: 1 }), [-1, -1, -1, -1]);
});

test('cleanup removes a speckle while preserving continuous strokes and alpha', () => {
  const dot = image(5, 5, (x, y) => x === 2 && y === 2 ? 0 : 1);
  assert.equal(convert(dot, 5, 5, card, { cleanup: 0 })[12], 0);
  assert.equal(convert(dot, 5, 5, card, { cleanup: 100 })[12], 1);
  const line = image(5, 5, (x, y) => x === 2 ? 0 : y === 4 ? [0,0,0,0] : 1);
  assert.deepEqual(convert(line, 5, 5, card, { cleanup: 100 }), convert(line, 5, 5, card));
});

test('tone controls run before palette projection', () => {
  const img = image(1, 1, () => 4);
  assert.deepEqual(convert(img, 1, 1, card, { brightness: -50 }), [0]);
  assert.deepEqual(convert(img, 1, 1, card, { brightness: 50 }), [1]);
  const dark = image(1, 1, () => [60,60,60,255]);
  assert.deepEqual(convert(dark, 1, 1, card), [5]);
  assert.deepEqual(convert(dark, 1, 1, card, { contrast: 50 }), [0]);
});

test('MARD palette round-trip, including any duplicate reference RGBs', () => {
  const img = image(mard.length, 1, x => {
    const rgb = parseInt(mard[x].hex.slice(1), 16);
    return [rgb >> 16, rgb >> 8 & 255, rgb & 255, 255];
  });
  const grid = convert(img, mard.length, 1, mard);
  assert.deepEqual(grid.map(i => mard[i].hex), mard.map(c => c.hex));
});

test('real palette limits and deterministic results at non-integer scales', () => {
  const img = image(169, 127, (x,y) => [x*1.5, y*2, (x+y)*0.8, x < 10 ? 0 : 255]);
  const bytes = img.data.slice();
  for (const mode of ['auto', 'photo', 'art', 'pixel', 'grid']) {
    for (const limit of [1, 2, 8, 32, 291]) {
      const opts = { mode, limit, cleanup: 35 };
      const grid = convert(img, 54, 41, mard, opts);
      assert.equal(grid.length, 54 * 41);
      assert(grid.every(c => Number.isInteger(c) && c >= -1 && c < mard.length));
      const ids = new Set(grid);
      assert(ids.delete(-1));
      assert(ids.size <= limit && ids.size > 0);
      assert.deepEqual(grid, convert(img, 54, 41, mard, opts));
    }
  }
  assert.deepEqual(img.data, bytes);
});

test('invalid inputs fail early', () => {
  const img = image(1, 1, () => 0);
  assert.throws(() => convert(img, 0, 1, card), RangeError);
  assert.throws(() => convert(img, 1, 1, []), RangeError);
  assert.throws(() => convert(img, 1, 1, [{ hex: '#ABC' }]), TypeError);
});
