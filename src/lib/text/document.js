/**
 * The OCR document model that every text detector reads.
 *
 * A document is OCR output reduced to what detection needs:
 *
 *   {
 *     width, height,               // image size in pixels
 *     words: [{ text, box: [x0, y0, x1, y1], chars: [[x0, x1], ...] | null, line, conf }],
 *     lines: [{ words: [wordIndex, ...], block }],
 *   }
 *
 * `chars` holds the horizontal extent of each UTF-16 code unit of `text` when the OCR engine
 * reports character boxes. It lets a match that covers part of a word ("Phone:+91...")
 * cover only the matching characters.
 *
 * Detectors never read boxes. They search a text view (see `createView`) and report the
 * character range they matched. `rangeToSegments` turns that range into word segments, and
 * `segmentsToBoxes` turns segments into rectangles, so every detector covers pixels the same
 * way.
 */

/**
 * Builds a document from tesseract.js `blocks` output.
 *
 * `scale` is how much the image was enlarged before OCR. Boxes are divided by it so they are
 * in the coordinates of the original image.
 */
export function fromTesseract(blocks, { width, height, scale = 1 }) {
  const words = [];
  const lines = [];
  (blocks ?? []).forEach((block, blockIndex) => {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const indices = [];
        for (const word of line.words ?? []) {
          const text = (word.text ?? '').normalize('NFC');
          if (!text.trim()) continue;
          indices.push(words.length);
          words.push({
            text,
            box: scaleBox(word.bbox, scale),
            chars: charExtents(text, word.symbols, scale),
            line: lines.length,
            conf: Math.round(word.confidence ?? 0),
          });
        }
        if (indices.length) lines.push({ words: indices, block: blockIndex });
      }
    }
  });
  return { width, height, words, lines };
}

function scaleBox(bbox, scale) {
  return [bbox.x0 / scale, bbox.y0 / scale, bbox.x1 / scale, bbox.y1 / scale];
}

// Maps each UTF-16 code unit of the word to the horizontal extent of the OCR symbol it came
// from. Returns null when the symbols do not spell the word exactly, and callers then fall
// back to an even split.
function charExtents(text, symbols, scale) {
  if (!Array.isArray(symbols) || symbols.length === 0) return null;
  const extents = [];
  let spelled = '';
  for (const symbol of symbols) {
    const symbolText = (symbol.text ?? '').normalize('NFC');
    spelled += symbolText;
    for (let i = 0; i < symbolText.length; i += 1) {
      extents.push([symbol.bbox.x0 / scale, symbol.bbox.x1 / scale]);
    }
  }
  return spelled === text ? extents : null;
}

// Characters that OCR or fonts commonly render as look-alikes. Each maps to exactly one
// character so view offsets stay aligned with the document.
const CONFUSABLES = new Map([
  ['‐', '-'],
  ['‑', '-'],
  ['‒', '-'],
  ['–', '-'],
  ['—', '-'],
  ['―', '-'],
  ['−', '-'],
  ['‘', "'"],
  ['’', "'"],
  ['“', '"'],
  ['”', '"'],
  [' ', ' '],
  ['＠', '@'],
  ['．', '.'],
]);

/** Replaces look-alike punctuation with its ASCII form, one character for one. */
export function normalizeText(text) {
  let out = '';
  for (const ch of text) {
    const mapped = CONFUSABLES.get(ch);
    out += mapped !== undefined ? mapped.padEnd(ch.length, ' ') : ch;
  }
  return out;
}

// Letters that OCR commonly reads in place of digits.
const DIGIT_LOOKALIKES = { O: '0', o: '0', I: '1', l: '1', '|': '1', S: '5', B: '8', Z: '2' };

/**
 * Returns a copy of `text` where look-alike letters inside mostly-numeric tokens become
 * digits ("98765 432lO" becomes "98765 43210"). A token qualifies when at least three of its
 * characters are already digits and digits make up at least 60% of its letters and digits.
 * The result has the same length as the input.
 */
export function foldDigits(text) {
  return text.replace(/[^\s]+/g, (token) => {
    const digits = (token.match(/\d/g) ?? []).length;
    const alnum = (token.match(/[\dA-Za-z|]/g) ?? []).length;
    if (digits < 3 || digits / alnum < 0.6) return token;
    return token.replace(/[OoIl|SBZ]/g, (ch) => DIGIT_LOOKALIKES[ch]);
  });
}

const TOKEN_EDGE = /[A-Za-z0-9_\-+/=.%~]/;

// A line ends in a long unbroken token that wrapped onto the next line, as long keys and
// URLs do in terminals and chat bubbles. Wrapping only happens when the line runs to the
// right edge of its block, so a short line that happens to end in a long token is left alone.
function wrapsInto(doc, line, next, blockRight) {
  const lastWord = doc.words[line.words[line.words.length - 1]];
  const first = doc.words[next.words[0]].text;
  const last = lastWord.text;
  const lineLeft = doc.words[line.words[0]].box[0];
  const reachesEdge = lastWord.box[2] >= lineLeft + (blockRight - lineLeft) * 0.9;
  return (
    reachesEdge && last.length >= 16 && TOKEN_EDGE.test(last[last.length - 1]) && TOKEN_EDGE.test(first[0])
  );
}

/**
 * Flattens the document into one searchable string.
 *
 * Words on a line are joined by a space, lines by "\n" and blocks by "\n\n". With
 * `unwrap: true`, a line that runs to the right edge of its block and ends in a long token
 * joins the next line with no separator, so a key or URL that wrapped across lines can be
 * matched as one string.
 *
 * Returns { text, digits, word, offset, lineStarts, lineIndex }:
 *   text        the joined text after `normalizeText`
 *   digits      `text` after `foldDigits`, for numeric detectors
 *   word[i]     the word index for character i, or -1 for a separator
 *   offset[i]   the position of character i inside its word
 *   lineStarts  the view offset where each document line starts
 */
export function createView(doc, { unwrap = false } = {}) {
  let text = '';
  const word = [];
  const offset = [];
  const lineStarts = [];

  const pushSeparator = (sep) => {
    for (let i = 0; i < sep.length; i += 1) {
      text += sep[i];
      word.push(-1);
      offset.push(-1);
    }
  };

  const blockRight = new Map();
  for (const line of doc.lines) {
    const right = doc.words[line.words[line.words.length - 1]].box[2];
    blockRight.set(line.block, Math.max(blockRight.get(line.block) ?? 0, right));
  }

  doc.lines.forEach((line, lineIndex) => {
    if (lineIndex > 0) {
      const prev = doc.lines[lineIndex - 1];
      if (prev.block !== line.block) pushSeparator('\n\n');
      else if (!(unwrap && wrapsInto(doc, prev, line, blockRight.get(line.block)))) pushSeparator('\n');
    }
    lineStarts.push(text.length);
    line.words.forEach((wordIndex, position) => {
      if (position > 0) pushSeparator(' ');
      const wordText = normalizeText(doc.words[wordIndex].text);
      for (let i = 0; i < wordText.length; i += 1) {
        text += wordText[i];
        word.push(wordIndex);
        offset.push(i);
      }
    });
  });

  return {
    text,
    digits: foldDigits(text),
    word: Int32Array.from(word),
    offset: Int32Array.from(offset),
    lineStarts,
  };
}

/** Index of the document line that contains view position `pos`. */
export function lineAt(view, pos) {
  let lo = 0;
  let hi = view.lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (view.lineStarts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The text of document line `index` as it appears in the view. */
export function lineText(view, index) {
  if (index < 0 || index >= view.lineStarts.length) return '';
  const start = view.lineStarts[index];
  const end = index + 1 < view.lineStarts.length ? view.lineStarts[index + 1] : view.text.length;
  return view.text.slice(start, end).replace(/\n+$/, '');
}

/**
 * Converts the view range [start, end) into word segments: [{ word, from, to }], where
 * `from` and `to` are character positions inside the word. Separators are skipped.
 */
export function rangeToSegments(view, start, end) {
  const segments = [];
  for (let i = start; i < end; i += 1) {
    const w = view.word[i];
    if (w < 0) continue;
    const last = segments[segments.length - 1];
    if (last && last.word === w && last.to === view.offset[i]) last.to += 1;
    else segments.push({ word: w, from: view.offset[i], to: view.offset[i] + 1 });
  }
  return segments;
}

/** Segments that cover whole words, for detectors that match words rather than text. */
export function wordSegments(doc, wordIndices) {
  return wordIndices.map((w) => ({ word: w, from: 0, to: doc.words[w].text.length }));
}

/** The horizontal pixel extent of characters [from, to) of a word. */
function segmentExtent(word, from, to) {
  const [x0, , x1] = word.box;
  if (from <= 0 && to >= word.text.length) return [x0, x1];
  if (word.chars && word.chars.length === word.text.length) {
    let left = Infinity;
    let right = -Infinity;
    for (let i = from; i < to; i += 1) {
      left = Math.min(left, word.chars[i][0]);
      right = Math.max(right, word.chars[i][1]);
    }
    return [Math.max(x0, left), Math.min(x1, right)];
  }
  const width = (x1 - x0) / word.text.length;
  return [x0 + from * width, x0 + to * width];
}

/**
 * Turns word segments into cover rectangles, one per line the segments touch. Each rectangle
 * spans from the first to the last matched character on that line, including the gaps
 * between words, and is padded so anti-aliased glyph edges are covered too.
 *
 * Returns [{ x, y, w, h }] in image pixels, clipped to the image.
 */
export function segmentsToBoxes(doc, segments) {
  const byLine = new Map();
  for (const { word: w, from, to } of segments) {
    const word = doc.words[w];
    const [left, right] = segmentExtent(word, from, to);
    const rect = byLine.get(word.line);
    if (rect) {
      rect.x0 = Math.min(rect.x0, left);
      rect.x1 = Math.max(rect.x1, right);
      rect.y0 = Math.min(rect.y0, word.box[1]);
      rect.y1 = Math.max(rect.y1, word.box[3]);
    } else {
      byLine.set(word.line, { x0: left, x1: right, y0: word.box[1], y1: word.box[3] });
    }
  }
  return [...byLine.keys()]
    .sort((a, b) => a - b)
    .map((line) => {
      const r = byLine.get(line);
      const pad = Math.max(2, Math.round((r.y1 - r.y0) * 0.18));
      const x = Math.max(0, Math.floor(r.x0 - pad));
      const y = Math.max(0, Math.floor(r.y0 - pad));
      const right = Math.min(doc.width, Math.ceil(r.x1 + pad));
      const bottom = Math.min(doc.height, Math.ceil(r.y1 + pad));
      return { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
    });
}

/** The document text covered by the segments, with a space between words. */
export function segmentsText(doc, segments) {
  let out = '';
  let prevWord = -1;
  for (const { word: w, from, to } of segments) {
    if (prevWord >= 0) {
      const sameLine = doc.words[prevWord].line === doc.words[w].line;
      out += w === prevWord ? '' : sameLine ? ' ' : '\n';
    }
    out += doc.words[w].text.slice(from, to);
    prevWord = w;
  }
  return out;
}
