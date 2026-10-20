import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  boundingRect,
  clipRect,
  faceCover,
  iou,
  rectFromPoints,
  suppressOverlaps,
  tilePlan,
} from '../../src/lib/geometry.js';
import { inspectMetadata } from '../../src/lib/image/metadata.js';
import { blur, fill, pixelate } from '../../src/lib/image/pixels.js';
import { addExifToJpeg, buildTiff } from '../helpers/exif.js';

function image(width, height, pick) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pick(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

const pixel = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

test('rectangles clip, span drags and bound points', () => {
  assert.deepEqual(clipRect({ x: -5.5, y: 2.2, w: 20, h: 100 }, 10, 50), { x: 0, y: 2, w: 10, h: 48 });
  assert.deepEqual(rectFromPoints({ x: 30, y: 5 }, { x: 10, y: 25 }), { x: 10, y: 5, w: 20, h: 20 });
  assert.deepEqual(
    boundingRect([
      { x: 4, y: 9 },
      { x: 1, y: 3 },
      { x: 7, y: 2 },
    ]),
    { x: 1, y: 2, w: 6, h: 7 },
  );
  assert.equal(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 0, w: 10, h: 10 }), 50 / 150);
  assert.equal(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }), 0);
});

test('overlapping detections collapse to the best one', () => {
  const kept = suppressOverlaps([
    { rect: { x: 0, y: 0, w: 10, h: 10 }, score: 0.6 },
    { rect: { x: 1, y: 1, w: 10, h: 10 }, score: 0.9 },
    { rect: { x: 3, y: 3, w: 4, h: 4 }, score: 0.95 },
    { rect: { x: 40, y: 40, w: 10, h: 10 }, score: 0.7 },
  ]);
  assert.deepEqual(
    kept.map((k) => k.score),
    [0.95, 0.7],
  );
});

test('tiles cover the whole image at each scale with half overlap', () => {
  const tiles = tilePlan(1000, 600, [512, 256]);
  assert.deepEqual(tiles[0], { x: 0, y: 0, w: 1000, h: 600 });
  for (const size of [512, 256]) {
    const set = tiles.filter((t) => t.w === size);
    const right = Math.max(...set.map((t) => t.x + t.w));
    const bottom = Math.max(...set.map((t) => t.y + t.h));
    assert.equal(right, 1000);
    assert.equal(bottom, 600);
  }
  assert.equal(tilePlan(200, 200, [512]).length, 1, 'no tiles larger than the image');
});

test('a face cover grows past the detector box and stays inside the image', () => {
  const cover = faceCover({ x: 100, y: 100, w: 50, h: 50 }, 400, 400);
  assert.ok(cover.x < 100 && cover.y < 100);
  assert.ok(cover.x + cover.w > 150 && cover.y + cover.h > 150);
  const edge = faceCover({ x: 0, y: 0, w: 50, h: 50 }, 60, 60);
  assert.deepEqual([edge.x, edge.y], [0, 0]);
  assert.ok(edge.x + edge.w <= 60);
});

test('pixelate averages blocks and leaves pixels outside the region alone', () => {
  const img = image(8, 4, (x) => (x % 2 ? [255, 255, 255] : [0, 0, 0]));
  pixelate(img, { x: 0, y: 0, w: 4, h: 4 }, 2);
  assert.deepEqual(pixel(img, 0, 0), [128, 128, 128, 255]);
  assert.deepEqual(pixel(img, 3, 3), [128, 128, 128, 255]);
  assert.deepEqual(pixel(img, 5, 0), [255, 255, 255, 255]);
});

test('blur smooths sharp edges inside the region only', () => {
  const img = image(20, 6, (x) => (x < 10 ? [0, 0, 0] : [255, 255, 255]));
  blur(img, { x: 4, y: 0, w: 12, h: 6 }, 3);
  const mid = pixel(img, 9, 2)[0];
  assert.ok(mid > 20 && mid < 235, `edge pixel became ${mid}`);
  assert.deepEqual(pixel(img, 1, 1), [0, 0, 0, 255]);
  assert.deepEqual(pixel(img, 18, 1), [255, 255, 255, 255]);
});

test('fill paints the region opaque', () => {
  const img = image(4, 4, () => [10, 20, 30]);
  img.data[3] = 0;
  fill(img, { x: 0, y: 0, w: 2, h: 2 }, [0, 0, 0]);
  assert.deepEqual(pixel(img, 0, 0), [0, 0, 0, 255]);
  assert.deepEqual(pixel(img, 3, 3), [10, 20, 30, 255]);
});

const MINIMAL_JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);

test('EXIF in a JPEG reports camera, time and GPS position', () => {
  const jpeg = addExifToJpeg(MINIMAL_JPEG, { lat: 51.4769, lon: -0.0005 });
  const meta = inspectMetadata(jpeg);
  assert.equal(meta.format, 'jpeg');
  const keys = meta.items.map((i) => i.key);
  for (const key of ['camera', 'datetime', 'gps', 'exif']) assert.ok(keys.includes(key), key);
  assert.ok(Math.abs(meta.gps.lat - 51.4769) < 0.0001);
  assert.ok(Math.abs(meta.gps.lon + 0.0005) < 0.0001);
});

test('a bare JPEG has no metadata', () => {
  assert.deepEqual(inspectMetadata(MINIMAL_JPEG).items, []);
});

function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  return out;
}

test('PNG text, time and EXIF chunks are reported', () => {
  const signature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [
    signature,
    pngChunk('IHDR', new Uint8Array(13)),
    pngChunk('tEXt', new TextEncoder().encode('Comment\0hello')),
    pngChunk('tIME', new Uint8Array(7)),
    pngChunk('eXIf', buildTiff({ lat: 10, lon: 20 })),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    png.set(p, at);
    at += p.length;
  }
  const meta = inspectMetadata(png);
  assert.equal(meta.format, 'png');
  const keys = meta.items.map((i) => i.key);
  for (const key of ['text', 'datetime', 'gps']) assert.ok(keys.includes(key), key);

  const clean = new Uint8Array([
    ...signature,
    ...pngChunk('IHDR', new Uint8Array(13)),
    ...pngChunk('IEND', new Uint8Array(0)),
  ]);
  assert.deepEqual(inspectMetadata(clean).items, []);
});

test('garbage input does not throw', () => {
  assert.equal(inspectMetadata(new Uint8Array([1, 2, 3])).format, 'unknown');
  const truncated = addExifToJpeg(MINIMAL_JPEG, { lat: 1, lon: 1 }).slice(0, 40);
  assert.equal(inspectMetadata(truncated).format, 'jpeg');
});
