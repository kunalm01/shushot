/**
 * Approximate string matching for user-supplied words, which tolerates the substitutions,
 * dropped letters and swapped pairs that OCR produces.
 */

/**
 * Optimal string alignment distance: the number of single-character insertions, deletions,
 * substitutions or swaps of adjacent characters that turn `a` into `b`. Stops early and
 * returns `limit + 1` once the distance must exceed `limit`.
 */
export function editDistance(a, b, limit = Infinity) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let prevPrev = new Array(cols).fill(0);
  let prev = Array.from({ length: cols }, (_, j) => j);
  for (let i = 1; i < rows; i += 1) {
    const current = new Array(cols).fill(0);
    current[0] = i;
    let rowMin = current[0];
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(prev[j] + 1, current[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, prevPrev[j - 2] + 1);
      }
      current[j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > limit) return limit + 1;
    prevPrev = prev;
    prev = current;
  }
  return prev[cols - 1];
}

/**
 * How many edits a word of this length may have and still count as a match. Short words
 * must match exactly, because one wrong letter in "Ravi" already gives "Ravi" or "Rani".
 */
export function allowedEdits(length) {
  if (length <= 4) return 0;
  if (length <= 8) return 1;
  return 2;
}

/**
 * Folds a word for comparison: Unicode compatibility form, lower case, accents removed, and
 * punctuation stripped from both ends ("Verma," and "verma" compare equal).
 */
export function foldWord(word) {
  return word
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}\p{M}]+|[^\p{L}\p{N}\p{M}]+$/gu, '')
    .normalize('NFC');
}

/** True when `candidate` is within the allowed edits of `target`. Both should be folded. */
export function fuzzyEquals(candidate, target) {
  const limit = allowedEdits(target.length);
  return editDistance(candidate, target, limit) <= limit;
}
