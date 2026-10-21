import { clipRect } from '../lib/geometry.js';
import { blur, pixelate } from '../lib/image/pixels.js';

/**
 * Paints covers onto a copy of a screenshot. The result is ordinary pixels: what is
 * covered is gone from the image, not hidden under a layer.
 */

const FILL = '#17171b';
const LABEL_TEXT = '#fcfbf7';

function drawLabel(ctx, rect, tag) {
  ctx.fillStyle = FILL;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  const text = `[${tag}]`;
  let size = Math.min(rect.h * 0.62, 28);
  ctx.font = `500 ${size}px "Plex Mono", ui-monospace, Menlo, monospace`;
  const width = ctx.measureText(text).width;
  if (width > rect.w * 0.92) {
    size *= (rect.w * 0.92) / width;
    ctx.font = `500 ${size}px "Plex Mono", ui-monospace, Menlo, monospace`;
  }
  if (size < 6) return;
  ctx.fillStyle = LABEL_TEXT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, rect.x + rect.w / 2, rect.y + rect.h / 2 + size * 0.04);
}

function applyEffect(ctx, rect, effect) {
  const region = ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
  const local = { x: 0, y: 0, w: rect.w, h: rect.h };
  effect(region, local);
  ctx.putImageData(region, rect.x, rect.y);
}

/**
 * Draws `bitmap` onto the canvas context and covers each region in the chosen style.
 * The canvas must already be the bitmap's size. `regions` is [{ rect, tag }].
 */
export function paintCovered(ctx, bitmap, regions, style) {
  ctx.clearRect(0, 0, bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, 0, 0);
  for (const { rect, tag } of regions) {
    const r = clipRect(rect, bitmap.width, bitmap.height);
    if (r.w < 1 || r.h < 1) continue;
    if (style === 'blur') applyEffect(ctx, r, (img, local) => blur(img, local));
    else if (style === 'pixelate') applyEffect(ctx, r, (img, local) => pixelate(img, local));
    else if (style === 'label') drawLabel(ctx, r, tag);
    else {
      ctx.fillStyle = FILL;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
  }
}

/**
 * Renders the covered image and encodes it as PNG or JPEG. Encoding from a canvas writes
 * fresh pixels only, so EXIF, GPS and any other metadata in the original file are not
 * carried over. JPEG has no transparency, so the image is laid on white first.
 */
export async function encodeCovered(bitmap, regions, style, format) {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: style === 'blur' || style === 'pixelate' });
  paintCovered(ctx, bitmap, regions, style);
  if (format === 'jpeg') {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, bitmap.width, bitmap.height);
    ctx.globalCompositeOperation = 'source-over';
    return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  }
  return canvas.convertToBlob({ type: 'image/png' });
}
