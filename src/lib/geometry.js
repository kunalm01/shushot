/**
 * Rectangle helpers. A rectangle is { x, y, w, h } in image pixels.
 */

/** Clamps a rectangle to an image, rounding outwards to whole pixels. */
export function clipRect(rect, width, height) {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(height, Math.ceil(rect.y + rect.h));
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** The rectangle spanned by two corner points, whichever way the drag went. */
export function rectFromPoints(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

/** The smallest rectangle around a list of points, such as a barcode's corners. */
export function boundingRect(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Grows a rectangle by a fraction of its size on every side. */
export function padRect(rect, fraction) {
  const dx = rect.w * fraction;
  const dy = rect.h * fraction;
  return { x: rect.x - dx, y: rect.y - dy, w: rect.w + 2 * dx, h: rect.h + 2 * dy };
}

/** Intersection over union of two rectangles, from 0 (apart) to 1 (identical). */
export function iou(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const shared = w * h;
  return shared / (a.w * a.h + b.w * b.h - shared);
}

/** True when `inner` lies mostly (by `share` of its area) inside `outer`. */
export function mostlyInside(inner, outer, share = 0.7) {
  const w = Math.min(inner.x + inner.w, outer.x + outer.w) - Math.max(inner.x, outer.x);
  const h = Math.min(inner.y + inner.h, outer.y + outer.h) - Math.max(inner.y, outer.y);
  if (w <= 0 || h <= 0) return false;
  return (w * h) / (inner.w * inner.h) >= share;
}

/**
 * Non-maximum suppression: keeps the highest-scoring detection in each cluster of
 * overlapping ones. Items are { rect, score }. A detection is dropped when it overlaps a kept
 * one by more than `threshold` IoU, or lies mostly inside it.
 */
export function suppressOverlaps(items, threshold = 0.3) {
  const kept = [];
  for (const item of [...items].sort((a, b) => b.score - a.score)) {
    const clash = kept.some(
      (k) =>
        iou(k.rect, item.rect) > threshold ||
        mostlyInside(item.rect, k.rect) ||
        mostlyInside(k.rect, item.rect),
    );
    if (!clash) kept.push(item);
  }
  return kept;
}

/**
 * Square tiles that cover an image at several scales, for running a detector that works
 * on a small fixed input (such as a face detector) over a large screenshot. Each tile size
 * overlaps its neighbours by half, so an object near a tile edge appears whole in another.
 * The whole image is always the first tile.
 */
export function tilePlan(width, height, sizes) {
  const tiles = [{ x: 0, y: 0, w: width, h: height }];
  for (const size of sizes) {
    if (size >= Math.max(width, height)) continue;
    const step = size / 2;
    const xs = positions(width, size, step);
    const ys = positions(height, size, step);
    for (const y of ys)
      for (const x of xs) tiles.push({ x, y, w: Math.min(size, width), h: Math.min(size, height) });
  }
  return tiles;
}

function positions(length, size, step) {
  if (size >= length) return [0];
  const out = [];
  for (let p = 0; p + size < length; p += step) out.push(Math.round(p));
  out.push(length - size);
  return out;
}

/**
 * The area to cover for a detected face. Face detectors box the eyes, nose and mouth; this
 * widens the box to take in the forehead, hair, ears and chin so the person is not
 * recognisable from what is left.
 */
export function faceCover(rect, width, height) {
  const grown = {
    x: rect.x - rect.w * 0.45,
    y: rect.y - rect.h * 0.75,
    w: rect.w * 1.9,
    h: rect.h * 2.2,
  };
  return clipRect(grown, width, height);
}
