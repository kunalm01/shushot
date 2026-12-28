import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { inspectMetadata } from '../../src/lib/image/metadata.js';
import {
  closeOcr,
  expected,
  expectFindings,
  fixture,
  listedFindings,
  offSite,
  readText,
  recordRequests,
  squash,
  uncoveredInk,
  waitForAnalysis,
} from './helpers.js';

test.afterAll(closeOcr);

async function open(page, words = '') {
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-booted', 'true');
  if (words) {
    await page.getByRole('button', { name: 'Rules' }).click();
    await page.getByLabel('Words to always hide').fill(words);
    await page.getByRole('button', { name: 'Apply rules' }).click();
  }
}

async function exportOne(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-button').click(),
  ]);
  const file = await download.path();
  return { file, name: download.suggestedFilename(), bytes: new Uint8Array(await readFile(file)) };
}

for (const name of ['chat.png', 'terminal.png', 'profile.png', 'team.png', 'files.png']) {
  test(`${name}: finds what it should, and the export hides it`, async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    const spec = expected[name];
    await open(page, spec.words);
    await page.locator('#file-input').setInputFiles(fixture(name));
    await waitForAnalysis(page);

    const found = await listedFindings(page);
    expectFindings(found, spec.expect);
    if (spec.faces !== null) expect(found.filter((f) => f.type === 'face')).toHaveLength(spec.faces);
    for (const unwanted of spec.absent) {
      expect(found, `no ${unwanted.type} finding for "${unwanted.text}"`).not.toContainEqual(
        expect.objectContaining({ type: unwanted.type, text: unwanted.text }),
      );
    }
    for (const want of spec.expect) {
      const match = found.find((f) => f.type === want.type);
      expect(match.checked, `${want.type} is covered by default`).toBe(true);
    }

    const { file, name: saved, bytes } = await exportOne(page);
    expect(saved).toBe(name.replace('.png', '-shushot.png'));
    expect(inspectMetadata(bytes).items).toEqual([]);
    const text = squash(await readText(file));
    for (const hidden of spec.hidden) expect(text, `"${hidden}" is unreadable`).not.toContain(squash(hidden));

    // Every pixel of every sensitive value's text is painted over, edges included.
    const coverage = await uncoveredInk(page, await readFile(fixture(name)), bytes, spec.secrets);
    for (const { rect, ink, uncovered } of coverage) {
      expect(ink, `text found at ${JSON.stringify(rect)}`).toBeGreaterThan(0);
      expect(uncovered, `uncovered text pixels at ${JSON.stringify(rect)}`).toBe(0);
    }

    expect(offSite(requests, baseURL)).toEqual([]);
  });
}

test('toggling, category switches, undo and redo change what is covered', async ({ page }) => {
  await open(page);
  await page.locator('#file-input').setInputFiles(fixture('chat.png'));
  await waitForAnalysis(page);

  const email = page.locator('#groups .item', { hasText: 'sam.k@example.com' });
  await email.locator('input').uncheck();
  await expect(page.locator('#marks .mark--personal')).toHaveClass(/is-off/);
  await expect(page.locator('#summary')).toContainText('of');

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect(email.locator('input')).toBeChecked();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z');
  await expect(email.locator('input')).not.toBeChecked();

  await page.getByRole('switch', { name: /cover phone numbers/i }).uncheck();
  await expect(
    page.locator('#groups .item', { hasText: '+91 98765 43210' }).locator('input'),
  ).not.toBeChecked();

  // Uncovered things must stay readable in the export.
  const { file } = await exportOne(page);
  const text = squash(await readText(file));
  expect(text).toContain('sam.k@example.com');
  expect(text).toContain('98765');
  expect(text).not.toContain('ABCPK1234F');
});

test('boxes can be drawn with the pointer and added with the keyboard', async ({ page }) => {
  await open(page);
  await page.locator('#file-input').setInputFiles(fixture('chat.png'));
  await waitForAnalysis(page);

  // "Saturday" is not sensitive, so nothing covers it until a box is drawn over it.
  const canvas = page.locator('#canvas');
  const box = await canvas.boundingBox();
  const word = { x: 0.32, y: 0.15, w: 0.12, h: 0.04 };
  await page.mouse.move(box.x + box.width * (word.x - 0.02), box.y + box.height * (word.y - 0.01));
  await page.mouse.down();
  await page.mouse.move(
    box.x + box.width * (word.x + word.w + 0.03),
    box.y + box.height * (word.y + word.h),
    {
      steps: 6,
    },
  );
  await page.mouse.up();
  await expect(page.locator('#groups .group', { hasText: 'Added by you' }).locator('.item')).toHaveCount(1);

  await page.locator('body').press('b');
  await expect(page.locator('#marks .mark--manual')).toHaveCount(2);
  await expect(page.locator('#marks .mark--manual').nth(1)).toBeFocused();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Delete');
  await expect(page.locator('#marks .mark--manual')).toHaveCount(1);

  const { file } = await exportOne(page);
  expect(squash(await readText(file))).not.toContain('Saturday');
});

test('a JPEG with GPS metadata exports clean in every cover style', async ({ page }) => {
  const source = new Uint8Array(await readFile(fixture('photo.jpg')));
  expect(inspectMetadata(source).gps).not.toBeNull();

  await open(page);
  await page.locator('#file-input').setInputFiles(fixture('photo.jpg'));
  await waitForAnalysis(page);
  await expect(page.locator('#notes')).toContainText('GPS location');
  expectFindings(await listedFindings(page), expected['photo.jpg'].expect);

  await page.locator('#format-select').selectOption('jpeg');
  for (const style of ['Label', 'Pixelate', 'Blur', 'Solid']) {
    await page.locator('#style-picker').getByRole('button', { name: style }).click();
    const { name, bytes } = await exportOne(page);
    expect(name).toBe('photo-shushot.jpg');
    const meta = inspectMetadata(bytes);
    expect(meta.format).toBe('jpeg');
    expect(meta.items, `${style} export carries no metadata`).toEqual([]);
  }
  await expect(page.locator('#done')).toContainText('GPS location');
});

test('a batch downloads as one ZIP with every image', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Try sample screenshots' }).click();
  await expect(page.getByRole('tab')).toHaveCount(3);
  await waitForAnalysis(page);
  await expect(page.locator('#download-label')).toHaveText('Download all 3 (.zip)');

  await page.locator('body').press(']');
  await expect(page.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');

  const { name, bytes } = await exportOne(page);
  expect(name).toBe('shushot-screenshots.zip');
  const names = new TextDecoder().decode(bytes);
  for (const file of ['chat-shushot.png', 'terminal-shushot.png', 'profile-shushot.png'])
    expect(names).toContain(file);
});

test('a file that will not open does not leave the last screenshot on show', async ({ page }) => {
  await open(page);
  await page.locator('#file-input').setInputFiles(fixture('chat.png'));
  await waitForAnalysis(page);
  await page
    .locator('#file-input')
    .setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a png') });
  await expect(page.locator('#summary')).toContainText("couldn't be read");
  await expect(page.locator('#canvas')).toBeHidden();
  await page.getByRole('tab').first().click();
  await expect(page.locator('#canvas')).toBeVisible();
});

test('the review screen fits a 320 px wide phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await open(page);
  // Three screenshots, so that every export button is showing.
  await page.getByRole('button', { name: 'Try sample screenshots' }).click();
  await waitForAnalysis(page);
  // A mobile browser widens its layout to fit anything that sticks out.
  expect(await page.evaluate(() => window.innerWidth)).toBe(320);
  await context.close();
});

// MediaPipe's usage logger sends on a one minute timer, so a shorter test cannot see it.
test('nothing goes to another site, even a minute after analysis', async ({ page, context, baseURL }) => {
  test.setTimeout(150_000);
  // Stop anything off-site here, so a failing run sends nothing to anyone.
  await context.route(
    (url) => offSite([url.href], baseURL).length > 0,
    (route) => route.abort(),
  );
  const requests = recordRequests(page);
  await open(page);
  await page.getByRole('button', { name: 'Try sample screenshots' }).click();
  await waitForAnalysis(page);
  await page.waitForTimeout(75_000);
  expect(offSite(requests, baseURL)).toEqual([]);
});

test('the page carries a strict Content-Security-Policy', async ({ page }) => {
  await page.goto('/');
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("connect-src 'self'");
  expect(policy).not.toMatch(/'unsafe-eval'/);
  // A request to another origin is refused by the browser.
  const blocked = await page.evaluate(() =>
    fetch('https://example.com/').then(
      () => false,
      () => true,
    ),
  );
  expect(blocked).toBe(true);
});

test('after one visit, the app analyses screenshots with no network', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    // Wait until the install step has cached everything and the worker controls the page.
    while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 100));
    return registration.active.state;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-booted', 'true');
  await page.locator('#file-input').setInputFiles(fixture('chat.png'));
  await waitForAnalysis(page);
  expectFindings(await listedFindings(page), [{ type: 'phone', text: '+91 98765 43210' }, { type: 'face' }]);
});
