import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skinShare } from '../../src/lib/image/skin.js';

function patch(colours) {
  const data = new Uint8ClampedArray(colours.length * 4);
  colours.forEach(([r, g, b], i) => data.set([r, g, b, 255], i * 4));
  return { data, width: colours.length, height: 1 };
}

test('skin tones from light to dark count as skin', () => {
  const tones = [
    [241, 199, 161],
    [217, 160, 121],
    [185, 122, 85],
    [141, 85, 36],
    [92, 56, 38],
  ];
  assert.equal(skinShare(patch(tones)), 1);
});

test('greys, whites and flat icon colours do not', () => {
  const icon = [
    [60, 64, 67],
    [227, 227, 227],
    [32, 33, 36],
    [138, 180, 248],
    [255, 255, 255],
    [24, 128, 56],
  ];
  assert.equal(skinShare(patch(icon)), 0);
});
