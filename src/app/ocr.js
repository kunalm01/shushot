import { createWorker } from 'tesseract.js';
import { fromTesseract } from '../lib/text/document.js';
import { refineWordBoxes } from '../lib/text/refine.js';

/**
 * Text recognition with tesseract.js, which runs the Tesseract engine as WebAssembly in its
 * own Web Worker. Every file it loads (worker script, engine, language data) comes from this
 * site's vendor folder.
 *
 * A small pool of engines reads several screenshots at once on machines with the cores and
 * memory for it. Each engine reads one image at a time, so its progress messages always
 * belong to the image it is working on.
 */

const LANGUAGES = { english: 'eng', hindi: 'eng+hin' };

// Small screenshots are enlarged before reading, because Tesseract is most accurate when
// capital letters are 20 to 30 px tall.
function ocrScale(width, height) {
  return Math.max(width, height) <= 1400 && width * height * 4 <= 16_000_000 ? 2 : 1;
}

function poolSize() {
  const cores = navigator.hardwareConcurrency ?? 2;
  const memory = navigator.deviceMemory ?? 4;
  return cores >= 6 && memory >= 4 ? 2 : 1;
}

export function createOcr(base) {
  let languages = 'hindi';
  let engines = [];
  const queue = [];

  function spawn() {
    const engine = { busy: false, onProgress: null, ready: null };
    engine.ready = createWorker(LANGUAGES[languages], 1, {
      workerPath: `${base}vendor/tesseract/worker.min.js`,
      corePath: `${base}vendor/tesseract/core`,
      langPath: `${base}vendor/tesseract/lang`,
      workerBlobURL: false,
      cacheMethod: 'none',
      gzip: true,
      logger: (message) => engine.onProgress?.(message),
    });
    return engine;
  }

  function pump() {
    if (engines.length === 0) engines = Array.from({ length: poolSize() }, spawn);
    for (const engine of engines) {
      if (engine.busy || queue.length === 0) continue;
      const job = queue.shift();
      engine.busy = true;
      engine.onProgress = job.onProgress;
      run(engine, job)
        .then(job.resolve, job.reject)
        .finally(() => {
          engine.busy = false;
          engine.onProgress = null;
          pump();
        });
    }
  }

  // Barcode stripes and QR modules look like text to Tesseract and can swallow the real
  // text beside them, so known code areas are painted over with the colour around them.
  function blankOut(ctx, rects, scale) {
    for (const rect of rects) {
      const x = Math.max(0, Math.floor(rect.x * scale) - 2);
      const y = Math.max(0, Math.floor(rect.y * scale) - 2);
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      ctx.fillStyle = `rgb(${r} ${g} ${b})`;
      ctx.fillRect(rect.x * scale, rect.y * scale, rect.w * scale, rect.h * scale);
    }
  }

  async function run(engine, { bitmap, masks, onProgress }) {
    onProgress?.({ status: 'loading', progress: 0 });
    const worker = await engine.ready;
    const scale = ocrScale(bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blankOut(ctx, masks ?? [], scale);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const { data } = await worker.recognize(blob, {}, { blocks: true, text: false });
    const doc = fromTesseract(data.blocks, { width: bitmap.width, height: bitmap.height, scale });
    return refineWordBoxes(doc, ctx.getImageData(0, 0, canvas.width, canvas.height), scale);
  }

  return {
    /**
     * Reads the text in an ImageBitmap. `masks` are rectangles to blank out first.
     * `onProgress` receives tesseract's status messages: { status, progress } with progress
     * from 0 to 1. Resolves to an OCR document.
     */
    read(bitmap, { masks = [], onProgress } = {}) {
      return new Promise((resolve, reject) => {
        queue.push({ bitmap, masks, onProgress, resolve, reject });
        pump();
      });
    },

    /** Switches between English only and English with Hindi. Idle engines restart. */
    async setLanguages(next) {
      if (!(next in LANGUAGES) || next === languages) return;
      languages = next;
      const old = engines;
      engines = [];
      await Promise.all(old.map(async (e) => (await e.ready).terminate()));
      if (queue.length) pump();
    },

    get languages() {
      return languages;
    },
  };
}
