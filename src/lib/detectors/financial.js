import { luhnValid } from '../checksums.js';
import { compact, hasContext, matchAll } from './context.js';

/**
 * Financial details: payment card numbers, card security codes, IFSC branch codes, bank
 * account numbers and UPI IDs.
 *
 * A card number must pass the Luhn check and start with a known network prefix of the right
 * length. Account numbers are plain digit runs, so they are only reported next to an
 * "A/c" or "Account" label.
 */

// Network prefixes and the lengths each network issues. Ranges are inclusive and compared
// against the first digits of the number. The first network that matches wins, so the
// narrower Discover prefix 6011 is checked before RuPay's 60.
const NETWORKS = [
  { name: 'American Express', lengths: [15], ranges: [[34], [37]] },
  { name: 'Visa', lengths: [13, 16, 19], ranges: [[4]] },
  {
    name: 'Mastercard',
    lengths: [16],
    ranges: [
      [51, 55],
      [2221, 2720],
    ],
  },
  { name: 'Discover', lengths: [16, 17, 18, 19], ranges: [[6011], [644, 649], [65]] },
  { name: 'RuPay', lengths: [16], ranges: [[508], [6521, 6522], [60], [81], [82], [353], [356]] },
  { name: 'JCB', lengths: [16, 17, 18, 19], ranges: [[3528, 3589]] },
  { name: 'Diners Club', lengths: [14, 15, 16, 17, 18, 19], ranges: [[300, 305], [36], [38], [39]] },
  { name: 'UnionPay', lengths: [16, 17, 18, 19], ranges: [[62]] },
  { name: 'Maestro', lengths: [12, 13, 14, 15, 16, 17, 18, 19], ranges: [[50], [56, 58], [63], [67]] },
];

/** The card network for a digit string, or null when no network issues that prefix and length. */
export function cardNetwork(number) {
  for (const network of NETWORKS) {
    if (!network.lengths.includes(number.length)) continue;
    for (const [low, high = low] of network.ranges) {
      const prefix = Number(number.slice(0, String(low).length));
      if (prefix >= low && prefix <= high) return network.name;
    }
  }
  return null;
}

// 12 to 19 digits, optionally grouped by single spaces or hyphens.
const CARD = /(?<![\d][ -]?)(?<!\d)\d(?:[ -]?\d){11,18}(?![ -]?\d)/g;
const CVV = /\b(?:cvv2?|cvc2?|cid|security code)\b[ :#-]{0,3}(\d{3,4})(?!\d)/gi;

const IFSC = /\b[A-Z]{4}[0O][A-Z0-9]{6}\b/g;
const IFSC_WORDS = /\b(ifsc|ifs code|branch code|rtgs|neft|imps)\b/i;

const ACCOUNT = /(?<![\d][ -]?)(?<!\d)\d(?:[ -]?\d){8,17}(?![ -]?\d)/g;
const ACCOUNT_WORDS =
  /\b(a\/c|a\/c\.|ac no|acc|acct|account|account no|account number|beneficiary|savings|current a\/c)\b|a\/c|खाता/i;

// Well-known UPI handles. A handle without a dot is otherwise ambiguous with an @mention.
const UPI_HANDLES = new Set(
  (
    'ybl ibl axl okaxis okhdfcbank okicici oksbi paytm ptyes ptaxis pthdfc ptsbi upi apl yapl axisbank ' +
    'hdfcbank icici sbi kotak kmbl idfcbank idfcfirst freecharge jupiteraxis fbl federal waaxis wahdfcbank wasbi ' +
    'waicici slc abfspay ikwik airtel pnb barodampay boi cnrb aubank indus kbl rbl yesbank timecosmos mahb ' +
    'uboi cmsidfc superyes naviaxis sliceaxis axisb dbs hsbc citi scb equitas jsb tjsb kvb psb unionbank'
  ).split(' '),
);
const UPI = /\b[a-zA-Z0-9][a-zA-Z0-9._-]{1,254}@([a-zA-Z][a-zA-Z0-9]{1,63})\b(?![.@-]?[a-zA-Z0-9])/g;
const UPI_WORDS = /\b(upi|vpa|pay|paid|payment|gpay|phonepe|bhim)\b/i;

export const financial = {
  id: 'financial',
  detect({ plain }) {
    const found = [];
    const { digits, text } = plain;

    for (const m of matchAll(CARD, digits)) {
      const number = compact(m[0]);
      if (number.length < 12 || !luhnValid(number)) continue;
      const network = cardNetwork(number);
      if (!network) continue;
      // Maestro's prefixes are broad enough that one in ten account numbers fits them, so a
      // labelled account number outranks a Maestro match.
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'card',
        detail: `${network}, Luhn valid`,
        confidence: network === 'Maestro' ? 0.8 : 0.96,
      });
    }

    for (const m of matchAll(CVV, digits)) {
      const start = m.index + m[0].lastIndexOf(m[1]);
      found.push({ start, end: start + m[1].length, type: 'cvv', confidence: 0.9 });
    }

    for (const m of matchAll(IFSC, text)) {
      const labelled = hasContext(plain, m.index, m.index + m[0].length, IFSC_WORDS, {
        before: 32,
        above: 1,
      });
      // The fifth character is always zero; letters elsewhere make this a bank code, not a word.
      if (!/\d/.test(m[0].slice(5)) && !labelled) continue;
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'ifsc',
        confidence: labelled ? 0.97 : 0.85,
      });
    }

    for (const m of matchAll(ACCOUNT, digits)) {
      const start = m.index;
      const end = start + m[0].length;
      if (!hasContext(plain, start, end, ACCOUNT_WORDS, { before: 40, above: 1 })) continue;
      found.push({ start, end, type: 'account', detail: 'Next to an account label', confidence: 0.86 });
    }

    for (const m of matchAll(UPI, text)) {
      const handle = m[1].toLowerCase();
      const start = m.index;
      const end = start + m[0].length;
      const known = UPI_HANDLES.has(handle);
      const labelled = hasContext(plain, start, end, UPI_WORDS, { before: 40, after: 12, above: 1 });
      found.push({
        start,
        end,
        type: 'upi',
        detail: known ? `@${handle} is a UPI handle` : 'Unrecognised handle',
        confidence: known ? 0.95 : labelled ? 0.85 : 0.45,
      });
    }
    return found;
  },
};
