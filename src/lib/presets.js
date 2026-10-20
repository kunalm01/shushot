import { CATEGORY_IDS } from './detectors/types.js';
import { STYLES } from './review.js';

/**
 * Saved rule sets. A preset is a name with the words to hide, which categories start
 * switched on, the cover style and whether Hindi text is read.
 *
 * Presets come back from storage that anyone (or an older version) may have written, so
 * `parsePresets` accepts any input and returns only well-formed presets.
 */

export const MAX_PRESETS = 20;
const MAX_WORDS_LENGTH = 4000;

export function sanitizePreset(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  if (!name) return null;
  const categories = {};
  for (const id of CATEGORY_IDS) categories[id] = raw.categories?.[id] !== false;
  return {
    name,
    words: typeof raw.words === 'string' ? raw.words.slice(0, MAX_WORDS_LENGTH) : '',
    categories,
    style: STYLES.includes(raw.style) ? raw.style : 'solid',
    hindi: raw.hindi !== false,
  };
}

/** Parses stored JSON into a list of presets, dropping anything malformed. */
export function parsePresets(json) {
  let data;
  try {
    data = JSON.parse(json ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  const presets = [];
  for (const item of data) {
    const preset = sanitizePreset(item);
    if (!preset || seen.has(preset.name.toLowerCase())) continue;
    seen.add(preset.name.toLowerCase());
    presets.push(preset);
  }
  return presets.slice(0, MAX_PRESETS);
}

/** Adds a preset, replacing one with the same name, newest first. */
export function upsertPreset(presets, preset) {
  const clean = sanitizePreset(preset);
  if (!clean) return presets;
  const rest = presets.filter((p) => p.name.toLowerCase() !== clean.name.toLowerCase());
  return [clean, ...rest].slice(0, MAX_PRESETS);
}

export function removePreset(presets, name) {
  return presets.filter((p) => p.name.toLowerCase() !== String(name).toLowerCase());
}
