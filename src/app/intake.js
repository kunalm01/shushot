import { inspectMetadata } from '../lib/image/metadata.js';

/**
 * Turns files from a drop, paste or file picker into screenshot entries ready for analysis.
 */

const ACCEPTED = /^image\/(png|jpeg|webp|gif|bmp|avif)$/;
const MAX_PIXELS = 50_000_000;

let counter = 0;

/** Keeps only image files from a FileList or DataTransfer, in their original order. */
export function imageFiles(list) {
  return [...(list ?? [])].filter((file) => file && ACCEPTED.test(file.type));
}

/** Files from a paste or drop, including images copied straight from another app. */
export function filesFromTransfer(transfer) {
  if (!transfer) return [];
  const files = imageFiles(transfer.files);
  if (files.length) return files;
  return imageFiles([...(transfer.items ?? [])].filter((i) => i.kind === 'file').map((i) => i.getAsFile()));
}

function pastedName(file, index) {
  // Pasted images arrive as "image.png"; number them so a batch has distinct names.
  if (file.name && file.name !== 'image.png') return file.name;
  const ext = file.type === 'image/jpeg' ? 'jpg' : (file.type.split('/')[1] ?? 'png');
  return `pasted-${index}.${ext}`;
}

/**
 * Decodes a file into a screenshot entry. A file that cannot be decoded, or is too large to
 * work with, comes back with status 'error' and a message instead of throwing.
 */
export async function loadImage(file) {
  counter += 1;
  const image = {
    id: `img${counter}`,
    name: pastedName(file, counter),
    file,
    status: 'queued',
    stage: 'Waiting',
    progress: 0,
    text: [],
    visual: [],
    warnings: [],
    metadata: { items: [], gps: null },
    thumb: URL.createObjectURL(file),
  };
  try {
    const [bitmap, bytes] = await Promise.all([
      createImageBitmap(file, { imageOrientation: 'from-image' }),
      file.arrayBuffer(),
    ]);
    image.metadata = inspectMetadata(new Uint8Array(bytes));
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      bitmap.close();
      throw new Error('This image is over 50 megapixels, too large to work with in a browser tab.');
    }
    image.bitmap = bitmap;
    image.width = bitmap.width;
    image.height = bitmap.height;
  } catch (error) {
    image.status = 'error';
    image.error = error?.message?.includes('megapixels')
      ? error.message
      : 'This file could not be opened as an image.';
  }
  return image;
}

/** Frees the memory an entry holds. */
export function releaseImage(image) {
  image.bitmap?.close();
  URL.revokeObjectURL(image.thumb);
}
