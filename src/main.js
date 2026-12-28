import { midSentence, plural } from './lib/format.js';
import { isBoxCovered, isCovered } from './lib/review.js';
import { $, $$, isTyping, labelModifierKeys } from './app/dom.js';
import { createDetector } from './app/detector.js';
import { canCopyImages, copyImage, download, downloadEach } from './app/exporter.js';
import { filesFromTransfer, imageFiles, loadImage, releaseImage } from './app/intake.js';
import { createOcr } from './app/ocr.js';
import { createPipeline } from './app/pipeline.js';
import { writeItem } from './app/storage.js';
import {
  act,
  activeImage,
  boxesOf,
  canRedo,
  canUndo,
  changed,
  findingsOf,
  redoReview,
  resetReview,
  review,
  state,
  subscribe,
  undoReview,
} from './app/state.js';
import { createPanel } from './ui/panel.js';
import { createRules, loadCurrentRules, saveCurrentRules } from './ui/rules.js';
import { createStrip } from './ui/strip.js';
import { createViewer } from './ui/viewer.js';

// Every file the app loads sits next to index.html, so paths are relative to the page.
const BASE = new URL('./', document.baseURI).href;
const SAMPLES = ['chat.png', 'terminal.png', 'profile.png'];
const STYLES = ['solid', 'blur', 'pixelate', 'label'];

const ocr = createOcr(BASE);
const detector = createDetector(BASE);
const pipeline = createPipeline({ ocr, detector });
const app = $('#app');

// Toast

let toastTimer = 0;
function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('is-visible'), 3200);
}

// Theme

function currentTheme() {
  const explicit = document.documentElement.dataset.theme;
  if (explicit) return explicit;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function renderThemeButton() {
  const dark = currentTheme() === 'dark';
  const button = $('#theme-toggle');
  button.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  button.title = button.getAttribute('aria-label');
  button.querySelector('use').setAttribute('href', dark ? '#i-sun' : '#i-moon');
}
$('#theme-toggle').addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  writeItem('shushot:theme', next);
  renderThemeButton();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderThemeButton);

// Review actions

function toggle(id, covered) {
  act({ type: 'toggle', id, covered });
}
function addBox(rect) {
  const image = activeImage();
  if (!image || image.status !== 'ready') return null;
  const box = {
    id: `manual:${image.id}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    imageId: image.id,
    ...rect,
  };
  act({ type: 'addBox', box });
  return box;
}
function addBoxFromKeyboard() {
  const image = activeImage();
  if (!image || image.status !== 'ready') return;
  if (state.view !== 'review') setView('review');
  const box = addBox(viewer.defaultBox(image));
  if (box) requestAnimationFrame(() => requestAnimationFrame(() => viewer.focusMark(box.id)));
  toast('Box added. Arrow keys move it, Shift with arrows resizes it.');
}
function removeBox(id) {
  act({ type: 'removeBox', id });
}
function setHot(id) {
  viewer.setHot(id);
  panel.setHot(id);
}
function setView(view) {
  state.view = view;
  for (const button of $$('[data-view]'))
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  changed();
}
function setStyle(style) {
  act({ type: 'style', style });
  saveCurrentRules({ words: state.words, hindi: state.hindi, categories: review().categories, style });
}

const viewer = createViewer({
  onToggle: toggle,
  onAddBox: addBox,
  onMoveBox: (id, rect) => act({ type: 'moveBox', id, rect }),
  onRemoveBox: removeBox,
  onHot: setHot,
});
const panel = createPanel({
  onToggle: toggle,
  onCategory: (category, on) => act({ type: 'category', category, on }),
  onAll: (on) => act({ type: 'all', on }),
  onRemoveBox: removeBox,
  onHot: setHot,
  onFocusMark: (id) => {
    setView('review');
    requestAnimationFrame(() => viewer.focusMark(id));
  },
  onAddBox: addBoxFromKeyboard,
});
const strip = createStrip({ onSelect: selectImage });

function selectImage(id) {
  if (state.activeId === id) return;
  state.activeId = id;
  changed();
}
function stepImage(delta) {
  const index = state.images.findIndex((i) => i.id === state.activeId);
  if (index < 0 || state.images.length < 2) return;
  selectImage(state.images[(index + delta + state.images.length) % state.images.length].id);
}

// Intake

async function addFiles(files) {
  const list = imageFiles(files);
  if (list.length === 0) {
    toast('Those files are not images shushot can open. Try PNG, JPEG, WebP, GIF or BMP.');
    return;
  }
  state.exported = null;
  const images = await Promise.all(list.map(loadImage));
  state.images.push(...images);
  state.activeId = images[0].id;
  changed();
  for (const image of images) {
    if (image.status !== 'error') pipeline.analyze(image);
  }
}

async function loadSamples() {
  const button = $('#sample-button');
  button.disabled = true;
  try {
    const files = await Promise.all(
      SAMPLES.map(async (name) => {
        const response = await fetch(`${BASE}assets/samples/${name}`);
        if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
        return new File([await response.blob()], name, { type: 'image/png' });
      }),
    );
    await addFiles(files);
  } catch (error) {
    toast(`The samples could not be loaded (${error.message}).`);
  } finally {
    button.disabled = false;
  }
}

function restart() {
  for (const image of state.images) releaseImage(image);
  state.images = [];
  state.activeId = null;
  state.view = 'review';
  state.exported = null;
  const { categories, style } = review();
  resetReview({ categories, style });
  setView('review');
  $('#file-input').value = '';
  requestAnimationFrame(() => $('#choose-button').focus());
}

const fileInput = $('#file-input');
const chooseFiles = () => fileInput.click();
fileInput.addEventListener('change', () => {
  addFiles(fileInput.files);
  fileInput.value = '';
});
$('#choose-button').addEventListener('click', chooseFiles);
$('#add-button').addEventListener('click', chooseFiles);
$('#sample-button').addEventListener('click', loadSamples);

document.addEventListener('paste', (event) => {
  if (isTyping(event)) return;
  const files = filesFromTransfer(event.clipboardData);
  if (!files.length) {
    toast('The clipboard has no image. Copy a screenshot first, then paste.');
    return;
  }
  event.preventDefault();
  addFiles(files);
});

// Drag and drop anywhere on the page. A counter tracks nested dragenter/dragleave pairs.
let dragDepth = 0;
const veil = $('#drop-veil');
const hasFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
window.addEventListener('dragenter', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth += 1;
  if (state.images.length) veil.hidden = false;
  else $('#dropzone').classList.add('is-over');
});
window.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    veil.hidden = true;
    $('#dropzone').classList.remove('is-over');
  }
});
window.addEventListener('drop', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  veil.hidden = true;
  $('#dropzone').classList.remove('is-over');
  addFiles(filesFromTransfer(event.dataTransfer));
});

// Toolbar and panel controls

for (const button of $$('[data-view]')) button.addEventListener('click', () => setView(button.dataset.view));
for (const button of $$('[data-style]'))
  button.addEventListener('click', () => setStyle(button.dataset.style));
$('#add-box-button').addEventListener('click', addBoxFromKeyboard);
$('#undo-button').addEventListener('click', () => undoReview());
$('#redo-button').addEventListener('click', () => redoReview());
$('#format-select').addEventListener('change', (event) => {
  state.format = event.target.value;
  state.exported = null;
  changed();
});

function readyImages() {
  return state.images.filter((i) => i.status === 'ready');
}

function exportSummary(images, verb) {
  const covered = images.reduce((n, image) => n + coverRegionsCount(image), 0);
  // GPS first, since it is the one people most need to know about.
  const kinds = new Map();
  for (const item of images.flatMap((i) => i.metadata.items))
    if (!kinds.has(item.key)) kinds.set(item.key, item);
  const labels = [...kinds.values()]
    .sort((a, b) => (b.key === 'gps') - (a.key === 'gps'))
    .map((m) => midSentence(m.label));
  const meta = labels.length ? ` Removed ${labels.slice(0, 3).join(', ')}.` : ' No metadata carried over.';
  return {
    title: verb,
    text: `${plural(images.length, 'image')}, ${plural(covered, 'area')} covered.${meta}`,
  };
}

function coverRegionsCount(image) {
  const current = review();
  return (
    findingsOf(image).filter((f) => isCovered(current, f)).length +
    boxesOf(image).filter((b) => isBoxCovered(current, b)).length
  );
}

async function runExport(kind) {
  const images = kind === 'copy' ? [activeImage()].filter(Boolean) : readyImages();
  if (!images.length || images.some((i) => i.status !== 'ready')) return;
  if (state.images.some((i) => i.status !== 'ready' && i.status !== 'error') && kind !== 'copy') return;
  try {
    if (kind === 'copy') {
      await copyImage(images[0]);
      state.exported = exportSummary(images, 'Copied to the clipboard');
      toast('Copied. Paste it anywhere.');
    } else if (kind === 'each') {
      await downloadEach(images, state.format);
      state.exported = exportSummary(images, 'Ready to share');
    } else {
      await download(images, state.format);
      state.exported = exportSummary(images, 'Ready to share');
    }
    changed();
  } catch (error) {
    toast(
      kind === 'copy'
        ? `Copy failed: ${error.message}. Try Download instead.`
        : `Export failed: ${error.message}`,
    );
  }
}

$('#download-button').addEventListener('click', () => runExport('download'));
$('#download-each-button').addEventListener('click', () => runExport('each'));
$('#copy-button').addEventListener('click', () => runExport('copy'));
$('#restart-button').addEventListener('click', restart);
$('.brand').addEventListener('click', (event) => {
  if (!state.images.length) return;
  event.preventDefault();
  restart();
});

// Dialogs

const rules = createRules({
  toast,
  onApply: async (next) => {
    const wordsChanged = next.words !== state.words;
    const hindiChanged = next.hindi !== state.hindi;
    state.words = next.words;
    state.hindi = next.hindi;
    act({ type: 'rules', categories: next.categories });
    saveCurrentRules({ ...next, style: review().style });
    if (hindiChanged) {
      await ocr.setLanguages(next.hindi ? 'hindi' : 'english');
      for (const image of state.images) if (image.bitmap) pipeline.analyze(image);
    } else if (wordsChanged) {
      await Promise.all(state.images.map((image) => pipeline.redetect(image)));
    }
    toast('Rules applied to every screenshot.');
  },
});
$('#rules-button').addEventListener('click', () => rules.open());
$('#shortcuts-button').addEventListener('click', () => $('#shortcuts-dialog').showModal());
$('#privacy-button').addEventListener('click', () => $('#privacy-dialog').showModal());
for (const dialog of $$('dialog')) {
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  // A click on the backdrop (outside the dialog box) closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

// Keyboard shortcuts

document.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]')) return;
  // Either modifier works everywhere, so the shortcuts do not depend on platform detection.
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (mod && key === 'z') {
    if (isTyping(event)) return;
    event.preventDefault();
    if (event.shiftKey) redoReview();
    else undoReview();
    return;
  }
  if (mod && key === 'y') {
    event.preventDefault();
    redoReview();
    return;
  }
  if (mod && key === 's') {
    event.preventDefault();
    runExport('download');
    return;
  }
  if (mod || event.altKey || isTyping(event)) return;
  const inWorkspace = state.images.length > 0;
  if (key === '?') {
    event.preventDefault();
    $('#shortcuts-dialog').showModal();
  } else if (key === 'o') {
    event.preventDefault();
    chooseFiles();
  } else if (!inWorkspace) {
    return;
  } else if (key === '[') {
    stepImage(-1);
  } else if (key === ']') {
    stepImage(1);
  } else if (key === 'p') {
    setView(state.view === 'preview' ? 'review' : 'preview');
  } else if (key === 'b') {
    event.preventDefault();
    addBoxFromKeyboard();
  } else if (key === 'c' && canCopyImages()) {
    runExport('copy');
  } else if (/^[1-4]$/.test(key)) {
    setStyle(STYLES[Number(key) - 1]);
  } else if (key === 'escape') {
    document.activeElement?.blur();
  }
});

// Rendering

function render() {
  const inWorkspace = state.images.length > 0;
  app.dataset.state = inWorkspace ? 'workspace' : 'intake';
  $('#intake').hidden = inWorkspace;
  $('#workspace').hidden = !inWorkspace;
  if (!inWorkspace) return;
  const image = activeImage();
  const ready = image?.status === 'ready';
  $('#undo-button').disabled = !canUndo();
  $('#redo-button').disabled = !canRedo();
  $('#add-box-button').disabled = !ready;
  $('#toolbar-hint').textContent =
    state.view === 'preview'
      ? 'This is exactly what the export will contain.'
      : ready
        ? 'Click a mark to cover or uncover it. Drag on the image to cover more.'
        : image?.status === 'error'
          ? 'This screenshot will not be included in downloads.'
          : 'Marks appear here once the screenshot has been read.';
  document.body.dataset.ready = String(
    state.images.length > 0 && state.images.every((i) => i.status === 'ready' || i.status === 'error'),
  );
  strip.render();
  viewer.render();
  panel.render();
}
subscribe(render);

// Startup

function restoreRules() {
  const saved = loadCurrentRules();
  if (saved) {
    state.words = saved.words;
    state.hindi = saved.hindi;
    resetReview({ categories: saved.categories, style: saved.style });
    if (!saved.hindi) ocr.setLanguages('english');
  }
}

labelModifierKeys();
renderThemeButton();
restoreRules();
render();
document.body.dataset.booted = 'true';

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // Offline support is optional; the app works without it.
  });
}
