import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verhoeffCheckDigit } from '../../src/lib/checksums.js';
import { firstOf, textsOf } from '../helpers/detect.js';
import { fakeAadhaar, fakeGstin, groupFours } from '../helpers/fake.js';

const AADHAAR = fakeAadhaar();

test('Aadhaar numbers with a valid Verhoeff digit, spaced or not', () => {
  assert.deepEqual(textsOf(`Aadhaar ${groupFours(AADHAAR)}`, 'aadhaar'), [groupFours(AADHAAR)]);
  assert.deepEqual(textsOf(`UID ${AADHAAR}`, 'aadhaar'), [AADHAAR]);
  assert.deepEqual(textsOf(`आधार ${groupFours(AADHAAR, '-')}`, 'aadhaar'), [groupFours(AADHAAR, '-')]);
  assert.ok(firstOf(`Aadhaar ${AADHAAR}`, 'aadhaar').confidence > firstOf(AADHAAR, 'aadhaar').confidence);
});

test('Aadhaar near misses are rejected', () => {
  const wrongCheck = AADHAAR.slice(0, 11) + ((Number(AADHAAR[11]) + 1) % 10);
  assert.deepEqual(textsOf(`Aadhaar ${groupFours(wrongCheck)}`, 'aadhaar'), []);
  const startsWithOne = '1' + AADHAAR.slice(1, 11);
  assert.deepEqual(textsOf(`Aadhaar ${startsWithOne}${verhoeffCheckDigit(startsWithOne)}`, 'aadhaar'), []);
  assert.deepEqual(textsOf(`Aadhaar ${AADHAAR.slice(0, 11)}`, 'aadhaar'), [], 'eleven digits');
  assert.deepEqual(textsOf(`Aadhaar 2345 6789-${AADHAAR.slice(8)}`, 'aadhaar'), [], 'mixed separators');
});

test('Aadhaar read through OCR noise', () => {
  const noisy = groupFours(AADHAAR).replace(/0/g, 'O');
  assert.deepEqual(textsOf(`Aadhaar ${noisy}`, 'aadhaar'), [noisy]);
});

test('Aadhaar virtual IDs need a VID label', () => {
  const first15 = '912345678901234';
  const vid = first15 + verhoeffCheckDigit(first15);
  assert.deepEqual(textsOf(`VID: ${groupFours(vid)}`, 'aadhaarVid'), [groupFours(vid)]);
  assert.deepEqual(textsOf(`Ref ${groupFours(vid)}`, 'aadhaarVid'), []);
});

test('PAN checks the holder-type letter', () => {
  assert.deepEqual(textsOf('PAN: ABCPK1234F', 'pan'), ['ABCPK1234F']);
  assert.deepEqual(textsOf('Company AAACX9999Z', 'pan'), ['AAACX9999Z']);
  assert.deepEqual(textsOf('PAN: ABCDE1234F', 'pan'), [], 'D is not a holder type');
  assert.deepEqual(textsOf('PAN: ABCPK12345F', 'pan'), [], 'too long');
  assert.deepEqual(textsOf('PAN ABCPKl234F', 'pan'), [], 'lower-case letters are not folded in PAN');
  assert.deepEqual(textsOf('PAN ABCPK12O4F', 'pan'), ['ABCPK12O4F'], 'a zero read as O');
});

test('GSTIN validates state code and check character', () => {
  const gstin = fakeGstin();
  assert.deepEqual(textsOf(`GSTIN ${gstin}`, 'gstin'), [gstin]);
  const wrong = gstin.slice(0, 14) + (gstin[14] === '0' ? '1' : '0');
  assert.deepEqual(textsOf(`GSTIN ${wrong}`, 'gstin'), []);
  const badState = fakeGstin('45');
  assert.deepEqual(textsOf(`GSTIN ${badState}`, 'gstin'), []);
  // The PAN inside a GSTIN is reported once, as part of the GSTIN.
  assert.deepEqual(textsOf(`GSTIN ${gstin}`, 'pan'), []);
});

test('passport numbers are covered by default only next to a label', () => {
  const labelled = firstOf('Passport No. K1234567', 'passport');
  assert.equal(labelled.text, 'K1234567');
  assert.ok(labelled.confidence >= 0.9);
  assert.ok(firstOf('Ref K1234567', 'passport').confidence < 0.5);
  assert.deepEqual(textsOf('Passport Q1234567', 'passport'), [], 'Q is not issued');
  assert.deepEqual(textsOf('Passport K0234567', 'passport'), [], 'second character is never 0');
});

test('vehicle registration plates', () => {
  assert.deepEqual(textsOf('Car MH 12 AB 1234', 'plate'), ['MH 12 AB 1234']);
  assert.deepEqual(textsOf('KA01MX0001 parked', 'plate'), ['KA01MX0001']);
  assert.deepEqual(textsOf('DL 3C AB 1234', 'plate'), ['DL 3C AB 1234']);
  assert.deepEqual(textsOf('New 22 BH 1234 AA', 'plate'), ['22 BH 1234 AA']);
  assert.deepEqual(textsOf('XX 12 AB 1234', 'plate'), [], 'not a state code');
  assert.deepEqual(textsOf('MH 12-AB 1234', 'plate'), [], 'mixed separators');
});

test('voter IDs need an EPIC or voter label to be covered by default', () => {
  const labelled = firstOf('EPIC No: ABC1234567', 'voterId');
  assert.ok(labelled.confidence >= 0.9);
  assert.ok(firstOf('ABC1234567', 'voterId').confidence < 0.5);
  assert.deepEqual(textsOf('Voter ID AB1234567', 'voterId'), [], 'two letters');
});
