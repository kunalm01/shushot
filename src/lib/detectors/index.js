import { createView, rangeToSegments, segmentsText, segmentsToBoxes } from '../text/document.js';
import { financial } from './financial.js';
import { indianIds } from './indian-ids.js';
import { personal } from './personal.js';
import { phone } from './phone.js';
import { postal } from './postal.js';
import { secrets } from './secrets.js';
import { TYPES } from './types.js';

/**
 * Runs every text detector over an OCR document and returns the findings, with overlapping
 * matches resolved so each piece of text is reported once.
 *
 * Each detector receives { doc, plain, unwrapped, options } and returns raw matches, either
 * a view range { start, end, view? } or word segments { segments }, plus
 * { type, confidence, detail?, exact? }. `exact` keeps a key-like match from being
 * extended to the end of its word, for an ID taken from the middle of a link. This module turns them into findings:
 *
 *   { id, type, category, label, tag, detail, confidence, text, segments, boxes }
 *
 * `id` depends only on the type and the matched characters, so the same finding gets the
 * same id when detection runs again with different options. Review decisions keyed by id
 * survive a re-run.
 */

export const TEXT_DETECTORS = [phone, postal, indianIds, financial, personal, secrets];

// Keys and tokens are single unbroken words. When OCR misreads a character inside one (a
// zero read as "@", say), the pattern stops early; covering to the end of the word keeps
// the rest of the secret hidden.
const WHOLE_WORD_END = new Set(['apiKey', 'awsKey', 'awsSecret', 'jwt', 'secret', 'token']);

function extendToWordEnd(doc, segments) {
  const last = segments[segments.length - 1];
  const word = doc.words[last.word].text;
  // Stop before closing punctuation that surrounds a value, such as a quote or bracket.
  const end = word.length - (word.match(/["'`)\]}>,;]+$/)?.[0].length ?? 0);
  if (end > last.to) return [...segments.slice(0, -1), { ...last, to: end }];
  return segments;
}

/**
 * Options:
 *   customWords  the words box contents, one phrase per line or comma
 */
export function detectText(doc, options = {}) {
  const views = { plain: createView(doc), unwrapped: createView(doc, { unwrap: true }) };
  const context = { doc, ...views, options };
  const candidates = [];
  for (const detector of TEXT_DETECTORS) {
    for (const match of detector.detect(context)) {
      let segments = match.segments ?? rangeToSegments(views[match.view ?? 'plain'], match.start, match.end);
      if (segments.length === 0) continue;
      if (WHOLE_WORD_END.has(match.type) && !match.exact) segments = extendToWordEnd(doc, segments);
      candidates.push({ ...match, segments, size: segmentSize(segments) });
    }
  }
  return resolveOverlaps(candidates).map((match) => toFinding(doc, match));
}

function segmentSize(segments) {
  return segments.reduce((sum, s) => sum + (s.to - s.from), 0);
}

function overlap(a, b) {
  let shared = 0;
  for (const x of a.segments) {
    for (const y of b.segments) {
      if (x.word !== y.word) continue;
      shared += Math.max(0, Math.min(x.to, y.to) - Math.max(x.from, y.from));
    }
  }
  return shared;
}

/**
 * Keeps the most confident match where two matches cover mostly the same characters. A
 * match that shares more than half of the smaller one's characters with a better match is
 * dropped. Ties go to the longer match, so an ARN beats the account ID inside it.
 */
export function resolveOverlaps(candidates) {
  const ranked = [...candidates].sort((a, b) => b.confidence - a.confidence || b.size - a.size);
  const kept = [];
  for (const candidate of ranked) {
    const clash = kept.some((k) => overlap(k, candidate) * 2 > Math.min(k.size, candidate.size));
    if (!clash) kept.push(candidate);
  }
  return kept.sort(
    (a, b) => a.segments[0].word - b.segments[0].word || a.segments[0].from - b.segments[0].from,
  );
}

function toFinding(doc, match) {
  const meta = TYPES[match.type];
  const key = match.segments.map((s) => `${s.word}.${s.from}.${s.to}`).join('-');
  return {
    id: `${match.type}:${key}`,
    type: match.type,
    category: meta.category,
    label: meta.label,
    tag: meta.tag,
    detail: match.detail ?? null,
    confidence: Math.round(match.confidence * 100) / 100,
    text: segmentsText(doc, match.segments),
    segments: match.segments,
    boxes: segmentsToBoxes(doc, match.segments),
  };
}
