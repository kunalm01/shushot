import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstOf, textsOf } from '../helpers/detect.js';

test('Indian mobiles in common formats', () => {
  assert.deepEqual(textsOf('Call +91 98765 43210 today', 'phone'), ['+91 98765 43210']);
  assert.deepEqual(textsOf('mob 9876543210', 'phone'), ['9876543210']);
  assert.deepEqual(textsOf('WhatsApp +91-98765-43210', 'phone'), ['+91-98765-43210']);
  assert.deepEqual(textsOf('+919876543210', 'phone'), ['+919876543210']);
});

test('Indian landlines with an STD code', () => {
  assert.deepEqual(textsOf('Office: 011-2345 6789', 'phone'), ['011-2345 6789']);
  assert.deepEqual(textsOf('Tel (022) 2345 6789', 'phone'), ['(022) 2345 6789']);
});

test('international numbers report their country', () => {
  const us = firstOf('US desk +1 202-555-0143', 'phone');
  assert.equal(us.text, '+1 202-555-0143');
  assert.match(us.detail, /United States/);
  const uk = firstOf('London +44 20 7946 0018', 'phone');
  assert.equal(uk.text, '+44 20 7946 0018');
  assert.match(uk.detail, /United Kingdom/);
});

test('phone numbers survive OCR reading digits as letters', () => {
  assert.deepEqual(textsOf('Call +91 98765 432lO', 'phone'), ['+91 98765 432lO']);
});

test('numbers that fit no numbering plan are not phones', () => {
  assert.deepEqual(textsOf('Order 12345 shipped', 'phone'), []);
  assert.deepEqual(textsOf('+91 00000 00000', 'phone'), []);
  assert.deepEqual(textsOf('on 14/08/1991 at 10:30', 'phone'), []);
});

test('a PIN next to address words is covered; a lone one is only possible', () => {
  const pin = firstOf('Flat 4, MG Road, Pune 411001', 'pin');
  assert.equal(pin.text, '411001');
  assert.ok(pin.confidence >= 0.9);
  const spaced = firstOf('12 Park Street\nKolkata 700 016', 'pin');
  assert.equal(spaced.text, '700 016');
  const lone = firstOf('Reference 560034', 'pin');
  assert.equal(lone, undefined, 'reference numbers are excluded');
  const bare = firstOf('560034', 'pin');
  assert.ok(bare.confidence < 0.5);
});

test('PIN-shaped numbers that are clearly something else are ignored', () => {
  assert.deepEqual(textsOf('Your OTP is 482913', 'pin'), []);
  assert.deepEqual(textsOf('Amount Rs 125000', 'pin'), []);
  assert.deepEqual(textsOf('Road 012345', 'pin'), [], 'PINs never start with 0');
  assert.deepEqual(textsOf('Street 4111 1111 1111 1111', 'pin'), [], 'part of a longer number');
  assert.deepEqual(textsOf('Nagar 4110011', 'pin'), [], 'seven digits');
});

test('US ZIP codes need a state or a ZIP+4 shape', () => {
  assert.deepEqual(textsOf('Springfield, IL 62704', 'zip'), ['62704']);
  assert.deepEqual(textsOf('Mail to 20500-0003', 'zip'), ['20500-0003']);
  assert.deepEqual(textsOf('ZIP: 94105', 'zip'), ['94105']);
  assert.deepEqual(textsOf('Invoice 62704', 'zip'), []);
});

test('UK postcodes follow the official pattern', () => {
  assert.deepEqual(textsOf('London EC1A 1BB', 'postcode'), ['EC1A 1BB']);
  assert.deepEqual(textsOf('Leeds LS1 4AP office', 'postcode'), ['LS1 4AP']);
  assert.deepEqual(textsOf('Code QV1 1AA', 'postcode'), [], 'Q is never a first letter');
  assert.deepEqual(textsOf('Code EC1A 1CB', 'postcode'), [], 'C is never in the inward code');
});
