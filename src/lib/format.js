/**
 * Small formatting helpers for file names and counts.
 */

const EXTENSIONS = { png: 'png', jpeg: 'jpg' };

/**
 * The download name for a covered image: "receipt.png" becomes "receipt-shushot.png".
 * Characters that are unsafe in file names are replaced, and an empty name becomes
 * "screenshot".
 */
export function outputName(original, format) {
  const base =
    String(original ?? '')
      .replace(/\.[^./\\]+$/, '')
      .replace(/[\\/:*?"<>|]+|\p{Cc}+/gu, '-')
      .trim() || 'screenshot';
  return `${base}-shushot.${EXTENSIONS[format] ?? 'png'}`;
}

/** Makes names unique by adding " (2)", " (3)" and so on before the extension. */
export function uniqueNames(names) {
  const seen = new Map();
  return names.map((name) => {
    const count = seen.get(name.toLowerCase()) ?? 0;
    seen.set(name.toLowerCase(), count + 1);
    if (count === 0) return name;
    const dot = name.lastIndexOf('.');
    return dot > 0 ? `${name.slice(0, dot)} (${count + 1})${name.slice(dot)}` : `${name} (${count + 1})`;
  });
}

/** "1 item", "3 items". Pass the plural when it is not just the singular plus "s". */
export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** A short preview of matched text, with the middle elided for long values. */
export function snippet(text, max = 42) {
  const flat = String(text ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
  if (flat.length <= max) return flat;
  const head = Math.ceil((max - 1) * 0.6);
  return `${flat.slice(0, head)}…${flat.slice(flat.length - (max - 1 - head))}`;
}

/** "1.4 MB", "820 KB". */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Lower-cases a label's first letter for use mid-sentence, leaving acronyms like "GPS" alone. */
export function midSentence(label) {
  return /^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}
