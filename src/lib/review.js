import { CATEGORY_IDS, KEEP_THRESHOLD, TYPES } from './detectors/types.js';

/**
 * The decisions a person makes while reviewing findings, kept apart from the findings
 * themselves so analysis can keep adding results while undo and redo stay meaningful.
 *
 *   {
 *     categories: { phone: true, faces: false, ... },  // whole categories on or off
 *     overrides:  { [findingId]: true | false },       // single findings ticked or unticked
 *     boxes:      [{ id, imageId, x, y, w, h }],       // boxes drawn by hand
 *     style:      'solid' | 'blur' | 'pixelate' | 'label',
 *   }
 *
 * A finding is covered when its own override says so, or, without one, when its category is
 * on and its confidence reaches KEEP_THRESHOLD. Categories apply to every image in a batch.
 */

export const STYLES = ['solid', 'blur', 'pixelate', 'label'];

export function createReview({ categories = {}, style = 'solid' } = {}) {
  const all = Object.fromEntries(CATEGORY_IDS.map((id) => [id, categories[id] !== false]));
  return { categories: all, overrides: {}, boxes: [], style: STYLES.includes(style) ? style : 'solid' };
}

/** The category of a finding or box id, which always starts with its type. */
export function categoryOfId(id) {
  return TYPES[String(id).split(':')[0]]?.category ?? null;
}

/** True when the finding will be covered on export. */
export function isCovered(review, finding) {
  const override = review.overrides[finding.id];
  if (override !== undefined) return override;
  return review.categories[finding.category] !== false && finding.confidence >= KEEP_THRESHOLD;
}

/** True when a hand-drawn box will be covered on export. */
export function isBoxCovered(review, box) {
  return review.overrides[box.id] ?? review.categories.manual !== false;
}

function withoutOverrides(overrides, keep) {
  return Object.fromEntries(Object.entries(overrides).filter(([id]) => keep(id)));
}

/**
 * Applies one action and returns the new review, or the same object when nothing changed.
 *
 *   { type: 'toggle', id, covered }       tick or untick one finding or box
 *   { type: 'category', category, on }    switch a category, clearing its single overrides
 *   { type: 'all', on }                   switch every category
 *   { type: 'addBox', box }               add a hand-drawn box
 *   { type: 'moveBox', id, rect }         move or resize a box
 *   { type: 'removeBox', id }             delete a box
 *   { type: 'style', style }              change the cover style
 *   { type: 'rules', categories }         apply saved category choices
 */
export function reduceReview(review, action) {
  switch (action.type) {
    case 'toggle':
      if (review.overrides[action.id] === action.covered) return review;
      return { ...review, overrides: { ...review.overrides, [action.id]: action.covered } };
    case 'category': {
      if (!(action.category in review.categories)) return review;
      return {
        ...review,
        categories: { ...review.categories, [action.category]: action.on },
        overrides: withoutOverrides(review.overrides, (id) => categoryOfId(id) !== action.category),
      };
    }
    case 'all':
      return {
        ...review,
        categories: Object.fromEntries(Object.keys(review.categories).map((id) => [id, action.on])),
        overrides: {},
      };
    case 'rules':
      return {
        ...review,
        categories: Object.fromEntries(
          Object.keys(review.categories).map((id) => [id, action.categories?.[id] !== false]),
        ),
        overrides: {},
      };
    case 'addBox':
      return { ...review, boxes: [...review.boxes, { ...action.box }] };
    case 'moveBox': {
      const index = review.boxes.findIndex((b) => b.id === action.id);
      if (index < 0) return review;
      const current = review.boxes[index];
      const next = { ...current, ...action.rect };
      if (['x', 'y', 'w', 'h'].every((k) => next[k] === current[k])) return review;
      const boxes = review.boxes.slice();
      boxes[index] = next;
      return { ...review, boxes };
    }
    case 'removeBox': {
      if (!review.boxes.some((b) => b.id === action.id)) return review;
      return {
        ...review,
        boxes: review.boxes.filter((b) => b.id !== action.id),
        overrides: withoutOverrides(review.overrides, (id) => id !== action.id),
      };
    }
    case 'style':
      if (!STYLES.includes(action.style) || review.style === action.style) return review;
      return { ...review, style: action.style };
    default:
      return review;
  }
}

/**
 * Undo history around any state. `commit` records a new present and clears the redo stack;
 * committing the same object again records nothing, so no-op actions do not fill the
 * history.
 */
export function createHistory(present, limit = 200) {
  return { past: [], present, future: [], limit };
}

export function commit(history, next) {
  if (next === history.present) return history;
  return {
    ...history,
    past: [...history.past, history.present].slice(-history.limit),
    present: next,
    future: [],
  };
}

export function undo(history) {
  if (history.past.length === 0) return history;
  return {
    ...history,
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}

export function redo(history) {
  if (history.future.length === 0) return history;
  return {
    ...history,
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}
