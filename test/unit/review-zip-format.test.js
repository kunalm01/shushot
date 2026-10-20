import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from '../../src/lib/checksums.js';
import { formatBytes, outputName, plural, snippet, uniqueNames } from '../../src/lib/format.js';
import { parsePresets, removePreset, upsertPreset } from '../../src/lib/presets.js';
import {
  categoryOfId,
  commit,
  createHistory,
  createReview,
  isBoxCovered,
  isCovered,
  redo,
  reduceReview,
  undo,
} from '../../src/lib/review.js';
import { createZip } from '../../src/lib/zip.js';

const phone = { id: 'phone:3.0.10', category: 'phone', confidence: 0.95 };
const pin = { id: 'pin:9.0.6', category: 'address', confidence: 0.35 };

test('findings follow their category unless overridden', () => {
  let review = createReview();
  assert.ok(isCovered(review, phone));
  assert.equal(isCovered(review, pin), false, 'low confidence starts unticked');
  review = reduceReview(review, { type: 'toggle', id: pin.id, covered: true });
  assert.ok(isCovered(review, pin));
  review = reduceReview(review, { type: 'category', category: 'phone', on: false });
  assert.equal(isCovered(review, phone), false);
  review = reduceReview(review, { type: 'toggle', id: phone.id, covered: true });
  assert.ok(isCovered(review, phone));
  review = reduceReview(review, { type: 'category', category: 'phone', on: true });
  assert.deepEqual(Object.keys(review.overrides), [pin.id], 'switching a category clears its overrides');
});

test('switching every category and applying saved rules', () => {
  let review = reduceReview(createReview(), { type: 'toggle', id: phone.id, covered: false });
  review = reduceReview(review, { type: 'all', on: false });
  assert.ok(Object.values(review.categories).every((on) => on === false));
  assert.deepEqual(review.overrides, {});
  review = reduceReview(review, { type: 'rules', categories: { faces: false } });
  assert.equal(review.categories.faces, false);
  assert.equal(review.categories.phone, true);
});

test('hand-drawn boxes can be added, moved and removed', () => {
  const box = { id: 'manual:1', imageId: 'a', x: 1, y: 2, w: 30, h: 40 };
  let review = reduceReview(createReview(), { type: 'addBox', box });
  assert.ok(isBoxCovered(review, box));
  const same = reduceReview(review, { type: 'moveBox', id: box.id, rect: { x: 1 } });
  assert.equal(same, review, 'no change returns the same object');
  review = reduceReview(review, { type: 'moveBox', id: box.id, rect: { x: 10, w: 5 } });
  assert.deepEqual(review.boxes[0], { ...box, x: 10, w: 5 });
  review = reduceReview(review, { type: 'toggle', id: box.id, covered: false });
  assert.equal(isBoxCovered(review, review.boxes[0]), false);
  review = reduceReview(review, { type: 'removeBox', id: box.id });
  assert.deepEqual(review.boxes, []);
  assert.deepEqual(review.overrides, {});
  assert.equal(categoryOfId(box.id), 'manual');
});

test('cover style accepts only known styles', () => {
  const review = createReview();
  assert.equal(reduceReview(review, { type: 'style', style: 'blur' }).style, 'blur');
  assert.equal(reduceReview(review, { type: 'style', style: 'sparkles' }), review);
});

test('undo and redo walk the history, and no-ops are not recorded', () => {
  let history = createHistory(createReview());
  const step = (action) => {
    history = commit(history, reduceReview(history.present, action));
  };
  step({ type: 'toggle', id: phone.id, covered: false });
  step({ type: 'toggle', id: phone.id, covered: false });
  step({ type: 'style', style: 'label' });
  assert.equal(history.past.length, 2);
  history = undo(history);
  assert.equal(history.present.style, 'solid');
  history = undo(history);
  assert.ok(isCovered(history.present, phone));
  history = undo(history);
  assert.equal(history.past.length, 0, 'undo past the start does nothing');
  history = redo(history);
  assert.equal(isCovered(history.present, phone), false);
  step({ type: 'style', style: 'blur' });
  assert.equal(history.future.length, 0, 'a new action clears redo');
});

test('presets survive storage round trips and reject junk', () => {
  let presets = upsertPreset([], {
    name: ' Work ',
    words: 'Asha Verma',
    categories: { faces: false },
    style: 'label',
  });
  presets = upsertPreset(presets, { name: 'Home', words: '' });
  presets = upsertPreset(presets, { name: 'work', words: 'Project Falcon' });
  assert.deepEqual(
    presets.map((p) => p.name),
    ['work', 'Home'],
  );
  const parsed = parsePresets(
    JSON.stringify([...presets, { name: '' }, 'junk', null, { name: 'Odd', style: 'x' }]),
  );
  assert.equal(parsed.length, 3);
  assert.equal(parsed[2].style, 'solid');
  assert.equal(parsed[0].categories.faces, true);
  assert.deepEqual(parsePresets('{not json'), []);
  assert.deepEqual(parsePresets('{"a":1}'), []);
  assert.deepEqual(removePreset(parsed, 'HOME').length, 2);
});

function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const localNameLength = view.getUint16(local + 26, true);
    const data = bytes.subarray(local + 30 + localNameLength, local + 30 + localNameLength + size);
    entries.push({ name, data, crc });
    at += 46 + nameLength;
  }
  return entries;
}

test('ZIP archives list every file with matching CRCs', () => {
  const files = [
    { name: 'one-shushot.png', data: new Uint8Array([1, 2, 3, 4]) },
    { name: 'दो-shushot.jpg', data: new TextEncoder().encode('second file') },
  ];
  const entries = readZip(createZip(files, new Date(2026, 0, 2, 3, 4, 6)));
  assert.deepEqual(
    entries.map((e) => e.name),
    files.map((f) => f.name),
  );
  for (const [i, entry] of entries.entries()) {
    assert.deepEqual([...entry.data], [...files[i].data]);
    assert.equal(entry.crc, crc32(files[i].data));
  }
});

test('output names, unique names, counts and snippets', () => {
  assert.equal(outputName('Screenshot 2026-10-21.png', 'png'), 'Screenshot 2026-10-21-shushot.png');
  assert.equal(outputName('photo.HEIC', 'jpeg'), 'photo-shushot.jpg');
  assert.equal(outputName('', 'png'), 'screenshot-shushot.png');
  assert.equal(outputName('a/b:c.png', 'png'), 'a-b-c-shushot.png');
  assert.deepEqual(uniqueNames(['a.png', 'b.png', 'A.png', 'a.png']), [
    'a.png',
    'b.png',
    'A (2).png',
    'a (3).png',
  ]);
  assert.equal(plural(1, 'image'), '1 image');
  assert.equal(plural(3, 'box', 'boxes'), '3 boxes');
  assert.equal(snippet('short'), 'short');
  assert.equal(snippet('a'.repeat(100), 21).length, 21);
  assert.equal(snippet('line one\nline two'), 'line one line two');
  assert.equal(formatBytes(2048), '2 KB');
});
