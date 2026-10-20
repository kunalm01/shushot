import { hasContext, matchAll } from './context.js';

/**
 * Postal codes: Indian PIN codes, US ZIP and ZIP+4 codes, and UK postcodes.
 *
 * Bare five and six digit numbers are everywhere (OTPs, order numbers, prices), so PIN and
 * ZIP codes are judged by what surrounds them. A PIN next to address words is reported with
 * high confidence, a lone one only as a possible match that starts unticked, and one next to
 * words like "OTP" or "order" is dropped.
 */

const INDIAN_STATES =
  'andhra|arunachal|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal|jharkhand|karnataka|kerala|madhya|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|orissa|punjab|rajasthan|sikkim|tamil|telangana|tripura|uttar|uttarakhand|bengal|delhi|chandigarh|puducherry|ladakh|kashmir|lakshadweep';

const INDIAN_CITIES =
  'mumbai|bombay|pune|bengaluru|bangalore|chennai|madras|kolkata|calcutta|hyderabad|ahmedabad|surat|jaipur|lucknow|kanpur|nagpur|indore|bhopal|patna|vadodara|noida|gurugram|gurgaon|thane|kochi|coimbatore|mysuru|mysore|visakhapatnam|bhubaneswar|guwahati|dehradun|ludhiana|amritsar|nashik|ranchi|raipur';

const ADDRESS_WORDS = new RegExp(
  `\\b(address|addr|pin|pincode|pin code|postal|post|p\\.?o|road|rd|street|st|nagar|colony|sector|lane|marg|chowk|layout|block|apartment|apartments|apt|flat|floor|house|near|opp|opposite|district|dist|taluk|tehsil|village|city|state|india|${INDIAN_STATES}|${INDIAN_CITIES})\\b|पता|पिन|नगर|जिला|मार्ग|गाँव|राज्य`,
  'i',
);

const NOT_ADDRESS_WORDS =
  /\b(otp|one[- ]time|verification|passcode|code is|order|invoice|txn|transaction|ref|reference|amount|total|price|rs\.?|inr|qty|ticket|booking|pnr|id)\b|₹/i;

const US_STATES =
  'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|PR';

// A number that is not part of a longer digit run, including runs split by single spaces or
// hyphens such as "4111 1111 1111 1111".
const PIN = /(?<![\d][ -]?)(?<!\d)([1-9]\d{2}) ?(\d{3})(?![ -]?\d)/g;
const ZIP4 = /(?<![\d][ -]?)(?<!\d)\d{5}-\d{4}(?![ -]?\d)/g;
const ZIP5 = new RegExp(`\\b(?:${US_STATES})\\.?,? (\\d{5})(?![ -]?\\d)`, 'g');
const ZIP_LABEL = /\b(?:zip|zip code|zipcode)[:# ]{1,3}(\d{5})(?![ -]?\d)/gi;
// The official UK postcode shape. The inward code ("1AA") never uses C, I, K, M, O or V.
const UK_POSTCODE =
  /\b(?:GIR ?0AA|(?:[A-PR-UWYZ][0-9][0-9]?|[A-PR-UWYZ][A-HK-Y][0-9][0-9]?|[A-PR-UWYZ][0-9][A-HJKPSTUW]|[A-PR-UWYZ][A-HK-Y][0-9][ABEHMNPRVWXY]) ?[0-9][ABD-HJLNP-UW-Z]{2})\b/g;

export const postal = {
  id: 'postal',
  detect({ plain }) {
    const found = [];
    const { digits, text } = plain;

    for (const m of matchAll(PIN, digits)) {
      const start = m.index;
      const end = start + m[0].length;
      if (hasContext(plain, start, end, NOT_ADDRESS_WORDS, { before: 24, after: 0, above: 0 })) continue;
      const nearAddress = hasContext(plain, start, end, ADDRESS_WORDS, { before: 80, after: 24, above: 2 });
      found.push({
        start,
        end,
        type: 'pin',
        confidence: nearAddress ? 0.9 : 0.35,
        detail: nearAddress ? 'Next to an address' : 'Six digits with no address nearby',
      });
    }

    for (const m of matchAll(ZIP4, digits)) {
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'zip',
        detail: 'ZIP+4',
        confidence: 0.85,
      });
    }
    for (const [pattern, detail] of [
      [ZIP5, 'After a US state'],
      [ZIP_LABEL, 'After a ZIP label'],
    ]) {
      for (const m of matchAll(pattern, digits)) {
        const start = m.index + m[0].lastIndexOf(m[1]);
        found.push({ start, end: start + 5, type: 'zip', detail, confidence: 0.85 });
      }
    }

    for (const m of matchAll(UK_POSTCODE, text)) {
      const spaced = m[0].includes(' ');
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'postcode',
        confidence: spaced ? 0.85 : 0.6,
      });
    }
    return found;
  },
};
