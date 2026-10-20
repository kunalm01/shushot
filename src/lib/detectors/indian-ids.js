import { gstinValid, verhoeffValid } from '../checksums.js';
import { compact, hasContext, matchAll } from './context.js';

/**
 * Indian identity numbers: Aadhaar (and the 16-digit Aadhaar virtual ID), PAN, GSTIN,
 * passport, vehicle registration and voter ID (EPIC).
 *
 * Aadhaar and GSTIN carry check digits, so a number with the wrong one is rejected outright.
 * PAN, plates and voter IDs have a fixed shape that is checked letter by letter. A passport
 * number is only a letter and seven digits, so it needs a "passport" label nearby to be
 * covered by default.
 */

// PAN's fourth letter says who holds it: Person, Company, Hindu undivided family, Firm,
// Association, Body of individuals, Government, Local authority, artificial Juridical person
// or Trust.
const PAN_HOLDER = 'ABCFGHLJPT';

// GST state codes 01 to 38, plus 97 (other territory) and 99 (centre jurisdiction).
function validGstState(code) {
  const n = Number(code);
  return (n >= 1 && n <= 38) || n === 97 || n === 99;
}

const AADHAAR = /(?<![\d][ -]?)(?<!\d)[2-9]\d{3}([ -]?)\d{4}\1\d{4}(?![ -]?\d)/g;
const AADHAAR_VID = /(?<![\d][ -]?)(?<!\d)\d{4}([ -]?)\d{4}\1\d{4}\1\d{4}(?![ -]?\d)/g;
const AADHAAR_WORDS = /\b(aadhaar|aadhar|adhaar|uid|uidai|enrol(?:l?ment)?)\b|आधार/i;
const VID_WORDS = /\b(vid|virtual id)\b/i;

// Digits in a PAN are sometimes read as letters, so the digit block accepts O, I, S and B
// and is checked after folding.
const PAN = new RegExp(`\\b[A-Z]{3}[${PAN_HOLDER}][A-Z][0-9OISB]{4}[A-Z]\\b`, 'g');
const PAN_DIGIT_FOLD = { O: '0', I: '1', S: '5', B: '8' };
const foldPanDigits = (block) => block.replace(/[OISB]/g, (ch) => PAN_DIGIT_FOLD[ch]);
const PAN_WORDS = /\b(pan|permanent account|income tax)\b|आयकर|स्थायी लेखा/i;

const GSTIN = new RegExp(`\\b\\d{2}[A-Z]{3}[${PAN_HOLDER}][A-Z]\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\\b`, 'g');

const PASSPORT = /\b[A-PR-WY][1-9]\d ?\d{4}[1-9]\b/g;
const PASSPORT_WORDS = /\b(passport|passport no|file no)\b|पासपोर्ट/i;

const STATE_CODES =
  'AN|AP|AR|AS|BR|CH|CG|DD|DL|DN|GA|GJ|HR|HP|JK|JH|KA|KL|LA|LD|MP|MH|MN|ML|MZ|NL|OD|OR|PB|PY|RJ|SK|TN|TS|TG|TR|UP|UK|UA|WB';
// State, district number, series letters and a four-digit number: "MH 12 AB 1234". Delhi
// plates put a class letter after the district: "DL 3C AB 1234".
const PLATE = new RegExp(`\\b(${STATE_CODES})([ .-]?)(\\d{1,2}[A-Z]?)\\2([A-Z]{0,3})\\2(\\d{4})\\b`, 'g');
// Bharat series plates: year, "BH", number and letters, as in "22 BH 1234 AB".
const BH_PLATE = /\b(\d{2})([ .-]?)BH\2(\d{4})\2([A-HJ-NP-Z]{1,2})\b/g;
const PLATE_WORDS = /\b(vehicle|veh|reg|regn|registration|rc|car|bike|scooter|plate|challan|fastag)\b|वाहन/i;

const VOTER_ID = /\b[A-Z]{3}\d{7}\b/g;
const VOTER_WORDS = /\b(epic|voter|electoral|election)\b|निर्वाचन|मतदाता/i;

export const indianIds = {
  id: 'indian-ids',
  detect({ plain }) {
    const found = [];
    const { digits, text } = plain;

    for (const m of matchAll(AADHAAR, digits)) {
      if (!verhoeffValid(compact(m[0]))) continue;
      const start = m.index;
      const end = start + m[0].length;
      const labelled = hasContext(plain, start, end, AADHAAR_WORDS, { before: 48, above: 2 });
      found.push({
        start,
        end,
        type: 'aadhaar',
        confidence: labelled ? 0.98 : 0.88,
        detail: 'Checksum valid',
      });
    }

    for (const m of matchAll(AADHAAR_VID, digits)) {
      const start = m.index;
      const end = start + m[0].length;
      if (!verhoeffValid(compact(m[0]))) continue;
      if (!hasContext(plain, start, end, VID_WORDS, { before: 48, above: 1 })) continue;
      found.push({ start, end, type: 'aadhaarVid', confidence: 0.97, detail: 'Checksum valid' });
    }

    for (const m of matchAll(PAN, text)) {
      const value = m[0].slice(0, 5) + foldPanDigits(m[0].slice(5, 9)) + m[0][9];
      const realDigits = (m[0].slice(5, 9).match(/\d/g) ?? []).length;
      if (realDigits < 2 || !/^[A-Z]{5}\d{4}[A-Z]$/.test(value)) continue;
      const start = m.index;
      const end = start + m[0].length;
      const labelled = hasContext(plain, start, end, PAN_WORDS, { before: 40, above: 2 });
      found.push({ start, end, type: 'pan', confidence: labelled ? 0.97 : 0.88 });
    }

    for (const m of matchAll(GSTIN, text)) {
      if (!validGstState(m[0].slice(0, 2)) || !gstinValid(m[0])) continue;
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'gstin',
        confidence: 0.97,
        detail: 'Checksum valid',
      });
    }

    for (const m of matchAll(PASSPORT, text)) {
      const start = m.index;
      const end = start + m[0].length;
      const labelled = hasContext(plain, start, end, PASSPORT_WORDS, { before: 48, above: 2 });
      found.push({
        start,
        end,
        type: 'passport',
        confidence: labelled ? 0.93 : 0.4,
        detail: labelled ? 'Next to a passport label' : 'Passport-shaped, no label nearby',
      });
    }

    for (const m of matchAll(PLATE, text)) {
      const start = m.index;
      const end = start + m[0].length;
      const separated = m[2] !== '';
      const labelled = hasContext(plain, start, end, PLATE_WORDS, { before: 40, above: 1 });
      found.push({ start, end, type: 'plate', confidence: labelled ? 0.95 : separated ? 0.85 : 0.75 });
    }
    for (const m of matchAll(BH_PLATE, text)) {
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'plate',
        detail: 'Bharat series',
        confidence: 0.9,
      });
    }

    for (const m of matchAll(VOTER_ID, text)) {
      const start = m.index;
      const end = start + m[0].length;
      const labelled = hasContext(plain, start, end, VOTER_WORDS, { before: 48, above: 2 });
      found.push({
        start,
        end,
        type: 'voterId',
        confidence: labelled ? 0.95 : 0.45,
        detail: labelled ? 'Next to an EPIC or voter label' : 'Voter ID shape, no label nearby',
      });
    }
    return found;
  },
};
