import { detectText } from '../../src/lib/detectors/index.js';
import { makeDoc } from './doc.js';

/** Runs every text detector over laid-out text and returns the findings. */
export function findIn(text, options) {
  return detectText(makeDoc(text), options);
}

/** The findings of one type, as their matched text. */
export function textsOf(text, type, options) {
  return findIn(text, options)
    .filter((f) => f.type === type)
    .map((f) => f.text);
}

/** The first finding of a type, or undefined. */
export function firstOf(text, type, options) {
  return findIn(text, options).find((f) => f.type === type);
}
