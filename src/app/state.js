import {
  createHistory,
  commit,
  createReview,
  isBoxCovered,
  isCovered,
  redo,
  reduceReview,
  undo,
} from '../lib/review.js';

/**
 * Application state and change notification.
 *
 * `state` holds the screenshots and view settings. Review decisions (what to cover, drawn
 * boxes, the cover style) live in an undo history, changed only through `act`, `undoReview`
 * and `redoReview`. Subscribers are called once per animation frame after any change.
 *
 * An image is:
 *   { id, name, file, bitmap, width, height, thumb, status, stage, progress, note,
 *     doc, text, visual, warnings, metadata, error }
 * where status is 'queued', 'reading', 'checking', 'ready' or 'error', and `text` and
 * `visual` are findings from the detection worker.
 */

export const state = {
  images: [],
  activeId: null,
  view: 'review',
  format: 'png',
  words: '',
  hindi: true,
  exported: null,
};

let history = createHistory(createReview());
const listeners = new Set();
let scheduled = false;

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Schedules subscribers to run on the next frame. Call after changing `state`. */
export function changed() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    for (const listener of listeners) listener();
  });
}

export function review() {
  return history.present;
}

/** Applies a review action (see reduceReview) as one undoable step. */
export function act(action) {
  const next = commit(history, reduceReview(history.present, action));
  if (next === history) return;
  history = next;
  state.exported = null;
  changed();
}

export function undoReview() {
  const next = undo(history);
  if (next === history) return false;
  history = next;
  state.exported = null;
  changed();
  return true;
}

export function redoReview() {
  const next = redo(history);
  if (next === history) return false;
  history = next;
  state.exported = null;
  changed();
  return true;
}

export const canUndo = () => history.past.length > 0;
export const canRedo = () => history.future.length > 0;

/** Starts a fresh history, for "start over" and for rules loaded at startup. */
export function resetReview(options) {
  history = createHistory(createReview(options));
  changed();
}

export function activeImage() {
  return state.images.find((image) => image.id === state.activeId) ?? null;
}

export function findingsOf(image) {
  return [...(image?.text ?? []), ...(image?.visual ?? [])];
}

export function boxesOf(image) {
  return review().boxes.filter((box) => box.imageId === image?.id);
}

/** Every rectangle that will be covered in an image, with the tag the label style draws. */
export function coverRegions(image) {
  const current = review();
  const regions = [];
  for (const finding of findingsOf(image)) {
    if (!isCovered(current, finding)) continue;
    for (const rect of finding.boxes) regions.push({ rect, tag: finding.tag });
  }
  for (const box of boxesOf(image)) {
    if (isBoxCovered(current, box)) regions.push({ rect: box, tag: 'HIDDEN' });
  }
  return regions;
}

export function isReady(image) {
  return image.status === 'ready';
}
