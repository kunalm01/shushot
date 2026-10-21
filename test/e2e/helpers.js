import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { createWorker } from 'tesseract.js';

export const root = fileURLToPath(new URL('../..', import.meta.url));
export const fixture = (name) => path.join(root, 'test/fixtures', name);
export const expected = JSON.parse(await readFile(fixture('expected.json'), 'utf8'));

/**
 * Records every request the page makes, so a test can check that nothing left the site.
 * Returns the list, which fills as the page runs.
 */
export function recordRequests(page) {
  const urls = [];
  page.context().on('request', (request) => urls.push(request.url()));
  return urls;
}

/** Waits until every screenshot in the workspace has been analysed. */
export async function waitForAnalysis(page) {
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
}

/** The findings listed in the panel for the active screenshot: [{ id, type, text, checked }]. */
export function listedFindings(page) {
  return page.locator('#groups .item').evaluateAll((items) =>
    items.map((item) => ({
      id: item.dataset.id,
      type: item.dataset.id.split(':')[0],
      text: item.querySelector('.item__text').textContent,
      checked: item.querySelector('input').checked,
    })),
  );
}

/** Asserts that each expected finding ({ type, text? , prefix? }) is in the list. */
export function expectFindings(found, wanted) {
  for (const want of wanted) {
    const match = found.find(
      (f) =>
        f.type === want.type &&
        (want.text === undefined || f.text === want.text) &&
        (want.prefix === undefined || f.text.startsWith(want.prefix)),
    );
    expect(
      match,
      `expected a ${want.type} finding ${want.text ?? want.prefix ?? ''} in ${JSON.stringify(found)}`,
    ).toBeTruthy();
  }
}

let ocrWorker = null;

/** Reads the text in an image file with the same OCR engine and data the app ships. */
export async function readText(file) {
  ocrWorker ??= await createWorker('eng', 1, {
    langPath: path.join(root, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int'),
    cacheMethod: 'none',
  });
  const { data } = await ocrWorker.recognize(file);
  return data.text;
}

export async function closeOcr() {
  await ocrWorker?.terminate();
  ocrWorker = null;
}

/** Text with whitespace removed, so OCR spacing does not decide a comparison. */
export const squash = (text) => text.replace(/\s+/g, '');
