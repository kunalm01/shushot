import { outputName, uniqueNames } from '../lib/format.js';
import { createZip } from '../lib/zip.js';
import { encodeCovered } from './cover.js';
import { coverRegions, review } from './state.js';

/**
 * Saving and copying covered screenshots.
 */

async function fontsReady() {
  // The label style draws text with the app's mono font, so it must be loaded first.
  try {
    await document.fonts.load('500 16px "Plex Mono"');
  } catch {
    // A system monospace font is used instead.
  }
}

export async function renderImage(image, format) {
  await fontsReady();
  return encodeCovered(image.bitmap, coverRegions(image), review().style, format);
}

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Downloads each image as its own file. */
export async function downloadEach(images, format) {
  const names = uniqueNames(images.map((image) => outputName(image.name, format)));
  for (const [i, image] of images.entries()) {
    save(await renderImage(image, format), names[i]);
  }
}

/** Downloads one image as a file, or several as one ZIP archive. */
export async function download(images, format) {
  if (images.length === 1) return downloadEach(images, format);
  const names = uniqueNames(images.map((image) => outputName(image.name, format)));
  const files = [];
  for (const [i, image] of images.entries()) {
    const blob = await renderImage(image, format);
    files.push({ name: names[i], data: new Uint8Array(await blob.arrayBuffer()) });
  }
  save(new Blob([createZip(files)], { type: 'application/zip' }), 'shushot-screenshots.zip');
}

export function canCopyImages() {
  return typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function';
}

/**
 * Copies one covered image to the clipboard as PNG, the one image type every clipboard
 * accepts. The ClipboardItem gets a promise so Safari keeps the click's permission while
 * the image renders.
 */
export async function copyImage(image) {
  const blob = renderImage(image, 'png');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}
