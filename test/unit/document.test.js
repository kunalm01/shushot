import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createView,
  foldDigits,
  fromTesseract,
  lineAt,
  normalizeText,
  rangeToSegments,
  segmentsText,
  segmentsToBoxes,
} from '../../src/lib/text/document.js';
import { CHAR_W, makeDoc } from '../helpers/doc.js';

test('views join words with spaces, lines with newlines and blocks with blank lines', () => {
  const doc = makeDoc('Call me\nlater today\n\nNew block');
  const view = createView(doc);
  assert.equal(view.text, 'Call me\nlater today\n\nNew block');
  assert.equal(view.word[4], -1);
  assert.equal(view.word[5], 1);
  assert.equal(view.offset[6], 1);
  assert.equal(lineAt(view, 0), 0);
  assert.equal(lineAt(view, 9), 1);
  assert.equal(lineAt(view, view.text.length - 1), 2);
});

test('the unwrapped view joins a long token that wrapped onto the next line', () => {
  const doc = makeDoc('token: abcdefghij0123456789\nKLMNOPQRST end');
  assert.match(createView(doc).text, /0123456789\nKLMNOPQRST/);
  assert.match(createView(doc, { unwrap: true }).text, /0123456789KLMNOPQRST/);
});

test('look-alike punctuation is normalised one character for one', () => {
  assert.equal(normalizeText('a–b—c’d'), "a-b-c'd");
  assert.equal(normalizeText('a–b').length, 3);
});

test('look-alike letters become digits only inside mostly numeric tokens', () => {
  assert.equal(foldDigits('98765 432lO'), '98765 43210');
  assert.equal(foldDigits('4III 1111'), '4III 1111');
  assert.equal(foldDigits('Hello SOLO 2024'), 'Hello SOLO 2024');
  assert.equal(foldDigits('2O24-1O-21'), '2024-10-21');
});

test('a match inside a word covers only its characters', () => {
  const doc = makeDoc('Phone:+919876543210');
  const view = createView(doc);
  const start = view.text.indexOf('+');
  const segments = rangeToSegments(view, start, view.text.length);
  assert.deepEqual(segments, [{ word: 0, from: 6, to: 19 }]);
  const [box] = segmentsToBoxes(doc, segments);
  // Six characters of "Phone:" stay visible; the box starts just before the "+".
  assert.ok(box.x >= 6 * CHAR_W - 4 && box.x < 6 * CHAR_W);
  assert.ok(box.x + box.w >= 19 * CHAR_W);
});

test('without character boxes, a partial word is split evenly', () => {
  const doc = makeDoc('Phone:+919876543210', { charExtents: false });
  const [box] = segmentsToBoxes(doc, [{ word: 0, from: 6, to: 19 }]);
  assert.ok(Math.abs(box.x - (6 * CHAR_W - 3)) <= 1);
});

test('a match across several words is one box per line, gaps included', () => {
  const doc = makeDoc('Card 4111 1111 1111 1111 ok');
  const view = createView(doc);
  const start = view.text.indexOf('4111');
  const segments = rangeToSegments(view, start, start + 19);
  assert.equal(segments.length, 4);
  const boxes = segmentsToBoxes(doc, segments);
  assert.equal(boxes.length, 1);
  assert.equal(segmentsText(doc, segments), '4111 1111 1111 1111');
  assert.ok(boxes[0].w >= 19 * CHAR_W);
});

test('a match across a line break gets one box per line', () => {
  const doc = makeDoc('key abcdefghij0123456789\nKLMNOPQRST');
  const view = createView(doc, { unwrap: true });
  const start = view.text.indexOf('abc');
  const boxes = segmentsToBoxes(doc, rangeToSegments(view, start, view.text.length));
  assert.equal(boxes.length, 2);
  assert.ok(boxes[1].y > boxes[0].y);
});

test('tesseract blocks become a document in original image coordinates', () => {
  const blocks = [
    {
      paragraphs: [
        {
          lines: [
            {
              words: [
                {
                  text: 'Hi',
                  confidence: 91.4,
                  bbox: { x0: 20, y0: 10, x1: 60, y1: 40 },
                  symbols: [
                    { text: 'H', bbox: { x0: 20, y0: 10, x1: 40, y1: 40 } },
                    { text: 'i', bbox: { x0: 42, y0: 10, x1: 60, y1: 40 } },
                  ],
                },
                { text: '  ', confidence: 0, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } },
                { text: 'there', confidence: 88, bbox: { x0: 70, y0: 10, x1: 160, y1: 40 }, symbols: [] },
              ],
            },
          ],
        },
      ],
    },
  ];
  const doc = fromTesseract(blocks, { width: 100, height: 50, scale: 2 });
  assert.equal(doc.words.length, 2);
  assert.deepEqual(doc.words[0].box, [10, 5, 30, 20]);
  assert.deepEqual(doc.words[0].chars, [
    [10, 20],
    [21, 30],
  ]);
  assert.equal(doc.words[1].chars, null);
  assert.equal(doc.words[0].conf, 91);
  assert.deepEqual(doc.lines, [{ words: [0, 1], block: 0 }]);
});

test('a short line ending in a long token is not joined to the next line', () => {
  const doc = makeDoc(
    'aws_access_key_id = ABCDEFGHIJKLMNOPQRST\naws_secret_access_key = something-much-longer-here',
  );
  assert.match(createView(doc, { unwrap: true }).text, /QRST\naws_secret/);
});
