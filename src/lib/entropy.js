/**
 * Measures for telling random tokens (keys, session IDs) from ordinary long words.
 */

/** Shannon entropy of the characters in `value`, in bits per character. */
export function shannonEntropy(value) {
  if (!value) return 0;
  const counts = new Map();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

/**
 * True when every part of a token, split at underscores, hyphens and dots, is a word, an
 * abbreviation or a short number: file names such as "Notes_9_11_2026.md" and identifiers
 * such as "release-2026-10-final".
 */
export function looksLikeName(token) {
  const parts = token.split(/[_.-]+/).filter(Boolean);
  return (
    parts.length > 1 && parts.every((part) => /^(?:[A-Za-z][a-z]+|[A-Z]{2,6}|[a-z]{2,6}|\d{1,4})$/.test(part))
  );
}

/**
 * True when a token of 20 or more characters looks machine-generated: it mixes letters and
 * digits, has no long run of plain words, and its entropy is close to what random characters
 * from its alphabet would give. Hex strings are judged against hex's smaller alphabet.
 */
export function looksRandom(token) {
  if (token.length < 20) return false;
  const digits = (token.match(/\d/g) ?? []).length;
  const letters = (token.match(/[A-Za-z]/g) ?? []).length;
  if (digits < 2 || letters < 2 || looksLikeName(token)) return false;
  // Identifiers like "getUserProfileByIdV2" and file names are words joined together.
  const wordy = (token.match(/[A-Z]?[a-z]{3,}/g) ?? []).join('').length;
  if (wordy / token.length > 0.5) return false;
  const entropy = shannonEntropy(token);
  if (/^[0-9a-f]+$/i.test(token)) return entropy >= 3.3;
  return entropy >= 3.7;
}
