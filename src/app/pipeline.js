import { changed, state } from './state.js';

/**
 * Runs each screenshot through analysis: face and code detection, then OCR, then the text
 * detectors. Progress is written onto the image so the strip and the stage can show it.
 */

// Tesseract status messages and where each sits on the image's progress bar.
const OCR_STAGES = {
  loading: [0, 0.04, 'Starting the text reader'],
  'loading tesseract core': [0.04, 0.12, 'Loading the text reader'],
  'initializing tesseract': [0.12, 0.14, 'Loading the text reader'],
  'loading language traineddata': [0.14, 0.22, 'Loading language data'],
  'initializing api': [0.22, 0.24, 'Loading language data'],
  'recognizing text': [0.24, 0.9, 'Reading text'],
};

const FIRST_RUN_NOTE = 'First run only. The reader loads from this site, not the internet.';

function namespace(findings, imageId) {
  // Finding ids come from positions in one image; prefixing the image id keeps decisions
  // about one screenshot from applying to another.
  return findings.map((f) => ({ ...f, id: `${f.type}:${imageId}:${f.id.slice(f.type.length + 1)}` }));
}

export function createPipeline({ ocr, detector }) {
  function setProgress(image, stage, progress, note = '') {
    image.stage = stage;
    image.progress = Math.max(image.progress ?? 0, progress);
    image.note = note;
    changed();
  }

  async function analyze(image) {
    image.status = 'reading';
    image.progress = 0;
    setProgress(image, 'Looking for faces and codes', 0.01);
    try {
      // Faces and codes come first: code areas are blanked out before OCR so their
      // patterns are not read as text.
      const { findings, warnings } = await detector.visual(await createImageBitmap(image.bitmap));
      const masks = findings.filter((f) => f.category === 'codes').flatMap((f) => f.boxes);
      setProgress(image, 'Waiting for the text reader', 0.02);
      const doc = await ocr.read(image.bitmap, {
        masks,
        onProgress: ({ status, progress = 0 }) => {
          const [from, to, label] = OCR_STAGES[status] ?? [image.progress, image.progress, image.stage];
          const loading = status !== 'recognizing text' && status !== 'loading';
          setProgress(image, label, from + (to - from) * progress, loading ? FIRST_RUN_NOTE : '');
        },
      });
      if (!state.images.includes(image)) return;
      image.doc = doc;
      image.status = 'checking';
      setProgress(image, 'Checking what was found', 0.92);
      const text = await detector.text(doc, { customWords: state.words });
      image.text = namespace(text, image.id);
      image.visual = namespace(findings, image.id);
      image.warnings = warnings;
      image.status = 'ready';
      setProgress(image, 'Done', 1);
    } catch (error) {
      image.status = 'error';
      image.error = `Analysis failed: ${error?.message ?? error}`;
      changed();
    }
  }

  /** Runs the text detectors again, for new custom words, without reading the image again. */
  async function redetect(image) {
    if (!image.doc) return;
    image.text = namespace(await detector.text(image.doc, { customWords: state.words }), image.id);
    changed();
  }

  return { analyze, redetect };
}
