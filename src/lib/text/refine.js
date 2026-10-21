/**
 * Corrects OCR word boxes against the image itself.
 *
 * Tesseract's boxes are sometimes short at the ends of a word, most often on the last
 * character, which can leave a digit of a phone number uncovered. This walks outwards from
 * each side of every word box, column by column, and keeps going while the column holds ink
 * (pixels that differ from the background around the word). It stops at a gap wider than a
 * fraction of the text height, or at the neighbouring word.
 *
 * `image` is { data, width, height } RGBA pixels, `scale` maps document coordinates to image
 * pixels. Boxes and character extents in `doc` are updated in place; `doc` is returned.
 */

const INK_DIFFERENCE = 90; // summed RGB difference from the background that counts as ink
const MAX_GAP = 0.3; // gap, as a share of text height, that ends a word

function pixel(image, x, y) {
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2]];
}

// The most common colour in rows a little above and below the word, which is its background.
function background(image, x0, x1, y0, y1) {
  const counts = new Map();
  const offset = Math.max(2, Math.ceil((y1 - y0) * 0.2));
  for (const y of [y0 - offset, y1 + offset - 1]) {
    if (y < 0 || y >= image.height) continue;
    for (let x = Math.max(0, x0); x < Math.min(image.width, x1); x += 1) {
      const key = pixel(image, x, y).join(',');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best = null;
  let most = 0;
  for (const [key, count] of counts) {
    if (count > most) {
      best = key;
      most = count;
    }
  }
  return best ? best.split(',').map(Number) : pixel(image, Math.max(0, x0 - 1), y0);
}

function columnHasInk(image, x, y0, y1, bg) {
  for (let y = y0; y < y1; y += 1) {
    const [r, g, b] = pixel(image, x, y);
    if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > INK_DIFFERENCE) return true;
  }
  return false;
}

// Walks from `start` in `step` direction up to `limit`, returning the last inked column.
function walk(image, start, step, limit, y0, y1, bg, maxGap) {
  let last = start - step;
  let gap = 0;
  for (let x = start; step > 0 ? x < limit : x > limit; x += step) {
    if (columnHasInk(image, x, y0, y1, bg)) {
      last = x;
      gap = 0;
    } else {
      gap += 1;
      if (gap > maxGap) break;
    }
  }
  return last;
}

export function refineWordBoxes(doc, image, scale = 1) {
  for (const line of doc.lines) {
    line.words.forEach((index, position) => {
      const word = doc.words[index];
      const prev = position > 0 ? doc.words[line.words[position - 1]] : null;
      const next = position < line.words.length - 1 ? doc.words[line.words[position + 1]] : null;
      const y0 = Math.max(0, Math.floor(word.box[1] * scale));
      const y1 = Math.min(image.height, Math.ceil(word.box[3] * scale));
      const x0 = Math.floor(word.box[0] * scale);
      const x1 = Math.ceil(word.box[2] * scale);
      if (y1 - y0 < 4 || x1 <= x0) return;
      const bg = background(image, x0, x1, y0, y1);
      const maxGap = Math.max(1, Math.round((y1 - y0) * MAX_GAP));

      const rightLimit = next ? Math.floor(next.box[0] * scale) : image.width;
      const right = walk(image, x1, 1, rightLimit, y0, y1, bg, maxGap) + 1;
      const leftLimit = prev ? Math.ceil(prev.box[2] * scale) - 1 : -1;
      const left = walk(image, x0 - 1, -1, leftLimit, y0, y1, bg, maxGap);

      const newRight = Math.max(word.box[2], right / scale);
      const newLeft = Math.min(word.box[0], left / scale);
      if (word.chars?.length) {
        const last = word.chars[word.chars.length - 1];
        word.chars[word.chars.length - 1] = [Math.min(last[0], newRight), Math.max(last[1], newRight)];
        const first = word.chars[0];
        word.chars[0] = [Math.min(first[0], newLeft), first[1]];
      }
      word.box = [newLeft, word.box[1], newRight, word.box[3]];
    });
  }
  return doc;
}
