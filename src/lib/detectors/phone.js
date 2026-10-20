import { findPhoneNumbersInText } from 'libphonenumber-js/max';
import { lineText } from '../text/document.js';
import { hasContext } from './context.js';

/**
 * Phone numbers, found and validated with libphonenumber-js and its full metadata, so a
 * number must fit a real numbering plan for its country to count.
 *
 * Numbers written with a country code (+91, +1, 0044) are read as that country. Numbers
 * without one are tried as Indian first, then US and UK. That covers 10-digit Indian mobiles
 * and landlines with an STD code such as 011-2345 6789.
 */

const DEFAULT_REGIONS = ['IN', 'US', 'GB'];

const PHONE_WORDS =
  /\b(phone|ph|tel|telephone|mobile|mob|cell|call|contact|whatsapp|fax|landline)\b|फ़ोन|फोन|मोबाइल|संपर्क/i;

const TYPE_NAMES = {
  MOBILE: 'mobile',
  FIXED_LINE: 'landline',
  FIXED_LINE_OR_MOBILE: 'mobile or landline',
  TOLL_FREE: 'toll free',
  VOIP: 'VoIP',
};

const regionNames =
  typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

function describe(number, international) {
  const kind = TYPE_NAMES[number.getType()];
  if (!international) return kind ? `National format, ${kind}` : 'National format';
  const country = regionNames?.of(number.country) ?? number.country;
  return kind ? `${country}, ${kind}` : country;
}

export const phone = {
  id: 'phone',
  detect({ plain }) {
    const found = [];
    const taken = [];
    for (let line = 0; line < plain.lineStarts.length; line += 1) {
      const offset = plain.lineStarts[line];
      // The digit-folded view repairs OCR slips like "98765 432l0"; it has the same offsets.
      const text = plain.digits.slice(offset, offset + lineText(plain, line).length);
      if (!/\d{3}/.test(text.replace(/[ ()-]/g, ''))) continue;
      for (const region of DEFAULT_REGIONS) {
        for (const hit of findPhoneNumbersInText(text, { defaultCountry: region })) {
          const start = offset + hit.startsAt;
          const end = offset + hit.endsAt;
          if (taken.some(([s, e]) => start < e && end > s)) continue;
          if (!hit.number.isValid()) continue;
          taken.push([start, end]);
          const raw = text.slice(hit.startsAt, hit.endsAt);
          const international = /^(\+|00)/.test(raw);
          const labelled = hasContext(plain, start, end, PHONE_WORDS, { before: 32, after: 16 });
          found.push({
            start,
            end,
            type: 'phone',
            detail: describe(hit.number, international),
            confidence: labelled || international ? 0.95 : 0.85,
          });
        }
      }
    }
    return found;
  },
};
