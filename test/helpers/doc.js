/**
 * Builds OCR documents from plain text for detector tests.
 *
 * Text is laid out in a monospace grid: every character is 10 px wide, words are separated
 * by one character cell, and lines are 24 px apart. A blank line starts a new block. Each
 * word gets per-character extents, as tesseract reports them, so partial-word boxes can be
 * checked exactly.
 */
export const CHAR_W = 10;
export const LINE_H = 24;
const GLYPH_H = 16;

export function makeDoc(text, { charExtents = true } = {}) {
  const words = [];
  const lines = [];
  let block = 0;
  let row = 0;
  let width = 0;
  for (const raw of text.split('\n')) {
    if (raw.trim() === '') {
      if (lines.length) block += 1;
      row += 1;
      continue;
    }
    const indices = [];
    let column = 0;
    for (const part of raw.split(' ')) {
      if (part === '') {
        column += 1;
        continue;
      }
      const x0 = column * CHAR_W;
      const y0 = row * LINE_H;
      const x1 = x0 + part.length * CHAR_W;
      indices.push(words.length);
      words.push({
        text: part,
        box: [x0, y0, x1, y0 + GLYPH_H],
        chars: charExtents
          ? [...Array(part.length).keys()].map((i) => [x0 + i * CHAR_W, x0 + (i + 1) * CHAR_W])
          : null,
        line: lines.length,
        conf: 95,
      });
      column += part.length + 1;
      width = Math.max(width, x1);
    }
    lines.push({ words: indices, block });
    row += 1;
  }
  return { width: width + 40, height: row * LINE_H + 40, words, lines };
}
