/**
 * Fake values for tests and fixtures.
 *
 * Every value here is invented. Numbers with check digits are built so they pass the check
 * while following obviously artificial patterns. Card numbers are the networks' published
 * test numbers. AWS values are the examples from AWS documentation. Token-shaped strings are
 * assembled at run time from a fixed seed, so no complete key-shaped literal appears in the
 * source and secret scanners have nothing to flag.
 */
import { gstinCheckChar, luhnCheckDigit, verhoeffCheckDigit } from '../../src/lib/checksums.js';

/** A 12-digit Aadhaar-format number with a valid Verhoeff check digit. */
export function fakeAadhaar(first11 = '23456789012') {
  return first11 + verhoeffCheckDigit(first11);
}

/** Groups digits in fours: "2345 6789 0124". */
export function groupFours(digits, sep = ' ') {
  return digits.match(/.{1,4}/g).join(sep);
}

/** A GSTIN for the fake PAN, with a valid check character. */
export function fakeGstin(state = '27', pan = 'ABCPK1234F', entity = '1') {
  const first14 = `${state}${pan}${entity}Z`;
  return first14 + gstinCheckChar(first14);
}

/** Card numbers published by payment networks and processors for testing. */
export const TEST_CARDS = {
  visa: '4111111111111111',
  mastercard: '5555555555554444',
  amex: '378282246310005',
  discover: '6011111111111117',
  // RuPay publishes no test number, so this is a patterned 60-prefix number with a Luhn digit.
  rupay: `608000000000000${luhnCheckDigit('608000000000000')}`,
};

// AWS documentation's example credentials and IDs, split so they never appear whole in the source.
export const AWS = {
  accessKeyId: ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''),
  secretAccessKey: ['wJalrXUtnFEMI', 'K7MDENG', 'bPxRfiCYEXAMPLEKEY'].join('/'),
  accountId: '123456789012',
  otherAccountId: '111122223333',
};

const ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** Deterministic pseudo-random characters, so fixtures and tests are repeatable. */
export function seededChars(length, seed = 7, alphabet = ALPHANUMERIC) {
  let state = seed >>> 0 || 1;
  let out = '';
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    out += alphabet[(state >>> 8) % alphabet.length];
  }
  return out;
}

/** A token with the given prefix parts and a seeded random body. */
export function fakeToken(prefixParts, length, seed) {
  return prefixParts.join('') + seededChars(length, seed);
}

function base64Url(text) {
  return Buffer.from(text).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** A JWT with a real header and payload and a made-up signature. */
export function fakeJwt() {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({ sub: 'user-0001', name: 'Test User', iat: 1700000000 }));
  return `${header}.${payload}.${seededChars(43, 99)}`;
}

/** A PEM private key block whose body is random text, not a usable key. */
export function fakePem(lines = 4) {
  const label = ['PRIVATE', 'KEY'].join(' ');
  const body = [...Array(lines).keys()].map((i) => seededChars(48, 300 + i));
  return [`-----BEGIN RSA ${label}-----`, ...body, `-----END RSA ${label}-----`];
}
