// First, so the guard is in place before any other module can make a request.
import './net-guard.js';
import { detectText } from '../lib/detectors/index.js';
import { TYPES } from '../lib/detectors/types.js';
import { snippet } from '../lib/format.js';
import { findCodes } from './codes.js';
import { findFaces } from './faces.js';

/**
 * The detection worker. It keeps the detectors, the face model and the barcode reader off
 * the main thread so the page stays responsive while a batch is analysed.
 *
 * Messages in:
 *   { id, type: 'text', doc, options }   run the text detectors over an OCR document
 *   { id, type: 'visual', bitmap }       find faces and codes in an ImageBitmap (transferred)
 * Messages out:
 *   { id, type: 'text', findings }
 *   { id, type: 'visual', findings, warnings }
 *   { id, type: 'error', message }
 */

// The worker script sits at the site root, next to the vendor folder.
const BASE = new URL('./', self.location.href).href;

function finding(type, rect, confidence, detail, text = '') {
  const meta = TYPES[type];
  const r = { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) };
  return {
    id: `${type}:${r.x}.${r.y}.${r.w}.${r.h}`,
    type,
    category: meta.category,
    label: meta.label,
    tag: meta.tag,
    detail,
    confidence: Math.round(confidence * 100) / 100,
    text,
    boxes: [r],
  };
}

const FORMAT_NAMES = { QRCode: 'QR', qr_code: 'QR', EAN13: 'EAN-13', ean_13: 'EAN-13', Code128: 'Code 128' };

async function visual(bitmap) {
  const findings = [];
  const warnings = [];
  const [faces, codes] = await Promise.allSettled([findFaces(bitmap, BASE), findCodes(bitmap, BASE)]);
  if (faces.status === 'fulfilled') {
    for (const face of faces.value) {
      if (face.colourless) {
        findings.push(
          finding('face', face.rect, Math.min(face.score, 0.45), 'No skin colour, may be an icon'),
        );
      } else {
        findings.push(finding('face', face.rect, face.score, `${Math.round(face.score * 100)}% sure`));
      }
    }
  } else {
    warnings.push(`Face detection could not run: ${faces.reason?.message ?? faces.reason}`);
  }
  if (codes.status === 'fulfilled') {
    for (const code of codes.value) {
      const format = FORMAT_NAMES[code.format] ?? code.format;
      const detail = code.text ? `${format}: ${snippet(code.text, 36)}` : format;
      findings.push(finding(code.kind, code.rect, 0.99, detail, code.text));
    }
  } else {
    warnings.push(`Code detection could not run: ${codes.reason?.message ?? codes.reason}`);
  }
  bitmap.close();
  return { findings, warnings };
}

self.addEventListener('message', async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'text') {
      self.postMessage({ id, type, findings: detectText(data.doc, data.options) });
    } else if (type === 'visual') {
      self.postMessage({ id, type, ...(await visual(data.bitmap)) });
    }
  } catch (error) {
    self.postMessage({ id, type: 'error', message: String(error?.message ?? error) });
  }
});
