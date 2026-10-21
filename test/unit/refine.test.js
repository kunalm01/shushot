import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refineWordBoxes } from '../../src/lib/text/refine.js';

// A white image with black "glyphs": [x0, x1) column ranges, rows 10 to 30 times `scale`.
function page(width, glyphs, scale = 1) {
  const height = 40 * scale;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x0, x1] of glyphs) {
    for (let y = 10 * scale; y < 30 * scale; y += 1) {
      for (let x = x0; x < x1; x += 1) data.set([0, 0, 0, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

function doc(words) {
  return {
    width: 300,
    height: 40,
    words: words.map(([text, x0, x1]) => ({ text, box: [x0, 10, x1, 30], chars: null, line: 0, conf: 90 })),
    lines: [{ words: words.map((_, i) => i), block: 0 }],
  };
}

test('a word box cut short by OCR grows to cover the last glyph', () => {
  const image = page(300, [
    [20, 28],
    [30, 38],
    [41, 49],
  ]);
  const d = refineWordBoxes(doc([['abc', 20, 39]]), image);
  assert.equal(d.words[0].box[2], 49);
});

test('growth stops at a wider gap and never runs into the next word', () => {
  const image = page(300, [
    [20, 28],
    [30, 38],
    [60, 70],
    [72, 80],
  ]);
  const d = refineWordBoxes(
    doc([
      ['ab', 20, 35],
      ['cd', 62, 80],
    ]),
    image,
  );
  assert.equal(d.words[0].box[2], 38, 'the 22 px gap ends the first word');
  assert.equal(d.words[1].box[0], 60, 'the second word grows left to its first glyph');
});

test('boxes are refined in document coordinates when the image was enlarged', () => {
  const image = page(
    300,
    [
      [40, 56],
      [60, 76],
      [82, 98],
    ],
    2,
  );
  const d = refineWordBoxes(doc([['abc', 20, 40]]), image, 2);
  assert.equal(d.words[0].box[2], 49);
});
