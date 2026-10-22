import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import { faceCover, iou, suppressOverlaps, tilePlan } from '../lib/geometry.js';
import { skinShare } from '../lib/image/skin.js';

/**
 * Face detection with MediaPipe's BlazeFace short-range model, which runs on the CPU from
 * vendored WebAssembly.
 *
 * The model looks at a 128 px square, so a 60 px avatar in a 1920 px screenshot is too
 * small to see in one pass. The image is therefore also scanned in overlapping tiles at
 * three sizes, the hits are merged, and each hit from a tile is confirmed on a second crop.
 */

const TILE_SIZES = [768, 384, 192, 128, 96];
// Tiles see more background than the full image, so they need a surer hit to count. A tile
// hit is then looked at again on crops 1.8, 2.6 and 4 times its size around it.
const MIN_SCORE_FULL = 0.5;
const MIN_SCORE_TILE = 0.65;
const CONFIRM_FRAMES = [1.8, 2.6, 4];
const MIN_MEAN_CONFIRM = 0.73;
const MIN_WIDE_CONFIRM = 0.7;
// The most detector passes one image may take. Small tiles find small faces but multiply
// quickly on large screenshots, so the smallest sizes are dropped until the scan fits.
const TILE_BUDGET = 900;
// A small face with less skin colour than this is reported as possible only: it is most
// likely an icon whose marks sit like eyes and a mouth.
const MIN_SKIN = 0.08;

let detectorPromise = null;

function loadDetector(base) {
  detectorPromise ??= (async () => {
    const fileset = await FilesetResolver.forVisionTasks(`${base}vendor/mediapipe`);
    return FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${base}vendor/models/blaze_face_short_range.tflite`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      minDetectionConfidence: MIN_SCORE_FULL,
    });
  })();
  detectorPromise.catch(() => {
    detectorPromise = null;
  });
  return detectorPromise;
}

/** The detector's best score for a face centred in `rect`, on a crop `factor` times its size. */
function confirmScore(detector, bitmap, rect, canvas, ctx, factor) {
  const side = Math.max(rect.w, rect.h) * factor;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const x = Math.max(0, cx - side / 2);
  const y = Math.max(0, cy - side / 2);
  const w = Math.min(bitmap.width - x, side);
  const h = Math.min(bitmap.height - y, side);
  const scale = Math.max(w, h) / 256;
  canvas.width = Math.round(w / scale);
  canvas.height = Math.round(h / scale);
  ctx.drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height);
  let best = 0;
  for (const detection of detector.detect(canvas).detections) {
    const box = detection.boundingBox;
    if (!box) continue;
    const bx = x + (box.originX + box.width / 2) * scale;
    const by = y + (box.originY + box.height / 2) * scale;
    if (bx > rect.x && bx < rect.x + rect.w && by > rect.y && by < rect.y + rect.h) {
      best = Math.max(best, detection.categories?.[0]?.score ?? 0);
    }
  }
  return best;
}

// A real face is found again at every framing, including a wide one where it is small.
// Patterns that look like a face in one tile (sticky notes, icons) fade as the crop widens.
function confirm(detector, bitmap, rect, canvas, ctx) {
  const scores = CONFIRM_FRAMES.map((factor) => confirmScore(detector, bitmap, rect, canvas, ctx, factor));
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  return mean >= MIN_MEAN_CONFIRM && scores[scores.length - 1] >= MIN_WIDE_CONFIRM;
}

/**
 * Finds faces in an ImageBitmap. Returns [{ rect, score, colourless }] where `rect` is the
 * area to cover (the detector box grown to include hair and chin), in image pixels, and
 * `colourless` marks a small find with almost no skin colour.
 */
export async function findFaces(bitmap, base) {
  const detector = await loadDetector(base);
  const { width, height } = bitmap;
  let sizes = TILE_SIZES;
  let tiles = tilePlan(width, height, sizes);
  while (tiles.length > TILE_BUDGET && sizes.length > 1) {
    sizes = sizes.slice(0, -1);
    tiles = tilePlan(width, height, sizes);
  }
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext('2d');
  const hits = [];

  for (const [index, tile] of tiles.entries()) {
    let source = bitmap;
    let scale = 1;
    if (index > 0) {
      // Each tile is drawn at a fixed working size; the detector scales it again internally.
      const side = Math.min(384, tile.w);
      scale = tile.w / side;
      canvas.width = side;
      canvas.height = Math.round(tile.h / scale);
      ctx.drawImage(bitmap, tile.x, tile.y, tile.w, tile.h, 0, 0, canvas.width, canvas.height);
      source = canvas;
    }
    const minScore = index === 0 ? MIN_SCORE_FULL : MIN_SCORE_TILE;
    for (const detection of detector.detect(source).detections) {
      const score = detection.categories?.[0]?.score ?? 0;
      const box = detection.boundingBox;
      if (!box || score < minScore) continue;
      hits.push({
        score,
        fromTile: index > 0,
        rect: {
          x: tile.x + box.originX * scale,
          y: tile.y + box.originY * scale,
          w: box.width * scale,
          h: box.height * scale,
        },
      });
    }
  }

  // Confirm before merging, so a tile hit that fails cannot displace a sound one.
  const confirmed = hits.filter((hit) => !hit.fromTile || confirm(detector, bitmap, hit.rect, canvas, ctx));
  return suppressOverlaps(confirmed, 0.25).map(({ rect, score }) => ({
    rect: faceCover(rect, width, height),
    score,
    // Only a small find needs the colour check; the full-image pass is reliable on its own.
    colourless:
      !hits.some((h) => !h.fromTile && iou(h.rect, rect) > 0.3) &&
      skinOf(bitmap, rect, canvas, ctx) < MIN_SKIN,
  }));
}

// Share of skin-coloured pixels inside a detector box.
function skinOf(bitmap, rect, canvas, ctx) {
  canvas.width = Math.max(1, Math.round(rect.w));
  canvas.height = Math.max(1, Math.round(rect.h));
  ctx.drawImage(bitmap, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
  return skinShare(ctx.getImageData(0, 0, canvas.width, canvas.height));
}
