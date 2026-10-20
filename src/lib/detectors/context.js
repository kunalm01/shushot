import { lineAt, lineText } from '../text/document.js';

/**
 * Keyword context around a match.
 *
 * Many formats are only distinctive next to a label: a 12-digit number is an AWS account ID
 * when "Account" sits beside it, and a date is a birth date after "DOB". Labels appear either
 * to the left on the same line or on the line above (forms and ID cards put the label over
 * the value), so both places are searched.
 */

/**
 * Returns the text a label for the match at [start, end) could be in: up to `before`
 * characters to its left on the same line, up to `after` characters to its right, and the
 * `above` lines directly over it.
 */
export function surroundings(view, start, end, { before = 40, after = 0, above = 1 } = {}) {
  const line = lineAt(view, start);
  const lineStart = view.lineStarts[line];
  const lineEnd = line + 1 < view.lineStarts.length ? view.lineStarts[line + 1] : view.text.length;
  const left = view.text.slice(Math.max(lineStart, start - before), start);
  const right = after > 0 ? view.text.slice(end, Math.min(lineEnd, end + after)) : '';
  const parts = [left, right];
  for (let i = 1; i <= above; i += 1) parts.push(lineText(view, line - i));
  return parts.join('\n');
}

/** True when `pattern` matches the surroundings of the match. */
export function hasContext(view, start, end, pattern, options) {
  return pattern.test(surroundings(view, start, end, options));
}

/** The full text of the line containing `pos`. */
export function lineOf(view, pos) {
  return lineText(view, lineAt(view, pos));
}

/**
 * Runs a global regex over `text` and yields each match. Detectors write their patterns with
 * plain spaces rather than `\s`, so a match never runs across a line break.
 */
export function* matchAll(pattern, text) {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex += 1;
      continue;
    }
    yield m;
  }
}

/** Removes spaces, hyphens and dots, as people type them inside long numbers. */
export function compact(value) {
  return value.replace(/[ .-]/g, '');
}
