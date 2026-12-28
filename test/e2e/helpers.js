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

/** The recorded requests that went to another site. blob: and data: URLs never leave the page. */
export function offSite(urls, baseURL) {
  const { origin } = new URL(baseURL);
  return urls.filter((url) => !/^(blob|data):/.test(url) && new URL(url).origin !== origin);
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

/**
 * Counts the text pixels inside each rectangle of the original image that are not painted
 * with the solid cover colour in the export. Text pixels are those that differ clearly from
 * the rectangle's most common colour. Returns [{ rect, ink, uncovered }].
 */
export async function uncoveredInk(page, original, exported, rects) {
  const toDataUrl = (bytes) => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
  return page.evaluate(
    async ({ a, b, rects }) => {
      const load = async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = new OffscreenCanvas(img.width, img.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height);
      };
      const [before, after] = [await load(a), await load(b)];
      const at = (img, x, y) => {
        const i = (y * img.width + x) * 4;
        return [img.data[i], img.data[i + 1], img.data[i + 2]];
      };
      const diff = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
      const FILL = [0x17, 0x17, 0x1b];
      return rects.map((rect) => {
        const counts = new Map();
        for (let y = rect.y; y < rect.y + rect.h; y += 1) {
          for (let x = rect.x; x < rect.x + rect.w; x += 1) {
            const key = at(before, x, y).join(',');
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
        }
        const bg = [...counts.entries()]
          .sort((p, q) => q[1] - p[1])[0][0]
          .split(',')
          .map(Number);
        let ink = 0;
        let uncovered = 0;
        for (let y = rect.y; y < rect.y + rect.h; y += 1) {
          for (let x = rect.x; x < rect.x + rect.w; x += 1) {
            if (diff(at(before, x, y), bg) < 120) continue;
            ink += 1;
            if (diff(at(after, x, y), FILL) > 30) uncovered += 1;
          }
        }
        return { rect, ink, uncovered };
      });
    },
    { a: toDataUrl(original), b: toDataUrl(exported), rects },
  );
}
