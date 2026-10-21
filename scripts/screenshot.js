// Renders the README images, the social preview card and the app icons from the real app in
// headless Chromium, using the fake sample screenshots.
//
// Output:
//   docs/before-after.png    a sample screenshot next to the image shushot exported for it
//   docs/review-light.png    the review screen, light theme
//   docs/review-dark.png     the review screen, dark theme
//   docs/mobile.png          the review screen at phone width
//   docs/review.gif          a short recording of the review flow
//   assets/og.png            1200x630 link preview
//   assets/apple-touch-icon.png, assets/icon-192.png, assets/icon-512.png,
//   assets/icon-maskable-512.png
//
// Usage: npm run screenshot (builds dist/ first)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from './build.js';
import { startStaticServer } from './static-server.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const docs = path.join(root, 'docs');
const assets = path.join(root, 'assets');
const sample = (name) => path.join(root, 'assets/samples', name);

/** Opens the app with the given theme and size and loads screenshots into it. */
async function openApp(browser, url, { theme = 'light', viewport, files = ['chat.png'], scale = 2 }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    colorScheme: theme,
    reducedMotion: 'reduce',
  });
  await context.addInitScript((value) => localStorage.setItem('shushot:theme', value), theme);
  const page = await context.newPage();
  await page.goto(url);
  await page.locator('#file-input').setInputFiles(files.map(sample));
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  return { context, page };
}

/** Points at the first phone mark, so the image shows the hover tag. */
async function hoverFirstMark(page, selector = '.mark--phone') {
  const mark = page.locator(selector).first();
  if (await mark.count()) await mark.hover();
  await page.waitForTimeout(150);
}

async function exportBytes(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-button').click(),
  ]);
  return readFile(await download.path());
}

async function beforeAfter(browser, url) {
  const { context, page } = await openApp(browser, url, { viewport: { width: 1360, height: 900 }, scale: 1 });
  const after = await exportBytes(page);
  await context.close();
  const before = await readFile(sample('chat.png'));
  const card = await browser.newPage({ viewport: { width: 1640, height: 1100 }, deviceScaleFactor: 1 });
  const src = (bytes) => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
  await card.setContent(`<!doctype html><style>
    body { margin: 0; background: #f3f1ea; font: 600 22px -apple-system, 'Helvetica Neue', sans-serif; color: #17171b; }
    .wrap { display: flex; gap: 48px; padding: 40px 48px 48px; align-items: flex-start; width: max-content; }
    figure { margin: 0; display: grid; gap: 14px; }
    figcaption { display: flex; align-items: center; gap: 10px; letter-spacing: -0.01em; }
    figcaption span { font: 500 15px ui-monospace, Menlo, monospace; color: #65625a; }
    img { display: block; width: 700px; border-radius: 10px; box-shadow: 0 1px 2px rgb(30 25 10 / .06), 0 24px 50px -24px rgb(30 25 10 / .45); }
  </style><div class="wrap" id="card">
    <figure><figcaption>Before <span>chat.png</span></figcaption><img src="${src(before)}"></figure>
    <figure><figcaption>After <span>chat-shushot.png</span></figcaption><img src="${src(after)}"></figure>
  </div>`);
  await card.locator('#card').screenshot({ path: path.join(docs, 'before-after.png') });
  await card.close();
  return { before, after };
}

async function reviewShots(browser, url) {
  for (const theme of ['light', 'dark']) {
    const { context, page } = await openApp(browser, url, {
      theme,
      viewport: { width: 1440, height: 900 },
      files: ['chat.png', 'terminal.png', 'profile.png'],
    });
    await hoverFirstMark(page);
    await page.screenshot({ path: path.join(docs, `review-${theme}.png`) });
    await context.close();
  }
  const { context, page } = await openApp(browser, url, { viewport: { width: 390, height: 844 }, scale: 3 });
  await page.screenshot({ path: path.join(docs, 'mobile.png'), fullPage: false });
  await context.close();
}

async function ogCard(browser, { before, after }) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const src = (bytes) => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
  const svg = await readFile(path.join(assets, 'favicon.svg'), 'utf8');
  await page.setContent(`<!doctype html><style>
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #f3f1ea; font-family: -apple-system, 'Helvetica Neue', sans-serif; color: #17171b; }
    .text { position: absolute; left: 64px; top: 70px; width: 470px; }
    .brand { display: flex; align-items: center; gap: 14px; font-weight: 600; font-size: 30px; letter-spacing: -0.02em; }
    .brand svg { width: 46px; height: 46px; }
    h1 { margin: 44px 0 20px; font-size: 56px; line-height: 1.02; letter-spacing: -0.035em; }
    h1 i { font-style: normal; background: #17171b; color: transparent; border-radius: 6px; }
    p { margin: 0; font-size: 23px; line-height: 1.4; color: #3a3935; }
    .shots { position: absolute; left: 560px; top: 46px; display: flex; gap: 22px; }
    img { width: 300px; border-radius: 10px; box-shadow: 0 24px 50px -24px rgb(30 25 10 / .5); }
    img:last-child { margin-top: 60px; }
  </style>
  <div class="text"><div class="brand">${svg}shushot</div>
  <h1>Share the screenshot, not the <i>secrets</i>.</h1>
  <p>Finds and covers phone numbers, IDs, cards, keys, faces and QR codes. In your browser, offline, nothing uploaded.</p></div>
  <div class="shots"><img src="${src(before)}"><img src="${src(after)}"></div>`);
  await page.screenshot({ path: path.join(assets, 'og.png') });
  await page.close();
}

async function icons(browser) {
  // The icon is drawn square; launchers and iOS round the corners themselves.
  const svg = (await readFile(path.join(assets, 'favicon.svg'), 'utf8')).replace('rx="14"', 'rx="0"');
  const targets = [
    ['apple-touch-icon.png', 180, 0],
    ['icon-192.png', 192, 0],
    ['icon-512.png', 512, 0],
    // Maskable icons keep their content inside the central 80% safe zone.
    ['icon-maskable-512.png', 512, 0.12],
  ];
  for (const [file, size, inset] of targets) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const pad = Math.round(size * inset);
    await page.setContent(
      `<!doctype html><style>html,body{margin:0;background:#17171b}svg{display:block;width:${size - 2 * pad}px;height:${size - 2 * pad}px;margin:${pad}px}</style>${svg}`,
    );
    await page.screenshot({ path: path.join(assets, file), clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
  }
}

/** Records the review flow as an animated GIF, encoded in the page with gifenc. */
async function reviewGif(browser, url) {
  const viewport = { width: 1200, height: 760 };
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: 'light' });
  await context.addInitScript(() => localStorage.setItem('shushot:theme', 'light'));
  const page = await context.newPage();
  await page.goto(url);
  const frames = [];
  const grab = async (delay) => frames.push({ png: await page.screenshot(), delay });

  await grab(1400);
  await page.locator('#file-input').setInputFiles([sample('chat.png')]);
  for (let i = 0; i < 6; i += 1) {
    await page.waitForTimeout(250);
    await grab(250);
  }
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 120_000 });
  await page.waitForTimeout(200);
  await grab(1600);
  await page.locator('.mark--phone').first().hover();
  await page.waitForTimeout(150);
  await grab(1100);
  await page.locator('#groups .item', { hasText: 'sam.k@example.com' }).locator('input').uncheck();
  await page.mouse.move(10, 10);
  await page.waitForTimeout(150);
  await grab(1300);
  await page.locator('[data-view="preview"]').click();
  await page.waitForTimeout(200);
  await grab(1800);
  await page.locator('#style-picker').getByRole('button', { name: 'Label' }).click();
  await page.waitForTimeout(200);
  await grab(1800);
  await exportBytes(page);
  await page.waitForTimeout(250);
  await grab(2200);
  await context.close();

  const encoder = await browser.newPage();
  const gifenc = await readFile(path.join(root, 'node_modules/gifenc/dist/gifenc.esm.js'), 'utf8');
  await encoder.setContent('<!doctype html><body></body>');
  const bytes = await encoder.evaluate(
    async ({ gifenc, frames, width, height }) => {
      const url = URL.createObjectURL(new Blob([gifenc], { type: 'text/javascript' }));
      const { GIFEncoder, quantize, applyPalette } = await import(url);
      const gif = GIFEncoder();
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      for (const frame of frames) {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(frame.png)], { type: 'image/png' }));
        ctx.drawImage(bitmap, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);
        const palette = quantize(data, 256);
        gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: frame.delay });
      }
      gif.finish();
      return [...gif.bytes()];
    },
    { gifenc, frames: frames.map((f) => ({ png: [...f.png], delay: f.delay })), width: 900, height: 570 },
  );
  await writeFile(path.join(docs, 'review.gif'), Uint8Array.from(bytes));
  await encoder.close();
}

async function main() {
  await mkdir(docs, { recursive: true });
  await build();
  const { server, url } = await startStaticServer(path.join(root, 'dist'));
  const browser = await chromium.launch();
  try {
    const pair = await beforeAfter(browser, `${url}/`);
    await reviewShots(browser, `${url}/`);
    await ogCard(browser, pair);
    await icons(browser);
    await reviewGif(browser, `${url}/`);
    console.log('Saved docs/ images, assets/og.png and the app icons');
  } finally {
    await browser.close();
    server.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(`Screenshot failed: ${error.message}`);
  process.exit(1);
}
