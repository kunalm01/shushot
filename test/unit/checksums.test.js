import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  crc32,
  gstinCheckChar,
  gstinValid,
  luhnCheckDigit,
  luhnValid,
  verhoeffCheckDigit,
  verhoeffValid,
} from '../../src/lib/checksums.js';
import { fakeAadhaar, fakeGstin, TEST_CARDS } from '../helpers/fake.js';

test('Luhn accepts published test cards and rejects a changed digit', () => {
  for (const number of Object.values(TEST_CARDS)) assert.ok(luhnValid(number), number);
  assert.equal(luhnValid('4111111111111112'), false);
  assert.equal(luhnValid('41111111111111a1'), false);
  assert.equal(luhnCheckDigit('411111111111111'), '1');
});

test('Verhoeff validates generated check digits and catches swaps and typos', () => {
  // The worked example from the Verhoeff literature: 236 has check digit 3.
  assert.equal(verhoeffCheckDigit('236'), '3');
  assert.ok(verhoeffValid('2363'));
  const aadhaar = fakeAadhaar();
  assert.ok(verhoeffValid(aadhaar));
  const swapped = aadhaar.slice(0, 3) + aadhaar[4] + aadhaar[3] + aadhaar.slice(5);
  assert.equal(verhoeffValid(swapped), false);
  const typo = aadhaar.slice(0, 6) + ((Number(aadhaar[6]) + 1) % 10) + aadhaar.slice(7);
  assert.equal(verhoeffValid(typo), false);
});

test('GSTIN check character is computed mod 36', () => {
  const gstin = fakeGstin();
  assert.equal(gstin.length, 15);
  assert.ok(gstinValid(gstin));
  assert.equal(gstinCheckChar(gstin.slice(0, 14)), gstin[14]);
  const wrong = gstin.slice(0, 14) + (gstin[14] === 'A' ? 'B' : 'A');
  assert.equal(gstinValid(wrong), false);
  assert.equal(gstinValid('27abcpk1234f1z5'), false);
});

test('CRC-32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});
