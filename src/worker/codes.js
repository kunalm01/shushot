import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { boundingRect, clipRect, padRect } from '../lib/geometry.js';

/**
 * QR code and barcode detection. The browser's BarcodeDetector is used where it exists
 * (Chromium on macOS, Android and ChromeOS). zxing-wasm, vendored, reads the image when the
 * browser has no detector, and also double-checks an image where the browser found nothing,
 * since the two readers miss different codes.
 */

let zxingReady = null;

function prepareZxing(base) {
  zxingReady ??= Promise.resolve(
    prepareZXingModule({
      overrides: { locateFile: (path) => `${base}vendor/zxing/${path}` },
      fireImmediately: true,
    }),
  );
  return zxingReady;
}

async function browserDetector() {
  if (typeof self.BarcodeDetector !== 'function') return null;
  try {
    const formats = await self.BarcodeDetector.getSupportedFormats();
    return formats.length ? new self.BarcodeDetector({ formats }) : null;
  } catch {
    return null;
  }
}

function isQr(format) {
  return /qr/i.test(format);
}

function pointsOf(position) {
  return [position.topLeft, position.topRight, position.bottomRight, position.bottomLeft];
}

async function readWithBrowser(bitmap) {
  const detector = await browserDetector();
  if (!detector) return null;
  try {
    const codes = await detector.detect(bitmap);
    return codes.map((code) => ({
      format: code.format,
      text: code.rawValue ?? '',
      rect: code.cornerPoints?.length ? boundingRect(code.cornerPoints) : code.boundingBox,
    }));
  } catch {
    return null;
  }
}

async function readWithZxing(bitmap, base) {
  await prepareZxing(base);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  const results = await readBarcodes(pixels, { tryHarder: true, maxNumberOfSymbols: 32 });
  return results
    .filter((r) => r.isValid)
    .map((r) => ({ format: r.format, text: r.text ?? '', rect: boundingRect(pointsOf(r.position)) }));
}

/**
 * Finds QR codes and barcodes in an ImageBitmap. Returns [{ kind: 'qr' | 'barcode', format,
 * text, rect }], where `rect` is padded to include the code's quiet zone.
 */
export async function findCodes(bitmap, base) {
  let codes = await readWithBrowser(bitmap);
  if (!codes || codes.length === 0) codes = await readWithZxing(bitmap, base);
  return codes.map((code) => ({
    kind: isQr(code.format) ? 'qr' : 'barcode',
    format: code.format,
    text: code.text,
    rect: clipRect(padRect(code.rect, 0.08), bitmap.width, bitmap.height),
  }));
}
