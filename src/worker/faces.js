import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import { faceCover, suppressOverlaps, tilePlan } from '../lib/geometry.js';

/**
 * Face detection with MediaPipe's BlazeFace short-range model, which runs on the CPU from
 * vendored WebAssembly.
 *
 * The model looks at a 128 px square, so a 60 px avatar in a 1920 px screenshot is too
 * small to see in one pass. The image is therefore also scanned in overlapping tiles at
 * three sizes, and the hits are merged.
 */

const TILE_SIZES = [768, 384, 192];
// Tiles see more background than the full image, so they need a surer hit to count.
const MIN_SCORE_FULL = 0.5;
const MIN_SCORE_TILE = 0.65;
// Above this many pixels the smallest tiles cost more than they find.
const SMALL_TILE_PIXEL_LIMIT = 6_000_000;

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

/**
 * Finds faces in an ImageBitmap. Returns [{ rect, score }] where `rect` is the area to cover
 * (the detector box grown to include hair and chin), in image pixels.
 */
export async function findFaces(bitmap, base) {
  const detector = await loadDetector(base);
  const { width, height } = bitmap;
  const sizes = width * height > SMALL_TILE_PIXEL_LIMIT ? TILE_SIZES.slice(0, 2) : TILE_SIZES;
  const tiles = tilePlan(width, height, sizes);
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
        rect: {
          x: tile.x + box.originX * scale,
          y: tile.y + box.originY * scale,
          w: box.width * scale,
          h: box.height * scale,
        },
      });
    }
  }

  return suppressOverlaps(hits, 0.25).map(({ rect, score }) => ({
    rect: faceCover(rect, width, height),
    score,
  }));
}
