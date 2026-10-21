// Builds the static site into dist/.
//
// esbuild bundles the app (an ES module), the detection worker (a classic script, because
// MediaPipe and tesseract load their WebAssembly with importScripts) and the stylesheet.
// The OCR engine, language data, face model and barcode reader are copied from
// node_modules and vendor/ so the site never fetches anything from another origin. Last, the
// service worker is written with the list of files to cache for offline use and a version
// derived from their contents.
//
// Usage: node scripts/build.js            one build
//        import { build } from './build.js' and call build({ watch: true }) to rebuild on change
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(root, 'dist');

// [source relative to the repo, destination relative to dist/, precache?]
// The non-SIMD builds only serve browsers without WebAssembly SIMD, so they are cached the
// first time such a browser asks for them rather than downloaded by everyone up front.
const VENDOR_FILES = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'vendor/tesseract/worker.min.js', true],
  [
    'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
    'vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js',
    true,
  ],
  [
    'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
    'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js',
    true,
  ],
  [
    'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
    'vendor/tesseract/core/tesseract-core-lstm.wasm.js',
    false,
  ],
  [
    'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    'vendor/tesseract/lang/eng.traineddata.gz',
    true,
  ],
  [
    'node_modules/@tesseract.js-data/hin/4.0.0_best_int/hin.traineddata.gz',
    'vendor/tesseract/lang/hin.traineddata.gz',
    true,
  ],
  [
    'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js',
    'vendor/mediapipe/vision_wasm_internal.js',
    true,
  ],
  [
    'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm',
    'vendor/mediapipe/vision_wasm_internal.wasm',
    true,
  ],
  [
    'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js',
    'vendor/mediapipe/vision_wasm_nosimd_internal.js',
    false,
  ],
  [
    'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm',
    'vendor/mediapipe/vision_wasm_nosimd_internal.wasm',
    false,
  ],
  ['vendor/models/blaze_face_short_range.tflite', 'vendor/models/blaze_face_short_range.tflite', true],
  ['node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', 'vendor/zxing/zxing_reader.wasm', true],
];

// Licence texts shipped next to the vendored code they cover.
const LICENSES = [
  ['node_modules/tesseract.js/LICENSE.md', 'vendor/tesseract/LICENSE-tesseract.js.md'],
  ['node_modules/tesseract.js-core/LICENSE', 'vendor/tesseract/LICENSE-tesseract.js-core'],
  ['node_modules/@mediapipe/tasks-vision/README.md', 'vendor/mediapipe/README.md'],
  ['vendor/models/README.md', 'vendor/models/README.md'],
  ['node_modules/zxing-wasm/LICENSE', 'vendor/zxing/LICENSE'],
  ['node_modules/libphonenumber-js/LICENSE', 'vendor/LICENSE-libphonenumber-js'],
  ['node_modules/@fontsource/ibm-plex-sans/LICENSE', 'fonts/LICENSE-ibm-plex'],
];

const STATIC_FILES = ['index.html', 'manifest.webmanifest', 'src/theme-boot.js:theme-boot.js'];

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function copyVendor() {
  for (const [from, to] of VENDOR_FILES) {
    const target = path.join(dist, to);
    await mkdir(path.dirname(target), { recursive: true });
    if (from.endsWith('.js')) {
      // Drop the source map comment so devtools does not ask for a map that is not shipped.
      const code = await readFile(path.join(root, from), 'utf8');
      await writeFile(target, code.replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '\n'));
    } else {
      await cp(path.join(root, from), target);
    }
  }
  for (const [from, to] of LICENSES) {
    if (await exists(path.join(root, from))) await cp(path.join(root, from), path.join(dist, to));
  }
}

async function copyStatic() {
  for (const entry of STATIC_FILES) {
    const [from, to = from] = entry.split(':');
    await cp(path.join(root, from), path.join(dist, to));
  }
  await cp(path.join(root, 'assets'), path.join(dist, 'assets'), { recursive: true });
}

const appOptions = {
  entryPoints: { app: path.join(root, 'src/main.js') },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  sourcemap: 'linked',
  outdir: dist,
  logLevel: 'warning',
};

const workerOptions = {
  entryPoints: { 'detect-worker': path.join(root, 'src/worker/detect-worker.js') },
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  sourcemap: 'linked',
  outdir: dist,
  logLevel: 'warning',
  // zxing-wasm reads import.meta.url only to build a default CDN path, which the worker
  // replaces with a local one.
  define: { 'import.meta.url': '""' },
};

const styleOptions = {
  entryPoints: { styles: path.join(root, 'src/styles/main.css') },
  bundle: true,
  minify: true,
  outdir: dist,
  loader: { '.woff2': 'file', '.woff': 'file' },
  assetNames: 'fonts/[name]-[hash]',
  logLevel: 'warning',
};

async function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out.sort();
}

/** Writes dist/sw.js with the precache list and a content hash as its version. */
async function writeServiceWorker() {
  const skip = new Set(VENDOR_FILES.filter(([, , pre]) => !pre).map(([, to]) => to));
  const files = (await listFiles(dist)).filter(
    (f) => f !== 'sw.js' && !f.endsWith('.map') && !skip.has(f) && !/LICENSE|README/.test(f),
  );
  const hash = createHash('sha256');
  for (const file of files) hash.update(file).update(await readFile(path.join(dist, file)));
  const version = hash.digest('hex').slice(0, 12);
  const template = await readFile(path.join(root, 'src/sw.js'), 'utf8');
  const precache = ['./', ...files.filter((f) => f !== 'index.html')];
  const code = template
    .replace("'__VERSION__'", JSON.stringify(version))
    .replace("['__PRECACHE__']", JSON.stringify(precache));
  await writeFile(path.join(dist, 'sw.js'), code);
  return { version, count: precache.length };
}

export async function build({ watch = false, onRebuild } = {}) {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });
  await Promise.all([copyVendor(), copyStatic()]);

  if (!watch) {
    await Promise.all([esbuild.build(appOptions), esbuild.build(workerOptions), esbuild.build(styleOptions)]);
    return writeServiceWorker();
  }

  // In watch mode each bundle rebuilds on its own; static files and the service worker are
  // refreshed after every rebuild so the dev server always serves a consistent site. The
  // refreshes run one after another because the three bundles can finish at the same time.
  let queue = Promise.resolve();
  const refresh = {
    name: 'refresh',
    setup(b) {
      b.onEnd((result) => {
        if (result.errors.length) return;
        queue = queue.then(async () => {
          await copyStatic();
          onRebuild?.(await writeServiceWorker());
        });
        return queue;
      });
    },
  };
  const contexts = await Promise.all(
    [appOptions, workerOptions, styleOptions].map((o) => esbuild.context({ ...o, plugins: [refresh] })),
  );
  await Promise.all(contexts.map((c) => c.watch()));
  return contexts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { version, count } = await build();
    console.log(`Built dist/ (version ${version}, ${count} files cached for offline use)`);
  } catch (error) {
    console.error(`Build failed: ${error.message}`);
    process.exit(1);
  }
}
