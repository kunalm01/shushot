import { foldWord, fuzzyEquals } from '../fuzzy.js';
import { wordSegments } from '../text/document.js';
import { hasContext, matchAll } from './context.js';

/**
 * Contact and identity details: email addresses, dates of birth and the names or words a
 * person asks shushot to hide.
 *
 * A date is only treated as a birth date when a label such as "DOB" or "जन्म तिथि" sits
 * before it or on the line above, since screenshots are full of ordinary dates.
 */

const EMAIL = /\b[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}\b/g;

const DOB_WORDS =
  /\b(dob|d\.o\.b\.?|d o b|date of birth|birth ?date|born(?: on)?|birthday|yob|year of birth)\b|जन्म तिथि|जन्मतिथि|जन्म तारीख|जन्म वर्ष|जन्म/i;
const YEAR_WORDS = /\b(yob|year of birth)\b|जन्म वर्ष/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';

const DATE_PATTERNS = [
  // 14/08/1991, 14-08-91, 14.08.1991 (day first, or month first when the day is over 12)
  { re: /\b(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/g, parts: (m) => dayFirst(m[1], m[3], m[4]) },
  // 1991-08-14
  { re: /\b(\d{4})([/.-])(\d{1,2})\2(\d{1,2})\b/g, parts: (m) => [m[4], m[3], m[1]] },
  // 14 Aug 1991, 14th August, 1991
  {
    re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? ${MONTH},? (\\d{4})\\b`, 'gi'),
    parts: (m) => [m[1], monthNumber(m[2]), m[3]],
  },
  // August 14, 1991
  {
    re: new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})\\b`, 'gi'),
    parts: (m) => [m[2], monthNumber(m[1]), m[3]],
  },
];

function monthNumber(name) {
  return String(MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1);
}

function dayFirst(a, b, year) {
  return Number(a) <= 12 && Number(b) > 12 ? [b, a, year] : [a, b, year];
}

/** True when day, month and year form a real calendar date between 1900 and 2099. */
export function isCalendarDate(day, month, year) {
  let y = Number(year);
  if (String(year).length === 2) y += y > 30 ? 1900 : 2000;
  const d = Number(day);
  const m = Number(month);
  if (y < 1900 || y > 2099 || m < 1 || m > 12 || d < 1) return false;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= daysInMonth;
}

function detectEmails(plain) {
  const found = [];
  for (const m of matchAll(EMAIL, plain.text)) {
    // Inside a URL ("https://user:pass@host.example"), the URL detector reports the secret.
    const tokenStart = plain.text.lastIndexOf(' ', m.index) + 1;
    if (plain.text.slice(tokenStart, m.index).includes('://')) continue;
    found.push({ start: m.index, end: m.index + m[0].length, type: 'email', confidence: 0.96 });
  }
  return found;
}

function detectBirthDates(plain) {
  const found = [];
  for (const { re, parts } of DATE_PATTERNS) {
    for (const m of matchAll(re, plain.digits)) {
      const start = m.index;
      const end = start + m[0].length;
      if (!isCalendarDate(...parts(m))) continue;
      if (!hasContext(plain, start, end, DOB_WORDS, { before: 40, above: 1 })) continue;
      found.push({ start, end, type: 'dob', detail: 'After a birth date label', confidence: 0.93 });
    }
  }
  for (const m of matchAll(/\b(19|20)\d{2}\b/g, plain.digits)) {
    const start = m.index;
    const end = start + 4;
    if (!hasContext(plain, start, end, YEAR_WORDS, { before: 24, above: 1 })) continue;
    found.push({ start, end, type: 'dob', detail: 'Year of birth', confidence: 0.9 });
  }
  return found;
}

/**
 * Splits the text people type into the words box into phrases: one per line or comma, with
 * blank entries and duplicates removed.
 */
export function parseCustomWords(input) {
  const seen = new Set();
  const phrases = [];
  for (const raw of String(input ?? '').split(/[\n,;]+/)) {
    const phrase = raw.trim().replace(/\s+/g, ' ');
    const key = phrase.toLowerCase();
    if (!phrase || seen.has(key)) continue;
    seen.add(key);
    phrases.push(phrase);
  }
  return phrases;
}

function detectCustomWords(doc, phrases) {
  const found = [];
  const folded = doc.words.map((w) => foldWord(w.text));
  for (const phrase of phrases) {
    const tokens = phrase.split(' ').map(foldWord).filter(Boolean);
    if (tokens.length === 0) continue;
    const joined = tokens.join('');
    for (const line of doc.lines) {
      const ids = line.words;
      for (let i = 0; i < ids.length; i += 1) {
        // The phrase word by word: "Asha Verma" against "Asha" "Varma".
        if (i + tokens.length <= ids.length) {
          const window = ids.slice(i, i + tokens.length);
          const exact = window.every((w, k) => folded[w] === tokens[k]);
          if (exact || window.every((w, k) => fuzzyEquals(folded[w], tokens[k]))) {
            found.push({
              segments: wordSegments(doc, window),
              type: 'word',
              detail: phrase,
              confidence: exact ? 0.99 : 0.86,
            });
            continue;
          }
        }
        // OCR sometimes drops the space between words: "AshaVerma".
        if (tokens.length > 1 && fuzzyEquals(folded[ids[i]], joined)) {
          found.push({
            segments: wordSegments(doc, [ids[i]]),
            type: 'word',
            detail: phrase,
            confidence: 0.86,
          });
          continue;
        }
        // A single word inside a longer one: "@ashaverma" or "asha_v".
        if (tokens.length === 1 && tokens[0].length >= 4 && folded[ids[i]] !== tokens[0]) {
          const text = doc.words[ids[i]].text;
          const at = text.toLowerCase().indexOf(tokens[0]);
          if (at >= 0 && text.length === text.toLowerCase().length) {
            found.push({
              segments: [{ word: ids[i], from: at, to: at + tokens[0].length }],
              type: 'word',
              detail: phrase,
              confidence: 0.82,
            });
          }
        }
      }
    }
  }
  return found;
}

export const personal = {
  id: 'personal',
  detect({ doc, plain, options }) {
    return [
      ...detectEmails(plain),
      ...detectBirthDates(plain),
      ...detectCustomWords(doc, parseCustomWords(options?.customWords)),
    ];
  },
};
