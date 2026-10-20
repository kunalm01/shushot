/**
 * Pixel effects for covering regions of an image, on RGBA buffers.
 *
 * An image here is { data, width, height } with `data` a Uint8ClampedArray of RGBA bytes,
 * the shape of a canvas ImageData. Effects change the pixels inside one rectangle in place
 * and read only pixels inside that rectangle, so nothing from outside bleeds in and nothing
 * hidden can be recovered from neighbouring pixels.
 */

/**
 * Block size for pixelating a region. Blocks at least half the region's height make text
 * unreadable, because each block averages several letters.
 */
export function pixelBlockSize(rect) {
  return Math.max(6, Math.round(Math.min(rect.h * 0.5, rect.w / 2)));
}

/** Blur radius for a region, scaled so letters merge into a smear. */
export function blurRadius(rect) {
  return Math.max(4, Math.round(Math.min(rect.h, rect.w) * 0.45));
}

/** Replaces each block of pixels inside `rect` with the block's average colour. */
export function pixelate(image, rect, block = pixelBlockSize(rect)) {
  const { data, width } = image;
  const x1 = rect.x + rect.w;
  const y1 = rect.y + rect.h;
  for (let by = rect.y; by < y1; by += block) {
    for (let bx = rect.x; bx < x1; bx += block) {
      const ex = Math.min(bx + block, x1);
      const ey = Math.min(by + block, y1);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let y = by; y < ey; y += 1) {
        for (let x = bx; x < ex; x += 1) {
          const i = (y * width + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          a += data[i + 3];
          n += 1;
        }
      }
      r /= n;
      g /= n;
      b /= n;
      a /= n;
      for (let y = by; y < ey; y += 1) {
        for (let x = bx; x < ex; x += 1) {
          const i = (y * width + x) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = a;
        }
      }
    }
  }
}

// One horizontal or vertical box-blur pass over the rectangle, clamping at its edges.
function blurPass(data, width, rect, radius, horizontal) {
  const length = horizontal ? rect.w : rect.h;
  const lines = horizontal ? rect.h : rect.w;
  const line = new Float32Array(length * 4);
  const window = radius * 2 + 1;
  for (let l = 0; l < lines; l += 1) {
    const index = (k) => {
      const x = horizontal ? rect.x + k : rect.x + l;
      const y = horizontal ? rect.y + l : rect.y + k;
      return (y * width + x) * 4;
    };
    for (let k = 0; k < length; k += 1) {
      const i = index(k);
      line[k * 4] = data[i];
      line[k * 4 + 1] = data[i + 1];
      line[k * 4 + 2] = data[i + 2];
      line[k * 4 + 3] = data[i + 3];
    }
    const sum = [0, 0, 0, 0];
    const at = (k) => Math.min(length - 1, Math.max(0, k)) * 4;
    for (let k = -radius; k <= radius; k += 1) for (let c = 0; c < 4; c += 1) sum[c] += line[at(k) + c];
    for (let k = 0; k < length; k += 1) {
      const i = index(k);
      for (let c = 0; c < 4; c += 1) data[i + c] = sum[c] / window;
      const out = at(k - radius);
      const into = at(k + radius + 1);
      for (let c = 0; c < 4; c += 1) sum[c] += line[into + c] - line[out + c];
    }
  }
}

/**
 * Blurs the pixels inside `rect`. Three box-blur passes in each direction approximate a
 * Gaussian blur.
 */
export function blur(image, rect, radius = blurRadius(rect)) {
  if (rect.w < 1 || rect.h < 1) return;
  for (let pass = 0; pass < 3; pass += 1) {
    blurPass(image.data, image.width, rect, radius, true);
    blurPass(image.data, image.width, rect, radius, false);
  }
}

/** Fills the pixels inside `rect` with one opaque colour, given as [r, g, b]. */
export function fill(image, rect, [r, g, b]) {
  const { data, width } = image;
  for (let y = rect.y; y < rect.y + rect.h; y += 1) {
    for (let x = rect.x; x < rect.x + rect.w; x += 1) {
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
}
